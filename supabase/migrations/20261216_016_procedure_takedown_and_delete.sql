-- Diadikasia Phase 16: Published Procedure Takedown (Unpublish), Restore & Permanent Delete
-- Allows:
--   - Video author (instructor) to take down, restore (if self-taken-down), or permanently delete their own procedure.
--   - Admin & authorized Sub-admin (can_review_videos) to take down, restore, or permanently delete any procedure.
-- Enforces all authorization server-side via RLS, SECURITY DEFINER RPCs, and Storage DELETE policies.

-- =====================================================================
-- 1. Extend public.procedures with takedown / unpublish metadata
-- =====================================================================

alter table public.procedures
  add column if not exists is_published boolean not null default true,
  add column if not exists taken_down_at timestamptz,
  add column if not exists taken_down_by uuid references public.profiles(id) on delete set null,
  add column if not exists takedown_reason text;

create index if not exists idx_procedures_published_filter
  on public.procedures(is_published, discipline, region, category);

-- =====================================================================
-- 2. Restrict SELECT RLS on public.procedures so taken-down videos
--    are hidden from learners & anonymous visitors at the database layer
-- =====================================================================

drop policy if exists "procedures_select_all" on public.procedures;
create policy "procedures_select_all"
  on public.procedures for select
  to authenticated, anon
  using (
    is_published = true
    or author_id = auth.uid()
    or public.has_staff_permission('review')
  );

-- =====================================================================
-- 3. Guard increment_procedure_view so taken-down videos do not accrue views
-- =====================================================================

