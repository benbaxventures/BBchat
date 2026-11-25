-- BBchat database tests (pgTAP). Run: supabase/tests/run.sh (local stack must be up).
-- Everything happens inside one transaction that is rolled back, so no data is left behind.
-- People: Ama (A), Kofi (B), Esi (C, outsider), Yaw (D, for the rate limit).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(56);

-- Act as a signed-in person (what the REST API does with the person's token), or as no one.
create function pg_temp.act_as(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.act_as_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Four people sign in for the first time (Supabase stores phones without "+").
insert into auth.users (id, phone, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', '233200000101', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', '233200000102', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', '233200000103', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', '233200000104', 'authenticated', 'authenticated');

-- ---------------------------------------------------------------- profiles
select is(
  (select phone from profiles where id = '00000000-0000-0000-0000-00000000000a'),
  '+233200000101',
  'first sign-in creates a profile with the phone in +233 form'
);
select is(public.to_e164('+233 20 000 0101'), '+233200000101', 'to_e164 tidies spaces and +');
select is(public.to_e164('12'), null, 'to_e164 refuses a too-short number');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ update profiles set name = 'Ama', color = '#d97706' where id = auth.uid() $$, 'you can set your own name and colour');
select throws_ok($$ update profiles set phone = '+233209999999' where id = auth.uid() $$, '42501', null, 'you cannot change your phone number through the API');
update profiles set name = 'Hacked' where id = '00000000-0000-0000-0000-00000000000b';
select pg_temp.act_as_admin();
select is((select name from profiles where id = '00000000-0000-0000-0000-00000000000b'), '', 'you cannot rename someone else');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from profiles), 1, 'before any chat, you see only your own profile');

select pg_temp.act_as_admin();
set local role anon;
select throws_ok($$ select * from profiles $$, '42501', null, 'signed-out visitors cannot read profiles');
select throws_ok($$ select public.list_my_chats() $$, '42501', null, 'signed-out visitors cannot call the chat functions');
select pg_temp.act_as_admin();

-- ---------------------------------------------------------------- one-to-one chats
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select start_direct_chat('+233209876543') $$, 'P0002', 'not_on_bbchat', 'a number not on BBchat is reported as such');
select throws_ok($$ select start_direct_chat('+233200000101') $$, '22023', null, 'you cannot start a chat with your own number');
create temp table t_chat as select start_direct_chat('+233 20 000 0102') as id;
grant select on t_chat to authenticated;
select isnt((select id from t_chat), null, 'Ama starts a chat with Kofi by phone number');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is(start_direct_chat('+233200000101'), (select id from t_chat), 'Kofi starting a chat with Ama reuses the same chat');
select is((select count(*)::int from profiles), 2, 'chat partners can see each other''s profile');

-- ---------------------------------------------------------------- messages
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok(
  format($$ insert into messages (chat_id, kind, body, client_id) values (%L, 'text', '{"text":"Hello Kofi"}', 'm1') $$, (select id from t_chat)),
  'a member can send a message'
);
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'text', '{"text":"  "}') $$, (select id from t_chat)),
  '22023', null, 'an empty message is refused'
);
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'text', jsonb_build_object('text', repeat('a', 4001))) $$, (select id from t_chat)),
  '22001', null, 'a message over 4000 characters is refused'
);
select throws_ok(
  format($$ insert into messages (chat_id, sender_id, kind, body) values (%L, '00000000-0000-0000-0000-00000000000b', 'text', '{"text":"fake"}') $$, (select id from t_chat)),
  '42501', null, 'you cannot send a message in someone else''s name'
);
select throws_ok(
  format($$ insert into messages (chat_id, kind, body, client_id) values (%L, 'text', '{"text":"again"}', 'm1') $$, (select id from t_chat)),
  '23505', null, 'the same message id from the app is stored only once (safe to retry)'
);
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'video', '{"text":"x"}') $$, (select id from t_chat)),
  '23514', null, 'unknown message kinds are refused'
);
select lives_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'payment_demo', '{"text":"DEMO GH₵ 5","amount":"5","method":"MTN MoMo"}') $$, (select id from t_chat)),
  'a demo payment receipt can be sent'
);
select is(
  (select body ->> 'demo' from messages where kind = 'payment_demo'),
  'true',
  'payment receipts are always marked demo (no money moves)'
);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from messages where chat_id = (select id from t_chat)), 2, 'the other member reads the messages');
select is(
  (select unread from list_my_chats() where id = (select id from t_chat)),
  2,
  'Kofi''s chat list shows 2 unread'
);
select is(
  (select title from list_my_chats() where id = (select id from t_chat)),
  'Ama',
  'a one-to-one chat is titled with the other person''s name'
);
select is(
  (select last_message_preview from list_my_chats() where id = (select id from t_chat)),
  'DEMO GH₵ 5',
  'the chat list shows the latest message'
);
select lives_ok(format($$ select mark_chat_read(%L) $$, (select id from t_chat)), 'Kofi marks the chat read');
select is((select unread from list_my_chats() where id = (select id from t_chat)), 0, 'unread goes back to 0');

-- Esi is not in the chat.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from messages), 0, 'an outsider sees no messages');
select is((select count(*)::int from chats), 0, 'an outsider sees no chats');
select is((select count(*)::int from profiles), 1, 'an outsider sees only their own profile');
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'text', '{"text":"let me in"}') $$, (select id from t_chat)),
  '42501', null, 'an outsider cannot post into the chat'
);

