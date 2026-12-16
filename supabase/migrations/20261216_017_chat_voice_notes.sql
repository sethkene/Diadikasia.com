-- Diadikasia Phase 17: Chat Voice Notes (up to 5 minutes),
-- Listened Receipts (played_at), Cached Transcripts, and Private Storage RLS

-- =====================================================================
-- 1. Extend public.chat_messages for voice notes, listened receipts, and transcripts
-- =====================================================================

alter table public.chat_messages
  add column if not exists audio_path text,
  add column if not exists audio_mime text,
  add column if not exists audio_duration_sec integer,
  add column if not exists audio_waveform jsonb,
  add column if not exists played_at timestamptz,
  add column if not exists audio_transcript text;

-- Expand msg_type check constraint to allow 'voice'
do $$
declare
  v_conname text;
begin
  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'chat_messages'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%msg_type%'
  loop
    execute format('alter table public.chat_messages drop constraint if exists %I', v_conname);
  end loop;
end $$;

alter table public.chat_messages
  add constraint chat_messages_msg_type_check
  check (msg_type in ('text', 'invite', 'remind', 'post', 'voice'));

alter table public.chat_messages
  drop constraint if exists chat_messages_audio_duration_check;
alter table public.chat_messages
  add constraint chat_messages_audio_duration_check
  check (
    audio_duration_sec is null
    or (audio_duration_sec >= 1 and audio_duration_sec <= 300)
  );

alter table public.chat_messages
  drop constraint if exists chat_messages_voice_payload_check;
alter table public.chat_messages
  add constraint chat_messages_voice_payload_check
  check (
    msg_type <> 'voice'
    or deleted_at is not null
    or (
      audio_path is not null
      and btrim(audio_path) <> ''
      and position('..' in audio_path) = 0
      and audio_duration_sec is not null
      and audio_duration_sec >= 1
      and audio_duration_sec <= 300
    )
  );

-- =====================================================================
-- 2. Update INSERT RLS policy on public.chat_messages
--    - Enforces participant-scoped audio_path (<sender_id>/<recipient_id>/...)
--    - Prevents forged played_at or audio_transcript on insert
-- =====================================================================

drop policy if exists "chat_own_insert" on public.chat_messages;
create policy "chat_own_insert"
  on public.chat_messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and sender_id <> recipient_id
    and delivered_at is null
    and read_at is null
    and played_at is null
    and edited_at is null
    and edit_count = 0
    and deleted_at is null
    and audio_transcript is null
    and (
      (msg_type = 'invite' and invite_status = 'pending')
      or (msg_type <> 'invite' and invite_status is null)
    )
    and (
      (
        msg_type = 'voice'
        and audio_path is not null
        and position('..' in audio_path) = 0
        and (storage.foldername(audio_path))[1] = auth.uid()::text
        and (storage.foldername(audio_path))[2] = recipient_id::text
        and audio_duration_sec between 1 and 300
      )
      or (
        msg_type <> 'voice'
        and audio_path is null
        and audio_mime is null
        and audio_duration_sec is null
        and audio_waveform is null
      )
    )
    and exists (
      select 1
      from public.friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = auth.uid() and f.addressee_id = recipient_id)
          or (f.addressee_id = auth.uid() and f.requester_id = recipient_id)
        )
    )
  );

-- =====================================================================
-- 3. Upgrade Column Guard Trigger on public.chat_messages
--    - Recipient: delivered_at, read_at, played_at (voice), invite_status, write-once audio_transcript
--    - Sender: text edits, soft-delete (clears voice metadata), write-once audio_transcript
-- =====================================================================

