-- Diadikasia: Harden Admin Video Review & Publishing RPC
-- Adds row locking, duplicate-publish idempotency, required field validation,
-- and explicit schema qualification to public.review_video_submission().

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
begin
  if v_uid is null or not public.has_staff_permission('review') then
    raise exception 'Insufficient permissions to review videos';
  end if;

  if p_decision not in ('ok', 'chg', 'rej') then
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

  -- Prevent duplicate publishing if an already-approved submission is clicked twice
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
      or v_sub.discipline not in ('nursing', 'surgical')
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
    insert into public.procedures (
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
      external_video_url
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
      nullif(trim(coalesce(v_sub.external_video_url, '')), '')
    )
    on conflict (submission_id) do update set
      title = excluded.title,
      steps = excluded.steps,
      storage_path = excluded.storage_path,
      external_video_url = excluded.external_video_url
    returning id into v_procedure_id;
  end if;

  return v_procedure_id;
end;
$$;

revoke all on function public.review_video_submission(bigint, text, jsonb, text) from public, anon;
grant execute on function public.review_video_submission(bigint, text, jsonb, text) to authenticated;