-- ---------------------------------------------------------------- polls
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'poll', '{"text":"Q?","question":"Q?","options":["only one"]}') $$, (select id from t_chat)),
  '22023', null, 'a poll needs at least 2 options'
);
insert into messages (chat_id, kind, body)
values ((select id from t_chat), 'poll', '{"text":"Meetup time?","question":"Meetup time?","options":["Sat","Sun"]}');
create temp table t_poll as select id from messages where kind = 'poll';
grant select on t_poll to authenticated;
select lives_ok(format($$ select vote_poll(%L, 1) $$, (select id from t_poll)), 'a member votes');
select lives_ok(format($$ select vote_poll(%L, 0) $$, (select id from t_poll)), 'and can change the vote');
select is((select count(*)::int from poll_votes), 1, 'one vote per person');
select throws_ok(format($$ select vote_poll(%L, 5) $$, (select id from t_poll)), '22023', null, 'voting for an option that does not exist is refused');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok(format($$ select vote_poll(%L, 0) $$, (select id from t_poll)), 'P0002', null, 'an outsider cannot vote');

-- ---------------------------------------------------------------- blocking and reports
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into blocks (blocked_id) values ('00000000-0000-0000-0000-00000000000a');
insert into reports (reported_user_id, reason) values ('00000000-0000-0000-0000-00000000000a', 'spam');
select throws_ok($$ select * from reports $$, '42501', null, 'reports are send-only');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'text', '{"text":"are you there?"}') $$, (select id from t_chat)),
  '42501', null, 'once blocked, Ama cannot message Kofi'
);
select is((select count(*)::int from blocks), 0, 'people cannot see who blocked them');

-- ---------------------------------------------------------------- groups
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table t_group as select create_group('Tema Traders', array['+233200000103', '+233209999999']) as r;
grant select on t_group to authenticated;
select is(
  (select r -> 'missing' from t_group),
  '["+233209999999"]'::jsonb,
  'creating a group reports numbers that are not on BBchat'
);
select is(
  (select count(*)::int from chat_members where chat_id = ((select r ->> 'chat_id' from t_group))::uuid),
  2,
  'the group has its admin and the member who is on BBchat'
);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok(
  format($$ select add_group_members(%L, array['+233200000104']) $$, (select r ->> 'chat_id' from t_group)),
  '42501', null, 'only an admin can add people'
);
update chats set title = 'Renamed' where id = ((select r ->> 'chat_id' from t_group))::uuid;
select is(
  (select title from chats where id = ((select r ->> 'chat_id' from t_group))::uuid),
  'Tema Traders',
  'a non-admin cannot rename the group'
);
select lives_ok(
  format($$ delete from chat_members where chat_id = %L and user_id = auth.uid() $$, (select r ->> 'chat_id' from t_group)),
  'a member can leave a group'
);

-- ---------------------------------------------------------------- rate limit
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
create temp table t_dchat as select start_direct_chat('+233200000103') as id;
grant select on t_dchat to authenticated;
do $$
begin
  for i in 1..20 loop
    insert into public.messages (chat_id, kind, body) values ((select id from t_dchat), 'text', jsonb_build_object('text', 'msg ' || i));
  end loop;
end $$;
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'text', '{"text":"one too many"}') $$, (select id from t_dchat)),
  '54000', null, 'the 21st message within 10 seconds is refused'
);

-- ---------------------------------------------------------------- photos and voice notes
-- Esi and Yaw share t_dchat; Ama is not in it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner) values ('chat-media', %L, auth.uid()) $$, (select id from t_dchat) || '/photo1.jpg'),
  'a chat member can upload a file into the chat''s folder'
);
select lives_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'image', jsonb_build_object('text', '📷 Photo', 'path', %L)) $$,
    (select id from t_dchat), (select id from t_dchat) || '/photo1.jpg'),
  'a photo message points at a file in its own chat'
);
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'voice', jsonb_build_object('text', 'Voice message', 'path', %L)) $$,
    (select id from t_dchat), (select id from t_dchat) || '/missing.m4a'),
  '22023', null, 'a voice note must be uploaded before its message'
);
select throws_ok(
  format($$ insert into messages (chat_id, kind, body) values (%L, 'image', jsonb_build_object('text', 'x', 'path', %L)) $$,
    (select id from t_dchat), (select id from t_chat) || '/photo1.jpg'),
  '22023', null, 'a message cannot point at another chat''s files'
);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from storage.objects where bucket_id = 'chat-media'), 1, 'the other member can see the chat''s files');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from storage.objects where bucket_id = 'chat-media'), 0, 'an outsider sees none of the chat''s files');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name) values ('chat-media', %L) $$, (select id from t_dchat) || '/sneaky.jpg'),
  '42501', null, 'an outsider cannot upload into the chat''s folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('chat-media', 'not-a-chat/file.jpg') $$,
  '42501', null, 'files must be inside a chat''s folder'
);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
update storage.objects set name = name || '.bak' where bucket_id = 'chat-media';
select pg_temp.act_as_admin();
select is(
  (select count(*)::int from storage.objects where bucket_id = 'chat-media' and name like '%.bak'),
  0,
  'files cannot be renamed or replaced through the API'
);

select pg_temp.act_as_admin();
select * from finish();
rollback;
