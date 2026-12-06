-- BBchat database tests (pgTAP). Run: supabase/tests/run.sh (local stack must be up).
-- Everything happens inside one transaction that is rolled back, so no data is left behind.
-- People: Ama (A), Kofi (B), Esi (C, outsider), Yaw (D, for the rate limit),
-- Efua (E, deletes her account) and Fiifi (F).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(87);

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

-- ---------------------------------------------------------------- push notifications
-- Esi's group with Ama, Kofi and Yaw. Kofi blocked Esi; Yaw muted the group.
select pg_temp.act_as_admin();
insert into private.settings (key, value) values ('push_url', 'http://push.test/push'), ('push_secret', 'test-secret')
on conflict (key) do update set value = excluded.value;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
update profiles set name = 'Esi' where id = auth.uid();
create temp table t_push as select (create_group('Push group', array['+233200000101', '+233200000102', '+233200000104']) ->> 'chat_id')::uuid as id;
grant select on t_push to authenticated;
select lives_ok(
  $$ select register_push('expo', 'ExponentPushToken[esi-phone]') $$,
  'you can register your phone for notifications'
);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok(
  $$ select register_push('web', 'https://fcm.googleapis.com/fcm/send/ama-browser',
       'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg') $$,
  'you can register your browser for notifications'
);
select throws_ok(
  $$ select register_push('web', 'https://fcm.googleapis.com/fcm/send/no-keys') $$,
  '23514', null, 'a browser must come with its encryption keys'
);
select throws_ok(
  $$ select register_push('expo', 'javascript:alert(1)') $$,
  '23514', null, 'a phone must come with an Expo push token'
);
select throws_ok(
  $$ insert into push_subscriptions (user_id, kind, endpoint) values (auth.uid(), 'expo', 'ExponentPushToken[direct]') $$,
  '42501', null, 'devices are added only through register_push'
);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select register_push('expo', 'ExponentPushToken[kofi-phone]');
insert into blocks (blocked_id) values ('00000000-0000-0000-0000-00000000000c');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select register_push('expo', 'ExponentPushToken[yaw-phone]');
select lives_ok(format($$ select set_chat_muted(%L, true) $$, (select id from t_push)), 'a member can mute a chat');
select throws_ok(
  format($$ select set_chat_muted(%L, true) $$, (select id from t_chat)),
  '42501', null, 'you cannot mute a chat you are not in'
);
select is((select count(*)::int from push_subscriptions), 1, 'you see only your own devices');
delete from push_subscriptions where endpoint = 'ExponentPushToken[esi-phone]';
select throws_ok(
  $$ select push_targets(gen_random_uuid()) $$,
  '42501', null, 'people cannot ask who gets notified'
);
select throws_ok(
  $$ select drop_push_subscriptions(array[gen_random_uuid()]) $$,
  '42501', null, 'people cannot remove other people''s devices'
);
set local role anon;
select throws_ok(
  $$ select register_push('expo', 'ExponentPushToken[anon]') $$,
  '42501', null, 'signed-out visitors cannot register devices'
);
select pg_temp.act_as_admin();
select is((select count(*)::int from push_subscriptions where user_id::text like '00000000-0000-0000-0000-00000000000_'), 4, 'nobody removed someone else''s device');

-- Esi writes to the group.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
create temp table t_pmsg as
with m as (insert into messages (chat_id, kind, body) values ((select id from t_push), 'text', '{"text":"Stock arrives Friday"}') returning id)
select id from m;
grant select on t_pmsg to service_role;
select pg_temp.act_as_admin();
set local role service_role;
select results_eq(
  $$ select endpoint, title, body from push_targets((select id from t_pmsg)) $$,
  $$ values ('https://fcm.googleapis.com/fcm/send/ama-browser'::text, 'Esi @ Push group'::text, 'Stock arrives Friday'::text) $$,
  'only Ama is notified: not the sender, not Kofi (blocked her), not Yaw (muted)'
);
select pg_temp.act_as_admin();
select is(
  (select count(*)::int from net.http_request_queue
   where url = 'http://push.test/push' and headers ->> 'Authorization' = 'Bearer test-secret'
     and convert_from(body, 'utf8')::jsonb ->> 'message_id' = (select id::text from t_pmsg)),
  1,
  'a new message calls the push function once, with its secret'
);

