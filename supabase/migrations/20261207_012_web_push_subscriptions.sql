-- Diadikasia: Web Push Subscriptions & Chat Delivery Deduplication
-- Supports multi-device Web Push per user, strict RLS ownership,
-- stale/expired endpoint cleanup, and server-side duplicate prevention.

-- =====================================================================
-- 1. Push Subscriptions Table
-- =====================================================================

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_key text not null,
  platform text not null default 'web',
  user_agent text not null default '',
  is_active boolean not null default true,
  failure_count integer not null default 0,
  last_error text,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_subscriptions_user_endpoint_key unique (user_id, endpoint),
  constraint push_subscriptions_endpoint_https_chk
    check (char_length(endpoint) between 12 and 2048 and endpoint ~ '^https://'),
  constraint push_subscriptions_keys_nonempty_chk
    check (char_length(trim(p256dh)) > 0 and char_length(trim(auth_key)) > 0),
  constraint push_subscriptions_platform_chk
    check (platform in ('web', 'android_web', 'ios_pwa', 'desktop_web'))
);

create index if not exists idx_push_subscriptions_user_active
  on public.push_subscriptions (user_id)
  where is_active = true;

create index if not exists idx_push_subscriptions_endpoint
  on public.push_subscriptions (endpoint);

create or replace function public.touch_push_subscription_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row execute function public.touch_push_subscription_updated_at();

alter table public.push_subscriptions enable row level security;

revoke all on table public.push_subscriptions from public, anon;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;
grant usage, select on sequence public.push_subscriptions_id_seq to authenticated;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own"
  on public.push_subscriptions for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own"
  on public.push_subscriptions for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own"
  on public.push_subscriptions for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own"
  on public.push_subscriptions for delete
  to authenticated
  using (user_id = auth.uid());

-- =====================================================================
-- 2. RPCs for Safe Multi-Account Browser Registration & Cleanup
-- =====================================================================

create or replace function public.register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth_key text,
  p_platform text default 'web',
  p_user_agent text default ''
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := trim(coalesce(p_endpoint, ''));
  v_p256dh text := trim(coalesce(p_p256dh, ''));
  v_auth_key text := trim(coalesce(p_auth_key, ''));
  v_platform text := trim(coalesce(p_platform, 'web'));
  v_user_agent text := left(trim(coalesce(p_user_agent, '')), 300);
  v_id bigint;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.profiles p where p.id = v_uid
  ) then
    raise exception 'User profile not found';
  end if;

  if char_length(v_endpoint) < 12 or char_length(v_endpoint) > 2048 or v_endpoint !~ '^https://' then
    raise exception 'Invalid Web Push subscription endpoint';
  end if;

  if v_p256dh = '' or v_auth_key = '' then
    raise exception 'Invalid Web Push encryption keys';
  end if;

  if v_platform not in ('web', 'android_web', 'ios_pwa', 'desktop_web') then
    v_platform := 'web';
  end if;

  -- If another user previously signed in on this exact browser endpoint,
  -- remove their stale binding so they do not receive the current user's pushes.
  delete from public.push_subscriptions
  where endpoint = v_endpoint
    and user_id <> v_uid;

  insert into public.push_subscriptions (
    user_id,
    endpoint,
    p256dh,
    auth_key,
    platform,
    user_agent,
    is_active,
    failure_count,
    last_error
  )
  values (
    v_uid,
    v_endpoint,
    v_p256dh,
    v_auth_key,
    v_platform,
    v_user_agent,
    true,
    0,
    null
  )
  on conflict (user_id, endpoint) do update
    set p256dh = excluded.p256dh,
        auth_key = excluded.auth_key,
        platform = excluded.platform,
        user_agent = excluded.user_agent,
        is_active = true,
        failure_count = 0,
        last_error = null,
        updated_at = now()
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.register_push_subscription(text, text, text, text, text) from public, anon;
grant execute on function public.register_push_subscription(text, text, text, text, text) to authenticated;

create or replace function public.unregister_push_subscription(
  p_endpoint text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_endpoint text := trim(coalesce(p_endpoint, ''));
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if v_endpoint = '' then
    return;
  end if;

  delete from public.push_subscriptions
  where user_id = v_uid
    and endpoint = v_endpoint;
end;
$$;

revoke all on function public.unregister_push_subscription(text) from public, anon;
grant execute on function public.unregister_push_subscription(text) to authenticated;

-- =====================================================================
-- 3. Server-Side Delivery Deduplication Log
-- =====================================================================
-- Strictly managed by the `send-chat-push` Edge Function using service_role
-- to prevent duplicate Web Push sends for the same chat_message_id.

create table if not exists public.chat_push_deliveries (
  chat_message_id bigint primary key references public.chat_messages(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  attempted_count integer not null default 0,
  sent_count integer not null default 0,
  expired_cleaned_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.chat_push_deliveries enable row level security;

revoke all on table public.chat_push_deliveries from public, anon, authenticated;
