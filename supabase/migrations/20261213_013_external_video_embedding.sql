-- Diadikasia: External Video Embedding (YouTube, Vimeo, Dailymotion, Loom, Wistia)
-- Safe to run in Supabase SQL Editor for project wsijcyadnakqpvcsiqlj.
--
-- Reuses existing public.video_submissions and public.procedures tables (both
-- already include external_video_url) and adds only minimal metadata columns
-- plus database-enforced RBAC for Admin / Supreme Admin / Authorised Sub-Admin.
--
-- Adds:
--   1. description, video_provider, and external_video_id columns on
--      public.video_submissions and public.procedures with strict validation.
--   2. public.can_submit_external_video() security-definer helper enforcing
--      Admin / Supreme Admin (role = 'admin') or Authorised Sub-Admin
--      (role = 'sub_admin' and can_review_videos = true).
--   3. Updated INSERT RLS policy on public.video_submissions so only authorized
--      administrators can submit external video URLs (never touching Storage),
--      while preserving standard video uploads for verified instructors & admins.
--   4. Updated public.review_video_submission() RPC to validate and copy
--      description, video_provider, external_video_id, and external_video_url
--      into public.procedures on approval.

-- 1. Minimal metadata columns on existing tables
alter table public.video_submissions
  add column if not exists description text not null default '',
  add column if not exists video_provider text,
  add column if not exists external_video_id text;

alter table public.procedures
  add column if not exists description text not null default '',
  add column if not exists video_provider text,
  add column if not exists external_video_id text;

-- 2. Data integrity & allowlisted embed constraints
alter table public.video_submissions
  drop constraint if exists video_submissions_provider_check,
  add constraint video_submissions_provider_check
    check (
      video_provider is null
      or video_provider in ('youtube', 'vimeo', 'dailymotion', 'loom', 'wistia')
    );

alter table public.video_submissions
  drop constraint if exists video_submissions_external_id_check,
  add constraint video_submissions_external_id_check
    check (
      external_video_id is null
      or external_video_id ~ '^[A-Za-z0-9_-]{4,64}$'
    );

alter table public.video_submissions
  drop constraint if exists video_submissions_external_url_https_check,
  add constraint video_submissions_external_url_https_check
    check (
      external_video_url is null
      or trim(external_video_url) = ''
      or external_video_url ~* '^https://'
    );

alter table public.video_submissions
  drop constraint if exists video_submissions_source_exclusive_check,
  add constraint video_submissions_source_exclusive_check
    check (
      not (
        trim(coalesce(storage_path, '')) <> ''
        and trim(coalesce(external_video_url, '')) <> ''
      )
    );

alter table public.procedures
  drop constraint if exists procedures_provider_check,
  add constraint procedures_provider_check
    check (
      video_provider is null
      or video_provider in ('youtube', 'vimeo', 'dailymotion', 'loom', 'wistia')
    );

alter table public.procedures
  drop constraint if exists procedures_external_id_check,
  add constraint procedures_external_id_check
    check (
      external_video_id is null
      or external_video_id ~ '^[A-Za-z0-9_-]{4,64}$'
    );

alter table public.procedures
  drop constraint if exists procedures_external_url_https_check,
  add constraint procedures_external_url_https_check
    check (
      external_video_url is null
      or trim(external_video_url) = ''
      or external_video_url ~* '^https://'
    );

-- 3. Backend authorization helper for External Video Embedding
create or replace function public.can_submit_external_video()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and (
        role = 'admin'
        or (role = 'sub_admin' and can_review_videos = true)
      )
  );
$$;

revoke all on function public.can_submit_external_video() from public, anon;
grant execute on function public.can_submit_external_video() to authenticated;

-- 4. Enforce permissions via RLS on public.video_submissions
--    - Standard uploaded video: verified instructors & admins (unchanged)
--    - External embedded video: Admin / Supreme Admin & authorised Sub-Admin only
drop policy if exists "submissions_insert_instructor" on public.video_submissions;
drop policy if exists "submissions_insert_authorized" on public.video_submissions;

create policy "submissions_insert_authorized"
  on public.video_submissions for insert
  to authenticated
  with check (
    submitted_by = auth.uid()
    and status = 'pending'
    and reviewed_by is null
    and reviewer_note = ''
    and (
      (
        -- Branch A: Standard uploaded video (existing workflow preserved)
        public.is_instructor_or_admin()
        and nullif(trim(coalesce(storage_path, '')), '') is not null
        and nullif(trim(coalesce(external_video_url, '')), '') is null
        and video_provider is null
        and external_video_id is null
      )
      or (
        -- Branch B: External video embed (Admin / Supreme Admin / Authorised Sub-Admin only)
        public.can_submit_external_video()
        and trim(coalesce(storage_path, '')) = ''
        and nullif(trim(coalesce(external_video_url, '')), '') is not null
        and external_video_url ~* '^https://'
        and video_provider in ('youtube', 'vimeo', 'dailymotion', 'loom', 'wistia')
        and external_video_id is not null
        and external_video_id ~ '^[A-Za-z0-9_-]{4,64}$'
      )
    )
  );

