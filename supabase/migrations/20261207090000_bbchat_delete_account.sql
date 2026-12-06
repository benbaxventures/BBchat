-- BBchat backend, part 4: "Delete my account" (web: Settings; phone: profile).
--
-- The app first removes the person's photos and voice notes through the Storage API (files are
-- only really gone when deleted that way, not with SQL), then calls delete_my_account(), which
-- refuses while any of their files are left. Deleting the account deletes everything else with
-- it (on delete cascade): profile, messages and poll votes, chat and group memberships, blocks,
-- reports, notification devices.
--   * Groups keep working: if the person was a group's only admin, the member who joined
--     first becomes admin.
--   * Chats nobody else is in are deleted.
--   * Chat lists no longer show the person's last message as the preview.

-- People can delete files they uploaded themselves (the apps use this only when deleting the
-- account; there is no button to delete a single photo).
create policy "chat media: remove own files" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'chat-media'
    and (owner = (select auth.uid()) or owner_id = (select auth.uid())::text)
  );

-- The files to remove before deleting the account ("<chat id>/<file>"), including those in
-- chats the person has left.
create function public.my_media_paths()
returns setof text
language sql stable security definer set search_path = ''
as $$
  select name from storage.objects
  where bucket_id = 'chat-media'
    and (owner = (select auth.uid()) or owner_id = (select auth.uid())::text)
  order by name;
$$;

create function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_chats uuid[];
begin
  if v_me is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if exists (
    select 1 from storage.objects
    where bucket_id = 'chat-media' and (owner = v_me or owner_id = v_me::text)
  ) then
    raise exception 'Your photos and voice notes are not removed yet. Please try again.' using errcode = '55000';
  end if;

  select coalesce(array_agg(chat_id), '{}') into v_chats from public.chat_members where user_id = v_me;

  -- Groups where you are the only admin: the member who joined first becomes admin.
  update public.chat_members m
  set role = 'admin'
  from (
    select distinct on (o.chat_id) o.chat_id, o.user_id
    from public.chat_members mine
    join public.chats c on c.id = mine.chat_id and c.is_group
    join public.chat_members o on o.chat_id = mine.chat_id and o.user_id <> v_me
    where mine.user_id = v_me
      and mine.role = 'admin'
      and not exists (
        select 1 from public.chat_members a
        where a.chat_id = mine.chat_id and a.role = 'admin' and a.user_id <> v_me
      )
    order by o.chat_id, o.joined_at, o.user_id
  ) heir
  where m.chat_id = heir.chat_id and m.user_id = heir.user_id;

  -- Chats nobody else is in go, with their messages.
  delete from public.chats c
  where c.id = any (v_chats)
    and not exists (select 1 from public.chat_members o where o.chat_id = c.id and o.user_id <> v_me);

  -- The account. Profile, messages, memberships, blocks, reports and devices go with it.
  delete from auth.users where id = v_me;

  -- The other people's chat lists: preview of the latest message that is left.
  update public.chats c
  set (last_message_at, last_message_preview) = (
    select m.created_at, left(coalesce(m.body ->> 'question', m.body ->> 'text'), 120)
    from public.messages m
    where m.chat_id = c.id
    order by m.created_at desc
    limit 1
  )
  where c.id = any (v_chats);
end;
$$;

revoke execute on function public.my_media_paths(), public.delete_my_account() from public, anon;
grant execute on function public.my_media_paths(), public.delete_my_account() to authenticated;
