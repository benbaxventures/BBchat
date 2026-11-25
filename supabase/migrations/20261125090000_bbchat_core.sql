-- BBchat v2 backend, part 1: accounts, chats, messages, polls, safety.
-- Runs on Supabase (Postgres 15+). Apply with `supabase db push`, or paste into the SQL editor.
--
-- Security model (SYSTEM-DESIGN.md §3.4):
--   * Row-level security on every table: people read only the chats they belong to.
--   * Clients never insert chats or members directly; they call the functions below,
--     which check who is calling (auth.uid()).
--   * Messages are rate-limited (20 per 10 s per person) and refused from blocked people.
--   * Payments stay DEMO: kind 'payment_demo' is a receipt-shaped message, no money moves.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- One row per person, created automatically at first sign-in (trigger on auth.users).
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  phone text unique check (phone ~ '^\+[1-9][0-9]{6,14}$'), -- E.164, e.g. +233241234567
  name text not null default '' check (char_length(name) <= 60),
  about text not null default 'Available on BBchat' check (char_length(about) <= 140),
  color text not null default '#075E54' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'BBchat people. Phone is copied from auth.users and cannot be edited by the client.';

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  title text check (title is null or char_length(btrim(title)) between 1 and 80),
  -- one-to-one chats: "<smaller uuid>:<larger uuid>", so two people share exactly one chat
  direct_key text unique,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  last_message_preview text,
  constraint chats_kind_shape check (
    (is_group and title is not null and direct_key is null)
    or (not is_group and title is null and direct_key is not null)
  )
);