create or replace function public.guard_chat_message_update_columns()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trimmed text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if v_uid is null then
    raise exception 'Authentication required to update chat messages';
  end if;

  -- Immutable identity & core columns
  if new.id is distinct from old.id
     or new.sender_id is distinct from old.sender_id
     or new.recipient_id is distinct from old.recipient_id
     or new.msg_type is distinct from old.msg_type
     or new.procedure_id is distinct from old.procedure_id
     or new.reel_id is distinct from old.reel_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Cannot modify immutable chat message fields';
  end if;

  -- Branch A: Recipient updating delivery receipt, read receipt, listened receipt,
  -- study invite status, or caching a voice transcript
  if v_uid = old.recipient_id then
    if new.body is distinct from old.body
       or new.scheduled_for is distinct from old.scheduled_for
       or new.edited_at is distinct from old.edited_at
       or new.edit_count is distinct from old.edit_count
       or new.deleted_at is distinct from old.deleted_at
       or new.audio_path is distinct from old.audio_path
       or new.audio_mime is distinct from old.audio_mime
       or new.audio_duration_sec is distinct from old.audio_duration_sec
       or new.audio_waveform is distinct from old.audio_waveform then
      raise exception 'Only the sender can edit or delete a message';
    end if;

    if new.invite_status is distinct from old.invite_status then
      if old.msg_type is distinct from 'invite'
         or old.deleted_at is not null
         or old.invite_status is distinct from 'pending'
         or new.invite_status is distinct from 'accepted' then
        raise exception 'Invalid invitation status transition';
      end if;
    end if;

    -- Write-once voice transcript caching by recipient
    if new.audio_transcript is distinct from old.audio_transcript then
      if old.msg_type is distinct from 'voice' or old.deleted_at is not null then
        raise exception 'Transcripts can only be saved on active voice notes';
      end if;
      if old.audio_transcript is not null then
        new.audio_transcript := old.audio_transcript;
      else
        v_trimmed := btrim(coalesce(new.audio_transcript, ''));
        if char_length(v_trimmed) < 1 or char_length(v_trimmed) > 12000 then
          raise exception 'Transcript must be between 1 and 12000 characters';
        end if;
        new.audio_transcript := v_trimmed;
      end if;
    end if;

    -- Server-authoritative delivered_at timestamp (write-once)
    if new.delivered_at is not null and old.delivered_at is null then
      new.delivered_at := now();
    elsif new.delivered_at is distinct from old.delivered_at and old.delivered_at is not null then
      new.delivered_at := old.delivered_at;
    end if;

    -- Server-authoritative read_at timestamp (write-once, also ensures delivered_at is set)
    if new.read_at is not null and old.read_at is null then
      new.read_at := now();
      if new.delivered_at is null then
        new.delivered_at := new.read_at;
      end if;
    elsif new.read_at is distinct from old.read_at and old.read_at is not null then
      new.read_at := old.read_at;
    end if;

    -- Server-authoritative played_at ("Listened") timestamp for voice notes (write-once)
    if new.played_at is distinct from old.played_at then
      if old.msg_type is distinct from 'voice' or old.deleted_at is not null then
        raise exception 'Only active voice notes can be marked as listened';
      end if;
      if old.played_at is null and new.played_at is not null then
        new.played_at := now();
        if new.read_at is null then
          new.read_at := new.played_at;
        end if;
        if new.delivered_at is null then
          new.delivered_at := new.played_at;
        end if;
      else
        new.played_at := old.played_at;
      end if;
    end if;

    return new;
  end if;

  -- Branch B: Sender editing text body, soft-deleting own message, or caching voice transcript
  if v_uid = old.sender_id then
    if new.delivered_at is distinct from old.delivered_at
       or new.read_at is distinct from old.read_at
       or new.played_at is distinct from old.played_at
       or new.invite_status is distinct from old.invite_status then
      raise exception 'Only the recipient can update delivery, read, listened, or invite status';
    end if;

    if old.deleted_at is not null then
      raise exception 'Deleted messages cannot be modified';
    end if;

    -- Soft delete by sender (clears voice note storage reference and transcript)
    if new.deleted_at is not null then
      new.deleted_at := now();
      new.body := null;
      if old.msg_type in ('text', 'voice') then
        new.scheduled_for := null;
      end if;
      if old.msg_type = 'voice' then
        new.audio_path := null;
        new.audio_mime := null;
        new.audio_duration_sec := null;
        new.audio_waveform := null;
        new.audio_transcript := null;
      end if;
      new.edited_at := old.edited_at;
      new.edit_count := old.edit_count;
      return new;
    end if;

    -- Keep voice media columns and scheduled_for immutable outside soft-delete
    if new.scheduled_for is distinct from old.scheduled_for
       or new.audio_path is distinct from old.audio_path
       or new.audio_mime is distinct from old.audio_mime
       or new.audio_duration_sec is distinct from old.audio_duration_sec
       or new.audio_waveform is distinct from old.audio_waveform then
      raise exception 'Cannot modify immutable message reply or audio metadata';
    end if;

    -- Write-once voice transcript caching by sender
    if new.audio_transcript is distinct from old.audio_transcript then
      if old.msg_type is distinct from 'voice' then
        raise exception 'Transcripts can only be saved on voice notes';
      end if;
      if old.audio_transcript is not null then
        new.audio_transcript := old.audio_transcript;
      else
        v_trimmed := btrim(coalesce(new.audio_transcript, ''));
        if char_length(v_trimmed) < 1 or char_length(v_trimmed) > 12000 then
          raise exception 'Transcript must be between 1 and 12000 characters';
        end if;
        new.audio_transcript := v_trimmed;
      end if;
      new.edited_at := old.edited_at;
      new.edit_count := old.edit_count;
      return new;
    end if;

    -- Edit text body by sender
    if new.body is distinct from old.body then
      if old.msg_type is distinct from 'text' then
        raise exception 'Only text messages can be edited';
      end if;

      v_trimmed := btrim(coalesce(new.body, ''));
      if char_length(v_trimmed) < 1 or char_length(v_trimmed) > 4000 then
        raise exception 'Edited message must be between 1 and 4000 characters';
      end if;

      new.body := v_trimmed;
      new.edited_at := now();
      new.edit_count := coalesce(old.edit_count, 0) + 1;
      return new;
    end if;

    -- Prevent arbitrary client manipulation of edited_at / edit_count without a body change
    new.edited_at := old.edited_at;
    new.edit_count := old.edit_count;
    return new;
  end if;

  raise exception 'Only conversation participants can update chat messages';