-- Nobody left to notify: no call at all.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select unregister_push('https://fcm.googleapis.com/fcm/send/ama-browser');
select is((select count(*)::int from push_subscriptions), 0, 'you can remove your own device');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select set_chat_muted((select id from t_push), true);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
insert into messages (chat_id, kind, body) values ((select id from t_push), 'text', '{"text":"Anyone?"}');
select pg_temp.act_as_admin();
select is((select count(*)::int from net.http_request_queue where url = 'http://push.test/push'), 1, 'no call when nobody can be notified');

-- ---------------------------------------------------------------- delete my account
-- Efua (E) leaves: she runs a group with Ama and Fiifi (F), has a chat with Ama, a group of
-- her own, and one uploaded photo.
select pg_temp.act_as_admin();
insert into auth.users (id, phone, aud, role) values
  ('00000000-0000-0000-0000-00000000000e', '233200000105', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000f', '233200000106', 'authenticated', 'authenticated');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
create temp table t_leave as select
  (create_group('Leaving group', array['+233200000101', '+233200000106']) ->> 'chat_id')::uuid as grp,
  (create_group('Just me', array['+233209999998']) ->> 'chat_id')::uuid as solo,
  start_direct_chat('+233200000101') as direct;
grant select on t_leave to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into messages (chat_id, kind, body) values ((select direct from t_leave), 'text', '{"text":"Hello Efua"}');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
insert into messages (chat_id, kind, body) values ((select direct from t_leave), 'text', '{"text":"My last words"}');
insert into messages (chat_id, kind, body) values ((select grp from t_leave), 'text', '{"text":"Group news"}');
insert into storage.objects (bucket_id, name, owner) values ('chat-media', (select direct from t_leave) || '/efua.jpg', auth.uid());

select is(
  (select array_agg(p) from my_media_paths() p),
  array[(select direct from t_leave) || '/efua.jpg'],
  'you can list the files you uploaded'
);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from my_media_paths()), 0, 'other people''s files are not in your list');
delete from storage.objects where name = (select direct from t_leave) || '/efua.jpg';
select pg_temp.act_as_admin();
select is(
  (select count(*)::int from storage.objects where name = (select direct from t_leave) || '/efua.jpg'),
  1,
  'you cannot delete someone else''s file'
);
set local role anon;
select throws_ok($$ select delete_my_account() $$, '42501', null, 'signed-out visitors cannot delete accounts');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select throws_ok(
  $$ select delete_my_account() $$,
  '55000', null, 'the account is not deleted while your photos and voice notes are still stored'
);
select lives_ok(
  format($$ delete from storage.objects where bucket_id = 'chat-media' and name = %L $$, (select direct from t_leave) || '/efua.jpg'),
  'you can delete your own files'
);
select lives_ok($$ select delete_my_account() $$, 'then you can delete your account');

select pg_temp.act_as_admin();
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-00000000000e'), 0, 'the account is gone');
select is((select count(*)::int from profiles where id = '00000000-0000-0000-0000-00000000000e'), 0, 'the profile is gone');
select is((select count(*)::int from messages where sender_id = '00000000-0000-0000-0000-00000000000e'), 0, 'all your messages are gone');
select is((select count(*)::int from storage.objects where owner = '00000000-0000-0000-0000-00000000000e'), 0, 'all your files are gone');
select is(
  (select role from chat_members where chat_id = (select grp from t_leave) and user_id = '00000000-0000-0000-0000-00000000000a'),
  'admin',
  'your group gets a new admin: the member who joined first'
);
select is((select count(*)::int from chats where id = (select solo from t_leave)), 0, 'a chat nobody else is in is deleted');
select is(
  (select last_message_preview from chats where id = (select direct from t_leave)),
  'Hello Efua',
  'the other person keeps the chat, without your last message in their list'
);
select is(
  (select last_message_preview from chats where id = (select grp from t_leave)),
  null,
  'a group whose only message was yours shows no preview'
);

select pg_temp.act_as_admin();
select * from finish();
rollback;