create table public.chat_members (
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index chat_members_user_idx on public.chat_members (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null default 'text' check (
    kind in ('text', 'poll', 'location', 'sticker', 'gif', 'game', 'translate', 'attachment', 'payment_demo')
  ),
  -- { "text": "…" } for every kind; polls add "question" and "options"; demo payments add "amount" and "method"
  body jsonb not null default '{}'::jsonb check (jsonb_typeof(body) = 'object' and pg_column_size(body) <= 8192),
  -- set by the app so a message re-sent after a dropped connection is stored once
  client_id text check (client_id is null or char_length(client_id) <= 64),
  created_at timestamptz not null default now(),
  unique (sender_id, client_id)
);
create index messages_chat_time_idx on public.messages (chat_id, created_at desc);
create index messages_sender_time_idx on public.messages (sender_id, created_at desc);

create table public.poll_votes (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  option_index int not null check (option_index between 0 and 9),
  voted_at timestamptz not null default now(),
  primary key (message_id, user_id) -- one vote per person; voting again changes it
);

create table public.blocks (
  blocker_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- Reports are write-only for people; BENBAX reviews them in the Supabase dashboard.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  reported_user_id uuid not null references public.profiles (id) on delete cascade,
  message_id uuid references public.messages (id) on delete set null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Helpers used by the security rules (security definer avoids rule recursion)
-- ---------------------------------------------------------------------------

create function public.is_chat_member(p_chat uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chat_members m
    where m.chat_id = p_chat and m.user_id = (select auth.uid())
  );
$$;

create function public.shares_chat_with(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.chat_members a
    join public.chat_members b on b.chat_id = a.chat_id
    where a.user_id = (select auth.uid()) and b.user_id = p_user
  );
$$;

create function public.is_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

-- Accepts "+233 24 123 4567" or "233241234567"; returns "+233241234567" or null if invalid.
-- The app already normalises (app/src/phone.js); this is the server-side check.
create function public.to_e164(p_phone text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when d ~ '^[1-9][0-9]{6,14}$' then '+' || d
    else null
  end
  from (select regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') as d) x;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- New sign-in → profile. Supabase stores the phone without "+".
create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, phone)
  values (new.id, public.to_e164(new.phone))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create function public.handle_user_phone_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set phone = public.to_e164(new.phone) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_phone_changed
after update of phone on auth.users
for each row when (old.phone is distinct from new.phone)
execute function public.handle_user_phone_change();

create function public.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch
before update on public.profiles
for each row execute function public.touch_updated_at();

-- Check a message before it is stored: shape per kind, rate limit, blocks.
create function public.check_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_text text := new.body ->> 'text';
  v_recent int;
  v_other uuid;
  v_is_group boolean;
begin
  if v_text is null or char_length(btrim(v_text)) = 0 then
    raise exception 'A message needs text' using errcode = '22023';
  end if;
  if char_length(v_text) > 4000 then
    raise exception 'Messages are limited to 4000 characters' using errcode = '22001';
  end if;

  if new.kind = 'poll' then
    if jsonb_typeof(new.body -> 'options') is distinct from 'array'
       or jsonb_array_length(new.body -> 'options') not between 2 and 10
       or char_length(coalesce(new.body ->> 'question', '')) not between 1 and 300 then
      raise exception 'A poll needs a question and 2 to 10 options' using errcode = '22023';
    end if;
  elsif new.kind = 'payment_demo' then
    -- Demo receipts only (BB-06). Real payments will be created by a server function, never by the app.
    new.body := new.body || '{"demo": true}'::jsonb;
  end if;

  -- 20 messages per 10 seconds per person (SYSTEM-DESIGN.md §3.4: rate-limit messages)
  select count(*) into v_recent
  from public.messages
  where sender_id = new.sender_id and created_at > now() - interval '10 seconds';
  if v_recent >= 20 then
    raise exception 'Too many messages. Please wait a few seconds.' using errcode = '54000';
  end if;

  -- One-to-one chat with someone who blocked you (or whom you blocked): refused.
  select c.is_group into v_is_group from public.chats c where c.id = new.chat_id;
  if not v_is_group then
    select m.user_id into v_other
    from public.chat_members m
    where m.chat_id = new.chat_id and m.user_id <> new.sender_id
    limit 1;
    if v_other is not null and public.is_blocked_between(new.sender_id, v_other) then
      raise exception 'You can''t message this person' using errcode = '42501';
    end if;
  end if;

  new.created_at := clock_timestamp(); -- the server's clock decides the order
  return new;
end;
$$;

create trigger messages_check
before insert on public.messages
for each row execute function public.check_message();

-- After a message: update the chat list preview and mark it read for the sender.
create function public.after_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.chats
  set last_message_at = new.created_at,
      last_message_preview = left(coalesce(new.body ->> 'question', new.body ->> 'text'), 120)
  where id = new.chat_id;

  update public.chat_members
  set last_read_at = greatest(last_read_at, new.created_at)
  where chat_id = new.chat_id and user_id = new.sender_id;
  return null;
end;
$$;

create trigger messages_after
after insert on public.messages
for each row execute function public.after_message();

-- ---------------------------------------------------------------------------
-- Functions the app calls (RPC). All check auth.uid() themselves.
-- ---------------------------------------------------------------------------

-- Open (or reuse) the one-to-one chat with the person who has this phone number.
create function public.start_direct_chat(p_phone text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_phone text := public.to_e164(p_phone);
  v_other uuid;
  v_key text;
  v_chat uuid;
begin
  if v_me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if v_phone is null then
    raise exception 'That is not a valid phone number' using errcode = '22023';
  end if;

  select id into v_other from public.profiles where phone = v_phone;
  if v_other is null then
    raise exception 'not_on_bbchat' using errcode = 'P0002', hint = 'Invite them to BBchat first.';
  end if;
  if v_other = v_me then
    raise exception 'That is your own number' using errcode = '22023';
  end if;
  if public.is_blocked_between(v_me, v_other) then
    raise exception 'You can''t message this person' using errcode = '42501';
  end if;

  v_key := least(v_me, v_other)::text || ':' || greatest(v_me, v_other)::text;
  select id into v_chat from public.chats where direct_key = v_key;
  if v_chat is null then
    insert into public.chats (is_group, direct_key, created_by)
    values (false, v_key, v_me)
    on conflict (direct_key) do nothing
    returning id into v_chat;
    if v_chat is null then -- created at the same moment by the other person
      select id into v_chat from public.chats where direct_key = v_key;
    end if;
  end if;

  insert into public.chat_members (chat_id, user_id)
  values (v_chat, v_me), (v_chat, v_other)
  on conflict do nothing;
  return v_chat;
end;
$$;

-- Add people (by phone) to a group the caller administers. Returns the numbers not on BBchat.
create function public.add_group_members(p_chat uuid, p_phones text[])
returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_phone text;
  v_user uuid;
  v_missing text[] := '{}';
begin
  if not exists (
    select 1 from public.chat_members m join public.chats c on c.id = m.chat_id
    where m.chat_id = p_chat and m.user_id = v_me and m.role = 'admin' and c.is_group
  ) then
    raise exception 'Only a group admin can add people' using errcode = '42501';
  end if;
  if coalesce(array_length(p_phones, 1), 0) > 255 then
    raise exception 'Add at most 255 people at a time' using errcode = '22023';
  end if;

  foreach v_phone in array coalesce(p_phones, '{}') loop
    select id into v_user from public.profiles where phone = public.to_e164(v_phone);
    if v_user is null then
      v_missing := v_missing || v_phone;
    elsif v_user <> v_me and not public.is_blocked_between(v_me, v_user) then
      insert into public.chat_members (chat_id, user_id) values (p_chat, v_user) on conflict do nothing;
    end if;
  end loop;
  return v_missing;
end;
$$;

-- Make a group with the caller as admin. Returns { chat_id, missing: [numbers not on BBchat] }.
create function public.create_group(p_title text, p_phones text[] default '{}')
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_chat uuid;
  v_missing text[];
begin
  if v_me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  insert into public.chats (is_group, title, created_by)
  values (true, btrim(p_title), v_me)
  returning id into v_chat;
  insert into public.chat_members (chat_id, user_id, role) values (v_chat, v_me, 'admin');
  v_missing := public.add_group_members(v_chat, p_phones);
  return jsonb_build_object('chat_id', v_chat, 'missing', to_jsonb(v_missing));
end;
$$;

-- Vote (or change a vote) on a poll in a chat the caller belongs to.
create function public.vote_poll(p_message uuid, p_option int)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_msg public.messages;
begin
  select * into v_msg from public.messages where id = p_message;
  if v_msg.id is null or v_msg.kind <> 'poll' or not public.is_chat_member(v_msg.chat_id) then
    raise exception 'Poll not found' using errcode = 'P0002';
  end if;
  if p_option < 0 or p_option >= jsonb_array_length(v_msg.body -> 'options') then
    raise exception 'No such option' using errcode = '22023';
  end if;
  insert into public.poll_votes (message_id, user_id, option_index)
  values (p_message, v_me, p_option)
  on conflict (message_id, user_id) do update set option_index = excluded.option_index, voted_at = now();
end;
$$;

-- Everything up to now in this chat has been read by the caller.
create function public.mark_chat_read(p_chat uuid)
returns void
language sql security definer set search_path = ''
as $$
  update public.chat_members
  set last_read_at = clock_timestamp()
  where chat_id = p_chat and user_id = (select auth.uid());
$$;

-- The caller's chat list, newest first, with the other person's name for one-to-one chats
-- and the number of unread messages. Runs with the caller's rights (row-level security applies).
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
  created_at timestamptz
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
    c.created_at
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

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages enable row level security;
alter table public.poll_votes enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;

-- Start from nothing, then grant only what the app needs. Signed-out visitors (anon) get nothing.
revoke all on public.profiles, public.chats, public.chat_members, public.messages,
  public.poll_votes, public.blocks, public.reports from anon, authenticated;

grant select on public.profiles to authenticated;
grant update (name, about, color) on public.profiles to authenticated;
grant select on public.chats to authenticated;
grant update (title) on public.chats to authenticated;
grant select, delete on public.chat_members to authenticated;
grant update (last_read_at) on public.chat_members to authenticated;
grant select, insert on public.messages to authenticated;
grant select on public.poll_votes to authenticated;
grant select, insert, delete on public.blocks to authenticated;
grant insert on public.reports to authenticated;

-- profiles: yourself, and people you share a chat with
create policy "profiles: read self and chat partners" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_chat_with(id));
create policy "profiles: edit own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- chats: members only; admins rename groups
create policy "chats: members read" on public.chats
  for select to authenticated
  using (public.is_chat_member(id));
create policy "chats: admins rename groups" on public.chats
  for update to authenticated
  using (
    is_group and exists (
      select 1 from public.chat_members m
      where m.chat_id = chats.id and m.user_id = (select auth.uid()) and m.role = 'admin'
    )
  );

-- chat_members: see the members of your chats; update your own read mark; leave groups
create policy "members: read in my chats" on public.chat_members
  for select to authenticated
  using (public.is_chat_member(chat_id));
create policy "members: update own read mark" on public.chat_members
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "members: leave a group" on public.chat_members
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.chats c where c.id = chat_id and c.is_group)
  );

-- messages: members read; members send as themselves
create policy "messages: members read" on public.messages
  for select to authenticated
  using (public.is_chat_member(chat_id));
create policy "messages: members send as themselves" on public.messages
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_chat_member(chat_id));