-- 5. Update review_video_submission() to publish external video metadata cleanly
create or replace function public.review_video_submission(
  p_submission_id bigint,
  p_decision text,
  p_checklist jsonb,
  p_note text default ''
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_sub public.video_submissions%rowtype;
  v_procedure_id bigint;
  v_clean_note text := trim(coalesce(p_note, ''));
  v_all_checked boolean := false;
  v_thumb_path text;
  v_clean_storage text;
  v_clean_external_url text;
  v_clean_provider text;
  v_clean_external_id text;
  v_clean_description text;
begin
  if v_uid is null or not public.has_staff_permission('review') then
    raise exception 'Insufficient permissions to review videos';
  end if;

  if p_decision is null or p_decision not in ('ok', 'chg', 'rej') then
    raise exception 'Invalid review decision';
  end if;

  select *
  into v_sub
  from public.video_submissions
  where id = p_submission_id
  for update;

  if not found then
    raise exception 'Submission not found';
  end if;

  if v_sub.status = 'ok' then
    select id
    into v_procedure_id
    from public.procedures
    where submission_id = v_sub.id;

    if p_decision = 'ok' and v_procedure_id is not null then
      return v_procedure_id;
    end if;

    raise exception 'This submission has already been published';
  end if;

  if p_decision in ('chg', 'rej') and v_clean_note = '' then
    raise exception 'Reviewer note is required when requesting changes or rejecting';
  end if;

  v_clean_storage := nullif(trim(coalesce(v_sub.storage_path, '')), '');
  v_clean_external_url := nullif(trim(coalesce(v_sub.external_video_url, '')), '');
  v_clean_provider := nullif(trim(coalesce(v_sub.video_provider, '')), '');
  v_clean_external_id := nullif(trim(coalesce(v_sub.external_video_id, '')), '');
  v_clean_description := trim(coalesce(v_sub.description, ''));

  if p_decision = 'ok' then
    if jsonb_typeof(p_checklist) <> 'array' or jsonb_array_length(p_checklist) < 5 then
      raise exception 'Complete all reviewer checklist items before approving';
    end if;

    select bool_and(elem = 'true'::jsonb)
    into v_all_checked
    from jsonb_array_elements(p_checklist) as elem;

    if coalesce(v_all_checked, false) = false then
      raise exception 'Complete every item on the checklist before approving';
    end if;

    if trim(coalesce(v_sub.title, '')) = ''
      or trim(coalesce(v_sub.category, '')) = ''
      or trim(coalesce(v_sub.instructor_display, '')) = ''
      or trim(coalesce(v_sub.organization, '')) = ''
      or v_sub.discipline is null
      or v_sub.discipline not in ('nursing', 'surgical')
      or v_sub.region is null
      or v_sub.region not in ('African', 'European', 'Asian') then
      raise exception 'Submission is missing required procedure metadata';
    end if;

    if not (coalesce(v_sub.owns_rights, false) and coalesce(v_sub.patient_consent, false)) then
      raise exception 'Submission must confirm rights ownership and patient consent';
    end if;

    if v_clean_storage is null and v_clean_external_url is null then
      raise exception 'Submission has no video asset to publish';
    end if;

    if v_clean_external_url is not null then
      if v_clean_external_url !~* '^https://' then
        raise exception 'External video URL must use HTTPS';
      end if;
      if v_clean_provider is null
        or v_clean_provider not in ('youtube', 'vimeo', 'dailymotion', 'loom', 'wistia') then
        raise exception 'External video provider is not supported';
      end if;
      if v_clean_external_id is null
        or v_clean_external_id !~ '^[A-Za-z0-9_-]{4,64}$' then
        raise exception 'External video ID is invalid';
      end if;
    end if;
  end if;

  update public.video_submissions
  set
    status = p_decision,
    checklist = coalesce(p_checklist, checklist),
    reviewer_note = v_clean_note,
    reviewed_by = v_uid,
    updated_at = now()
  where id = p_submission_id;

  if p_decision = 'ok' then
    v_thumb_path := nullif(trim(coalesce(v_sub.thumbnail_path, '')), '');

    if v_thumb_path is not null and not exists (
      select 1
      from storage.objects o
      where o.bucket_id = 'procedure-thumbnails'
        and o.name = v_thumb_path
    ) then
      v_thumb_path := null;
    end if;

    insert into public.procedures as proc (
      submission_id,
      author_id,
      discipline,
      category,
      title,
      description,
      instructor_display,
      organization,
      region,
      duration,
      steps,
      hue,
      storage_path,
      external_video_url,
      video_provider,
      external_video_id,
      thumbnail_path
    )
    values (
      v_sub.id,
      v_sub.submitted_by,
      v_sub.discipline,
      trim(v_sub.category),
      trim(v_sub.title),
      v_clean_description,
      trim(v_sub.instructor_display),
      trim(v_sub.organization),
      v_sub.region,
      coalesce(nullif(trim(v_sub.duration), ''), 'New'),
      coalesce(v_sub.steps, '[]'::jsonb),
      ((v_sub.id * 47) % 360)::int,
      v_clean_storage,
      v_clean_external_url,
      v_clean_provider,
      v_clean_external_id,
      v_thumb_path
    )
    on conflict (submission_id) do update set
      title = excluded.title,
      description = excluded.description,
      steps = excluded.steps,
      storage_path = excluded.storage_path,
      external_video_url = excluded.external_video_url,
      video_provider = excluded.video_provider,
      external_video_id = excluded.external_video_id,
      thumbnail_path = coalesce(
        excluded.thumbnail_path,
        nullif(trim(coalesce(proc.thumbnail_path, '')), '')
      )
    returning id into v_procedure_id;
  end if;

  return v_procedure_id;
end;
$$;

revoke all on function public.review_video_submission(bigint, text, jsonb, text) from public, anon;
grant execute on function public.review_video_submission(bigint, text, jsonb, text) to authenticated;
