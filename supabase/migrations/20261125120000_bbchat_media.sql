-- BBchat media: photos and voice notes in chats (BB-29; SYSTEM-DESIGN.md §3.1 "media").
--
--   * Files live in the private Storage bucket "chat-media", under "<chat id>/<file name>".
--   * Only members of that chat can add a file there or read it (row-level security on
--     storage.objects). Files can't be replaced or deleted through the API.
--   * Up to 10 MB each; photos (JPEG, PNG, WebP, HEIC) and voice notes (M4A/AAC, MP3, WebM, Ogg).
--   * Messages of kind 'image' and 'voice' carry the file's path in body.path. The database
--     checks that the path is inside the message's own chat and that the file was uploaded,
--     so a message can't point at another chat's files.
--   * The apps show files through short-lived signed links (one hour), never public URLs.
--
-- Needs Supabase Storage (every hosted project has it; the local stack starts it before the
-- migrations run).

-- ---------------------------------------------------------------------------
-- Message kinds
-- ---------------------------------------------------------------------------
alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check check (
  kind in ('text', 'poll', 'location', 'sticker', 'gif', 'game', 'translate', 'attachment', 'payment_demo', 'image', 'voice')
);

-- The chat a media file belongs to: the first folder of its path, if that is a chat id.
create function public.media_chat_id(p_name text)
returns uuid
language sql immutable set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_name, '/', 1)::uuid
  end;
$$;
revoke execute on function public.media_chat_id(text) from public, anon;
grant execute on function public.media_chat_id(text) to authenticated;

-- Same checks as before (see 20261125090000_bbchat_core.sql), plus photos and voice notes.
create or replace function public.check_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_text text := new.body ->> 'text';
  v_path text;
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
  elsif new.kind in ('image', 'voice') then
    -- The file must be in this chat's folder and already uploaded.
    v_path := new.body ->> 'path';
    if v_path is null or v_path !~ ('^' || new.chat_id::text || '/[A-Za-z0-9._-]{1,120}$') then
      raise exception 'A photo or voice note must be a file in this chat' using errcode = '22023';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'chat-media' and o.name = v_path) then
      raise exception 'The file has not been uploaded' using errcode = '22023';
    end if;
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

-- ---------------------------------------------------------------------------
-- The bucket and who can use it
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-media', 'chat-media', false, 10485760,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/heic',
    'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/webm', 'audio/ogg'
  ]
)
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "chat media: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-media' and public.is_chat_member(public.media_chat_id(name)));

create policy "chat media: members add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-media' and public.is_chat_member(public.media_chat_id(name)));
-- No update or delete policy: files can't be replaced or removed through the API.