-- poll votes: visible to the chat's members (votes are cast through vote_poll)
create policy "poll votes: members read" on public.poll_votes
  for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_chat_member(m.chat_id)
    )
  );

-- blocks: your own list
create policy "blocks: own list" on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));
create policy "blocks: add" on public.blocks
  for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy "blocks: remove" on public.blocks
  for delete to authenticated using (blocker_id = (select auth.uid()));

-- reports: send only
create policy "reports: send" on public.reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));

-- Functions: signed-in people only.
revoke execute on function
  public.is_chat_member(uuid), public.shares_chat_with(uuid), public.is_blocked_between(uuid, uuid),
  public.start_direct_chat(text), public.add_group_members(uuid, text[]), public.create_group(text, text[]),
  public.vote_poll(uuid, int), public.mark_chat_read(uuid), public.list_my_chats(),
  public.handle_new_user(), public.handle_user_phone_change(), public.check_message(), public.after_message()
from public, anon;
grant execute on function
  public.is_chat_member(uuid), public.shares_chat_with(uuid), public.is_blocked_between(uuid, uuid),
  public.start_direct_chat(text), public.add_group_members(uuid, text[]), public.create_group(text, text[]),
  public.vote_poll(uuid, int), public.mark_chat_read(uuid), public.list_my_chats()
to authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: new messages, votes and memberships reach the app live.
-- Realtime applies the same row-level security, so people only receive their own chats.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.messages, public.poll_votes, public.chat_members;
