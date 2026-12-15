-- Diadikasia Phase 15: Chat Delivery Receipts (Sent / Reached / Viewed),
-- Message Editing, Soft Deletion, and Participant Reactions with Realtime

-- =====================================================================
-- 1. Extend public.chat_messages with delivery, edit, and delete metadata
-- =====================================================================

alter table public.chat_messages
  add column if not exists delivered_at timestamptz,
  add column if not exists edited_at timestamptz,
  add column if not exists edit_count integer not null default 0,
  add column if not exists deleted_at timestamptz;

-- Backfill delivered_at for already-read messages so historical threads show consistent timelines
update public.chat_messages
set delivered_at = read_at
where read_at is not null
  and delivered_at is null;

alter table public.chat_messages
  drop constraint if exists chat_messages_edit_count_check;
alter table public.chat_messages
  add constraint chat_messages_edit_count_check
  check (edit_count >= 0);

-- Fast index for marking newly received messages as delivered
create index if not exists idx_chat_messages_undelivered
  on public.chat_messages(recipient_id)
  where delivered_at is null;

-- =====================================================================
-- 2. Harden INSERT & UPDATE RLS policies on public.chat_messages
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
    and edited_at is null
    and edit_count = 0
    and deleted_at is null
    and (
      (msg_type = 'invite' and invite_status = 'pending')
      or (msg_type <> 'invite' and invite_status is null)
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

drop policy if exists "chat_own_update_read" on public.chat_messages;
drop policy if exists "chat_participant_update" on public.chat_messages;
create policy "chat_participant_update"
  on public.chat_messages for update
  to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid())
  with check (
    (sender_id = auth.uid() or recipient_id = auth.uid())
    and (invite_status is null or invite_status in ('pending', 'accepted'))
  );

-- =====================================================================
-- 3. Role-specific Column Guard Trigger on public.chat_messages
--    - Recipient: may only update delivered_at, read_at, and invite_status
--    - Sender: may only edit text body (non-deleted) or soft-delete message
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

  -- Branch A: Recipient updating delivery receipt, read receipt, or study invite status
  if v_uid = old.recipient_id then
    if new.body is distinct from old.body
       or new.scheduled_for is distinct from old.scheduled_for
       or new.edited_at is distinct from old.edited_at
       or new.edit_count is distinct from old.edit_count
       or new.deleted_at is distinct from old.deleted_at then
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

    return new;
  end if;

  -- Branch B: Sender editing text body or soft-deleting own message
  if v_uid = old.sender_id then
    if new.delivered_at is distinct from old.delivered_at
       or new.read_at is distinct from old.read_at
       or new.invite_status is distinct from old.invite_status then
      raise exception 'Only the recipient can update delivery, read, or invite status';
    end if;

    if old.deleted_at is not null then
      raise exception 'Deleted messages cannot be modified';
    end if;

    -- Soft delete by sender
    if new.deleted_at is not null then
      new.deleted_at := now();
      new.body := null;
      if old.msg_type = 'text' then
        new.scheduled_for := null;
      end if;
      new.edited_at := old.edited_at;
      new.edit_count := old.edit_count;
      return new;
    end if;

    -- Keep scheduled_for immutable outside soft-delete
    if new.scheduled_for is distinct from old.scheduled_for then
      raise exception 'Cannot modify message reply or schedule metadata';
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
-- 4. Chat Message Reactions Table (1 active reaction per user per message)
-- =====================================================================

create table if not exists public.chat_message_reactions (
  message_id bigint not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('🩺', '❤️', '👍', '🙌', '😂', '❓')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists idx_chat_message_reactions_message
  on public.chat_message_reactions(message_id);

alter table public.chat_message_reactions enable row level security;

revoke all on table public.chat_message_reactions from anon;
revoke all on table public.chat_message_reactions from authenticated;
grant select, insert, update, delete on table public.chat_message_reactions to authenticated;

drop policy if exists "chat_reactions_select_participant" on public.chat_message_reactions;
create policy "chat_reactions_select_participant"
  on public.chat_message_reactions for select
  to authenticated
  using (
    exists (
      select 1
      from public.chat_messages m
      where m.id = message_id
        and (m.sender_id = auth.uid() or m.recipient_id = auth.uid())
    )
  );

drop policy if exists "chat_reactions_insert_participant" on public.chat_message_reactions;
create policy "chat_reactions_insert_participant"
  on public.chat_message_reactions for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.chat_messages m
      where m.id = message_id
        and m.deleted_at is null
        and (m.sender_id = auth.uid() or m.recipient_id = auth.uid())
    )
  );

drop policy if exists "chat_reactions_update_own" on public.chat_message_reactions;
create policy "chat_reactions_update_own"
  on public.chat_message_reactions for update
  to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from public.chat_messages m
      where m.id = message_id
        and m.deleted_at is null
        and (m.sender_id = auth.uid() or m.recipient_id = auth.uid())
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.chat_messages m
      where m.id = message_id
        and m.deleted_at is null
        and (m.sender_id = auth.uid() or m.recipient_id = auth.uid())
    )
  );

drop policy if exists "chat_reactions_delete_own" on public.chat_message_reactions;
create policy "chat_reactions_delete_own"
  on public.chat_message_reactions for delete
  to authenticated
  using (user_id = auth.uid());

-- =====================================================================
-- 5. Enable Realtime for chat_message_reactions
-- =====================================================================

alter table public.chat_message_reactions replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.chat_message_reactions;
exception when duplicate_object then
  null;
end $$;
