-- Diadikasia: Real Video Frame Thumbnails for Published Procedures & Submissions
-- Safe to run in Supabase SQL Editor for project wsijcyadnakqpvcsiqlj.
--
-- Adds:
--   1. thumbnail_path columns on public.video_submissions and public.procedures.
--   2. Dedicated Storage buckets for submission thumbnails (private) and published
--      procedure thumbnails (public), without altering existing 50 MB video limits
--      or video bucket MIME rules.
--   3. Strict least-privilege Storage RLS policies (no client UPDATE/DELETE).
--   4. Updated public.review_video_submission() preserving thumbnail_path on publish.
--   5. Secure public.set_procedure_thumbnail() RPC for safe backfill of existing
--      already-published procedures that do not yet have a thumbnail_path.

-- 1. Schema columns
alter table public.video_submissions
  add column if not exists thumbnail_path text not null default '';

alter table public.procedures
  add column if not exists thumbnail_path text;

-- 2. Dedicated Storage buckets (2 MB max, JPEG/WebP only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'procedure-submission-thumbnails',
    'procedure-submission-thumbnails',
    false,
    2097152,
    array['image/jpeg', 'image/webp']
  ),
  (
    'procedure-thumbnails',
    'procedure-thumbnails',
    true,
    2097152,
    array['image/jpeg', 'image/webp']
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 3. Storage RLS policies (existing video buckets remain untouched)
drop policy if exists "submission_thumbnails_insert" on storage.objects;
create policy "submission_thumbnails_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'procedure-submission-thumbnails'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_instructor_or_admin()
  );

drop policy if exists "submission_thumbnails_select" on storage.objects;
create policy "submission_thumbnails_select"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'procedure-submission-thumbnails'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_staff_permission('review')
    )
  );

drop policy if exists "procedure_thumbnails_public_read" on storage.objects;
create policy "procedure_thumbnails_public_read"
  on storage.objects for select
  to authenticated, anon
  using (bucket_id = 'procedure-thumbnails');

drop policy if exists "procedure_thumbnails_authorized_insert" on storage.objects;
create policy "procedure_thumbnails_authorized_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'procedure-thumbnails'
    and (
      public.has_staff_permission('review')
      or (
        public.is_instructor_or_admin()
        and (storage.foldername(name))[1] = auth.uid()::text
      )
    )
  );

-- 4. Propagate thumbnail_path during review_video_submission approval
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

    if trim(coalesce(v_sub.storage_path, '')) = ''
      and trim(coalesce(v_sub.external_video_url, '')) = '' then
      raise exception 'Submission has no video asset to publish';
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
      instructor_display,
      organization,
      region,
      duration,
      steps,
      hue,
      storage_path,
      external_video_url,
      thumbnail_path
    )
    values (
      v_sub.id,
      v_sub.submitted_by,
      v_sub.discipline,
      trim(v_sub.category),
      trim(v_sub.title),
      trim(v_sub.instructor_display),
      trim(v_sub.organization),
      v_sub.region,
      coalesce(nullif(trim(v_sub.duration), ''), 'New'),
      coalesce(v_sub.steps, '[]'::jsonb),
      ((v_sub.id * 47) % 360)::int,
      nullif(trim(coalesce(v_sub.storage_path, '')), ''),
      nullif(trim(coalesce(v_sub.external_video_url, '')), ''),
      v_thumb_path
    )
    on conflict (submission_id) do update set
      title = excluded.title,
      steps = excluded.steps,
      storage_path = excluded.storage_path,
      external_video_url = excluded.external_video_url,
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

-- 5. Safe thumbnail attachment RPC for newly approved legacy submissions & backfill
create or replace function public.set_procedure_thumbnail(
  p_procedure_id bigint,
  p_thumbnail_path text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_proc public.procedures%rowtype;
  v_clean_path text := trim(coalesce(p_thumbnail_path, ''));
  v_is_reviewer boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_clean_path = ''
    or strpos(v_clean_path, '\') > 0
    or strpos(v_clean_path, '/') = 0
    or v_clean_path ~ '(^/|\.\.|://)'
    or lower(v_clean_path) !~ '\.(jpg|jpeg|webp)$' then
    raise exception 'Invalid thumbnail storage path';
  end if;

  select *
  into v_proc
  from public.procedures
  where id = p_procedure_id
  for update;

  if not found then
    raise exception 'Procedure not found';
  end if;

  v_is_reviewer := public.has_staff_permission('review');

  if not v_is_reviewer then
    if not (v_proc.author_id = v_uid and public.is_instructor_or_admin()) then
      raise exception 'Insufficient permissions to attach thumbnail';
    end if;

    if split_part(v_clean_path, '/', 1) <> v_uid::text then
      raise exception 'Authors may only attach thumbnails inside their own folder';
    end if;
  end if;

  if not exists (
    select 1
    from storage.objects o
    where o.bucket_id = 'procedure-thumbnails'
      and o.name = v_clean_path
  ) then
    raise exception 'Thumbnail file does not exist in procedure-thumbnails';
  end if;

  if nullif(trim(coalesce(v_proc.thumbnail_path, '')), '') is not null then
    return v_proc.thumbnail_path;
  end if;

  update public.procedures
  set thumbnail_path = v_clean_path
  where id = p_procedure_id;

  return v_clean_path;
end;
$$;

revoke all on function public.set_procedure_thumbnail(bigint, text) from public, anon;
grant execute on function public.set_procedure_thumbnail(bigint, text) to authenticated;