create or replace function public.increment_procedure_view(p_procedure_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.procedures
  set views_count = views_count + 1
  where id = p_procedure_id
    and is_published = true;
end;
$$;

revoke all on function public.increment_procedure_view(bigint) from public;
grant execute on function public.increment_procedure_view(bigint) to authenticated, anon;

-- =====================================================================
-- 4. Server-side RPC: Take Down (Unpublish) a Published Procedure
-- =====================================================================

create or replace function public.take_down_published_procedure(
  p_procedure_id bigint,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_reviewer boolean;
  v_proc public.procedures%rowtype;
  v_clean_reason text;
  v_now timestamptz := now();
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_procedure_id is null then
    raise exception 'Invalid procedure id';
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
  if not v_is_reviewer and v_proc.author_id is distinct from v_uid then
    raise exception 'Only the procedure author or an authorized admin can take down this video';
  end if;

  v_clean_reason := nullif(left(btrim(coalesce(p_reason, '')), 500), '');

  update public.procedures
  set is_published = false,
      taken_down_at = coalesce(taken_down_at, v_now),
      taken_down_by = v_uid,
      takedown_reason = v_clean_reason
  where id = p_procedure_id
  returning * into v_proc;

  return jsonb_build_object(
    'id', v_proc.id,
    'is_published', v_proc.is_published,
    'taken_down_at', v_proc.taken_down_at,
    'taken_down_by', v_proc.taken_down_by,
    'takedown_reason', v_proc.takedown_reason
  );
end;
$$;

revoke all on function public.take_down_published_procedure(bigint, text) from public, anon;
grant execute on function public.take_down_published_procedure(bigint, text) to authenticated;

-- =====================================================================
-- 5. Server-side RPC: Restore (Re-publish) a Taken-Down Procedure
--    - Admin / authorized Sub-admin can restore any taken-down procedure
--    - Author can restore only if they took it down themselves
-- =====================================================================

create or replace function public.restore_published_procedure(
  p_procedure_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_reviewer boolean;
  v_proc public.procedures%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_procedure_id is null then
    raise exception 'Invalid procedure id';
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
    if v_proc.author_id is distinct from v_uid then
      raise exception 'Insufficient permissions to restore this video';
    end if;
    if v_proc.taken_down_by is not null and v_proc.taken_down_by is distinct from v_uid then
      raise exception 'This video was taken down by an administrator and must be restored by an admin';
    end if;
  end if;

  update public.procedures
  set is_published = true,
      taken_down_at = null,
      taken_down_by = null,
      takedown_reason = null
  where id = p_procedure_id
  returning * into v_proc;

  return jsonb_build_object(
    'id', v_proc.id,
    'is_published', v_proc.is_published
  );
end;
$$;

revoke all on function public.restore_published_procedure(bigint) from public, anon;
grant execute on function public.restore_published_procedure(bigint) to authenticated;

-- =====================================================================
-- 6. Server-side RPC: Permanently Delete a Published or Taken-Down Procedure
--    - Author or Admin / authorized Sub-admin only
--    - Deletes the procedure row (cascading progress, saves, likes, comments)
--    - Removes the linked approved video_submissions row so history stays accurate
--    - Returns safe internal storage paths for client-side Storage cleanup
-- =====================================================================

create or replace function public.delete_published_procedure(
  p_procedure_id bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_is_reviewer boolean;
  v_proc public.procedures%rowtype;
  v_sub_id bigint;
  v_storage_path text;
  v_thumbnail_path text;
  v_still_referenced_video boolean := false;
  v_still_referenced_thumb boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_procedure_id is null then
    raise exception 'Invalid procedure id';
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
  if not v_is_reviewer and v_proc.author_id is distinct from v_uid then
    raise exception 'Only the procedure author or an authorized admin can permanently delete this video';
  end if;

  v_sub_id := v_proc.submission_id;
  v_storage_path := nullif(btrim(coalesce(v_proc.storage_path, '')), '');
  v_thumbnail_path := nullif(btrim(coalesce(v_proc.thumbnail_path, '')), '');

  delete from public.procedures
  where id = p_procedure_id;

  if v_sub_id is not null then
    delete from public.video_submissions
    where id = v_sub_id;
  end if;

  if v_storage_path is not null then
    select exists (
      select 1 from public.procedures where storage_path = v_storage_path
      union all
      select 1 from public.video_submissions where storage_path = v_storage_path
    ) into v_still_referenced_video;
  end if;

  if v_thumbnail_path is not null then
    select exists (
      select 1 from public.procedures where thumbnail_path = v_thumbnail_path
      union all
      select 1 from public.video_submissions where thumbnail_path = v_thumbnail_path
    ) into v_still_referenced_thumb;
  end if;

  return jsonb_build_object(
    'deleted_id', p_procedure_id,
    'deleted_submission_id', v_sub_id,
    'storage_path', case when v_still_referenced_video then null else v_storage_path end,
    'thumbnail_path', case when v_still_referenced_thumb then null else v_thumbnail_path end
  );
end;
$$;

revoke all on function public.delete_published_procedure(bigint) from public, anon;
grant execute on function public.delete_published_procedure(bigint) to authenticated;

-- =====================================================================
-- 7. Storage DELETE Policies for Procedure Videos & Thumbnails
--    Allows file owner (first path segment = auth.uid()) or authorized reviewer/admin
-- =====================================================================

drop policy if exists "procedures_public_delete_owner_or_reviewer" on storage.objects;
create policy "procedures_public_delete_owner_or_reviewer"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'procedures-public'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_staff_permission('review')
    )
  );

drop policy if exists "procedure_thumbnails_delete_owner_or_reviewer" on storage.objects;
create policy "procedure_thumbnails_delete_owner_or_reviewer"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'procedure-thumbnails'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_staff_permission('review')
    )
  );

drop policy if exists "submissions_bucket_delete_owner_or_reviewer" on storage.objects;
create policy "submissions_bucket_delete_owner_or_reviewer"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'procedure-submissions'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_staff_permission('review')
    )
  );

drop policy if exists "submission_thumbnails_delete_owner_or_reviewer" on storage.objects;
create policy "submission_thumbnails_delete_owner_or_reviewer"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'procedure-submission-thumbnails'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.has_staff_permission('review')
    )
  );