end;
$$;

drop trigger if exists trg_guard_chat_message_update_columns on public.chat_messages;
create trigger trg_guard_chat_message_update_columns
  before update on public.chat_messages
  for each row execute function public.guard_chat_message_update_columns();

-- =====================================================================
-- 4. Private Storage Bucket & Participant-Only RLS for Chat Voice Notes
--    Object key layout: <sender_uuid>/<recipient_uuid>/<timestamp>-<id>.<ext>
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-voice-notes',
  'chat-voice-notes',
  false,
  10485760, -- 10 MB ceiling (plenty for 5-minute compressed voice notes)
  array[
    'audio/mp4',
    'audio/m4a',
    'audio/x-m4a',
    'audio/aac',
    'audio/webm',
    'audio/ogg',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav'
  ]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "chat_voice_notes_insert_sender" on storage.objects;
create policy "chat_voice_notes_insert_sender"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-voice-notes'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] is not null
    and (storage.foldername(name))[2] <> auth.uid()::text
    and exists (
      select 1
      from public.friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = auth.uid() and f.addressee_id::text = (storage.foldername(name))[2])
          or (f.addressee_id = auth.uid() and f.requester_id::text = (storage.foldername(name))[2])
        )
    )
  );

drop policy if exists "chat_voice_notes_select_participant" on storage.objects;
create policy "chat_voice_notes_select_participant"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-voice-notes'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or (storage.foldername(name))[2] = auth.uid()::text
    )
  );

drop policy if exists "chat_voice_notes_delete_sender" on storage.objects;
create policy "chat_voice_notes_delete_sender"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'chat-voice-notes'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
