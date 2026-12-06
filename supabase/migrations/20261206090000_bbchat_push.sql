-- BBchat backend, part 3: notifications when the app is closed (push).
--
--   * push_subscriptions: the browsers (Web Push) and phones (Expo push tokens) to notify,
--     added by the apps through register_push() when the person turns notifications on.
--   * chat_members.muted: a muted chat sends no push (the apps call set_chat_muted();
--     list_my_chats() now returns it).
--   * Each new message makes one HTTPS call (pg_net, after the transaction commits) to the
--     `push` Edge Function (supabase/functions/push), which asks push_targets() who to notify
--     and sends the notifications. Nothing is called until BENBAX sets the function's address
--     and secret in private.settings (see supabase/README.md).
--   * People who blocked the sender, and the sender's own devices, are never notified.

create extension if not exists pg_net;

-- ---------------------------------------------------------------------------
-- Devices to notify
-- ---------------------------------------------------------------------------

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('web', 'expo')),
  -- web: the browser's push service URL; expo: the ExponentPushToken[…] of a phone
  endpoint text not null unique check (char_length(endpoint) between 10 and 1024),
  -- web only: the browser's public key and auth secret, to encrypt each notification for it
  p256dh text check (p256dh is null or p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text check (auth is null or auth ~ '^[A-Za-z0-9_-]{16,32}$'),
  created_at timestamptz not null default now(),
  constraint push_subscriptions_shape check (
    (kind = 'web' and endpoint ~ '^https?://' and p256dh is not null and auth is not null)
    or (kind = 'expo' and endpoint ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$' and p256dh is null and auth is null)
  )
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
comment on table public.push_subscriptions is 'Where to send push notifications. Added and removed by the apps through register_push / unregister_push.';

alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
create policy "push: own devices" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "push: remove own devices" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

-- Muted chats send no push. Changed only through set_chat_muted().
alter table public.chat_members add column muted boolean not null default false;

-- The chat list also says which chats you muted (the same on all your devices).
drop function public.list_my_chats();
create function public.list_my_chats()
returns table (
  id uuid,
  is_group boolean,
  title text,
  other_user_id uuid,
  other_phone text,
  color text,
  last_message_at timestamptz,
  last_message_preview text,
  unread int,
  created_at timestamptz,
  muted boolean
)
language sql stable security invoker set search_path = ''
as $$
  select
    c.id,
    c.is_group,
    coalesce(c.title, nullif(op.name, ''), op.phone, 'BBchat user') as title,
    op.id as other_user_id,
    op.phone as other_phone,
    coalesce(op.color, '#075E54') as color,
    c.last_message_at,
    c.last_message_preview,
    (
      select count(*)::int from public.messages m
      where m.chat_id = c.id and m.created_at > me.last_read_at and m.sender_id <> me.user_id
    ) as unread,
    c.created_at,
    me.muted
  from public.chat_members me
  join public.chats c on c.id = me.chat_id
  left join lateral (
    select p.id, p.name, p.phone, p.color
    from public.chat_members o
    join public.profiles p on p.id = o.user_id
    where o.chat_id = c.id and o.user_id <> me.user_id and not c.is_group
    limit 1
  ) op on true
  where me.user_id = (select auth.uid())
  order by coalesce(c.last_message_at, c.created_at) desc;
$$;
revoke execute on function public.list_my_chats() from public, anon;
grant execute on function public.list_my_chats() to authenticated;

-- ---------------------------------------------------------------------------
-- Functions the apps call
-- ---------------------------------------------------------------------------

-- Turn on push for this browser or phone. Signing in as someone else on the same device
-- moves the device to them. At most 10 devices per person (the oldest is dropped).
create function public.register_push(p_kind text, p_endpoint text, p_p256dh text default null, p_auth text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  insert into public.push_subscriptions (user_id, kind, endpoint, p256dh, auth)
  values (v_me, p_kind, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, kind = excluded.kind, p256dh = excluded.p256dh,
        auth = excluded.auth, created_at = now();
  delete from public.push_subscriptions
  where id in (
    select id from public.push_subscriptions
    where user_id = v_me
    order by created_at desc
    offset 10
  );
end;
$$;

-- Turn push off for this device (also done on sign-out).
create function public.unregister_push(p_endpoint text)
returns void
language sql security definer set search_path = ''
as $$
  delete from public.push_subscriptions
  where endpoint = p_endpoint and user_id = (select auth.uid());
$$;

create function public.set_chat_muted(p_chat uuid, p_muted boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.chat_members
  set muted = p_muted
  where chat_id = p_chat and user_id = (select auth.uid());
  if not found then
    raise exception 'You are not in this chat' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function
  public.register_push(text, text, text, text), public.unregister_push(text), public.set_chat_muted(uuid, boolean)
from public, anon;
grant execute on function
  public.register_push(text, text, text, text), public.unregister_push(text), public.set_chat_muted(uuid, boolean)
to authenticated;

-- ---------------------------------------------------------------------------
-- Used by the push function only (service role)
-- ---------------------------------------------------------------------------

-- Who to notify about a message, and what to show: every device of every other member who
-- has not muted the chat and has not blocked the sender.
create function public.push_targets(p_message uuid)
returns table (
  subscription_id uuid, kind text, endpoint text, p256dh text, auth text,
  chat_id uuid, title text, body text
)
language sql stable security definer set search_path = ''
as $$
  select
    s.id, s.kind, s.endpoint, s.p256dh, s.auth, m.chat_id,
    case
      when c.is_group then coalesce(nullif(p.name, ''), p.phone) || ' @ ' || c.title
      else coalesce(nullif(p.name, ''), p.phone)
    end,
    coalesce(
      nullif(left(coalesce(m.body ->> 'question', m.body ->> 'text'), 120), ''),
      case m.kind when 'image' then '📷 Photo' when 'voice' then '🎤 Voice note' else 'New message' end
    )
  from public.messages m
  join public.chats c on c.id = m.chat_id
  join public.profiles p on p.id = m.sender_id
  join public.chat_members cm on cm.chat_id = m.chat_id and cm.user_id <> m.sender_id and not cm.muted
  join public.push_subscriptions s on s.user_id = cm.user_id
  where m.id = p_message
    and not exists (
      select 1 from public.blocks b where b.blocker_id = cm.user_id and b.blocked_id = m.sender_id
    );
$$;

-- Devices the push services said are gone (the app was uninstalled, the person turned
-- notifications off in the browser…).
create function public.drop_push_subscriptions(p_ids uuid[])
returns void
language sql security definer set search_path = ''
as $$
  delete from public.push_subscriptions where id = any (p_ids);
$$;

revoke execute on function public.push_targets(uuid), public.drop_push_subscriptions(uuid[])
from public, anon, authenticated;
grant execute on function public.push_targets(uuid), public.drop_push_subscriptions(uuid[])
to service_role;

-- ---------------------------------------------------------------------------
-- New message → call the push function
-- ---------------------------------------------------------------------------

-- Settings that only the database owner can read (not exposed through the API).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.settings (
  key text primary key,
  value text not null
);
comment on table private.settings is
  'push_url: the push function''s address; push_secret: the PUSH_SECRET it was deployed with. Push is off until both are set.';

create function private.queue_push()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select value into v_url from private.settings where key = 'push_url';
  select value into v_secret from private.settings where key = 'push_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  -- Only when someone in the chat could get a notification.
  if not exists (
    select 1
    from public.chat_members cm
    join public.push_subscriptions s on s.user_id = cm.user_id
    where cm.chat_id = new.chat_id and cm.user_id <> new.sender_id and not cm.muted
  ) then
    return null;
  end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('message_id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 10000
  );
  return null;
end;
$$;
revoke execute on function private.queue_push() from public, anon, authenticated;

create trigger messages_push
after insert on public.messages
for each row execute function private.queue_push();
