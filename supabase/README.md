# BBchat backend (Supabase)

The backend turns BBchat from an on-device demo into real messaging: sign-in with an SMS code, accounts, one-to-one and group chats, messages, photos and voice notes that reach the other person live, and notifications when the app is closed. The web app (`app/`) and the mobile app (`mobile/`) use it the same way, so people on either can chat.

It runs on [Supabase](https://supabase.com) (Postgres, Auth, Realtime, Storage, Edge Functions), the option recommended in [SYSTEM-DESIGN.md](../SYSTEM-DESIGN.md) §5. Each app switches to **live mode** only when it is built with the project's URL and public key. Without them it stays the demo.

---

## What is in this folder

| Path | What it is |
|---|---|
| `migrations/20261125090000_bbchat_core.sql` | The database: tables, row-level security, chat functions, message checks, realtime |
| `migrations/20261125120000_bbchat_media.sql` | Photos and voice notes: the private `chat-media` bucket, who can add and read files, the `image` and `voice` message kinds |
| `migrations/20261206090000_bbchat_push.sql` | Notifications when the app is closed: the devices to notify, muted chats, and the call to the push function after each new message |
| `migrations/20261207090000_bbchat_delete_account.sql` | "Delete my account": removes the account and everything in it |
| `functions/push/` | The `push` Edge Function: sends each new message to the other members' browsers (Web Push) and phones (Expo). `make-keys.mjs` makes its keys |
| `tests/database.test.sql` | 87 database tests (pgTAP): who can see and do what |
| `tests/run.sh` | Runs the database tests against the local stack |
| `tests/webpush.test.ts` | Tests for the push encryption and signing, including the worked example in the Web Push standard (RFC 8291) |
| `local/` | A local Supabase stack in Docker for development and CI (no SMS is sent) |

## What the backend does

| Feature | How |
|---|---|
| Sign-in | Phone number + 6-digit SMS code (Supabase Auth). Numbers are stored as `+233…` (E.164), the same form the app produces (BB-17). A profile row is created at first sign-in. |
| Profiles | Name, about, colour. Visible only to you and the people you share a chat with. The phone number cannot be changed through the API. |
| One-to-one chats | `start_direct_chat(phone)`: finds the person by number, reuses the existing chat if there is one. A number that is not on BBchat gets a clear "not on BBchat yet" message. |
| Groups | `create_group(title, phones)` (caller becomes admin) and `add_group_members` (admins only). Numbers not on BBchat are reported back. Members can leave; only admins rename. |
| Messages | Text, polls, location, stickers, GIFs, game results, translations, and **demo** payment receipts (always marked `demo`, no money moves, BB-06). Max 4000 characters. A message re-sent after a dropped connection is stored once. |
| Live delivery | Supabase Realtime pushes new messages, poll votes and new chats to the people allowed to see them. The app catches up after being offline. |
| Unread counts | `list_my_chats()` returns each chat with its unread count; `mark_chat_read(chat)` clears it. |
| Polls | `vote_poll(message, option)`: one vote per person, can be changed; counts update live. |
| Photos and voice notes | Uploaded to the private Storage bucket `chat-media` under `<chat id>/…` (up to 10 MB; JPEG, PNG, WebP, HEIC; M4A, AAC, MP3, WebM, Ogg). Only the chat's members can add files there or read them; files can't be replaced or deleted through the API. A photo or voice-note message must point at an uploaded file in its own chat. The apps show files through links that expire after an hour. |
| Notifications when the app is closed | When notifications are on, each browser or phone registers itself (`register_push`). After each new message the database calls the `push` function (through `pg_net`, with a secret), which sends a notification to every other member's devices: name and the first 120 characters (📷 Photo / 🎤 Voice note for media). Not sent to the sender, to people who muted the chat (`set_chat_muted`), or to people who blocked the sender. Browser notifications are encrypted for that browser (Web Push); phones get them through Expo's push service. Devices that are gone (app uninstalled, permission withdrawn) are removed automatically. Off until BENBAX sets it up (below). |
| Delete my account | In web Settings and the phone profile, after typing DELETE. The app first removes the person's photos and voice notes from Storage (`my_media_paths()`, then the Storage API), then calls `delete_my_account()`, which refuses while any of their files are left. Deleting the account deletes their profile, messages, poll votes, memberships, blocks, reports and notification devices. A group they were the only admin of gets a new admin (the member who joined first); chats nobody else is in are deleted; other people's chat lists stop showing their last message. The number can sign up again later as a new account. |
| Safety | Row-level security on every table (outsiders see nothing). Max 20 messages per 10 seconds per person. Blocking: blocked people cannot message you or start a chat with you. Reports are write-only and reviewed in the dashboard. Signed-out visitors can read nothing. |

**Not included yet:** documents and video, voice and video calls, Status / Channels / Communities sharing (the app marks those as previews in live mode), and real payments (need a licensed provider; see SYSTEM-DESIGN.md §3.3).

---

## Set up the real backend (BENBAX, about 30 minutes)

You need a Supabase account and an SMS provider account.

1. **Create a project** at supabase.com. Pick a region close to Ghana (for example Europe West). Keep the database password safe.
2. **Create the database.** In the dashboard open **SQL Editor**, paste the whole of `migrations/20261125090000_bbchat_core.sql` and run it, then do the same with `migrations/20261125120000_bbchat_media.sql` (it creates the photo and voice-note bucket; Storage is part of every project) `migrations/20261206090000_bbchat_push.sql` (notifications) and `migrations/20261207090000_bbchat_delete_account.sql` (Delete my account). Run them in that order (the date at the start of each name). *(Or, with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.)*
3. **Turn on phone sign-in.** **Authentication → Sign In / Providers → Phone**: enable it and connect an SMS provider (Twilio, MessageBird, Vonage or Textlocal; a Ghana provider such as Hubtel or Arkesel can be connected through the **Send SMS hook**). Set the message to `Your BBchat code is {{ .Code }}`. Turn **email** sign-in off.
4. **Optional, for demos and app-store review:** in the same Phone settings, add **test phone numbers** with a fixed code. No SMS is sent for those.
5. **Connect the app.** In **Project Settings → API** copy the **Project URL** and the public key (called **anon public**, or **publishable** in newer projects). In **Vercel → Settings → Environment Variables** add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = that public key

   Redeploy. The app is now in live mode: the header shows **Connected** instead of "Demo mode".
6. **Turn on notifications when the app is closed** (see the next section).
7. **Before real people use it:** fill in and publish the privacy policy and terms (`app/public/privacy.html`, `terms.html`), register with Ghana's Data Protection Commission (SYSTEM-DESIGN.md §3.4), and check **Authentication → Rate Limits** (SMS sends cost money).

### Turn on notifications when the app is closed

Until this is done the apps still work; notifications then only show while BBchat is open.

1. **Make the keys** (once) on any computer with Node.js: `node supabase/functions/push/make-keys.mjs`. It prints `PUSH_SECRET`, `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. Keep them in your password manager.
2. **Deploy the function** with the Supabase CLI, from the repository folder:
   ```bash
   supabase functions deploy push --no-verify-jwt
   ```
   (`--no-verify-jwt` because the database calls it with `PUSH_SECRET`, not a person's sign-in.) Then in **Edge Functions → Secrets** add `PUSH_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (the values from step 1) and `VAPID_SUBJECT` = `mailto:` followed by BENBAX's support email (the browsers' push services use it to contact you if something is wrong).
3. **Tell the database where the function is.** In **SQL Editor** run, with your project ref and the same `PUSH_SECRET`:
   ```sql
   insert into private.settings (key, value) values
     ('push_url', 'https://<project-ref>.supabase.co/functions/v1/push'),
     ('push_secret', '<PUSH_SECRET>')
   on conflict (key) do update set value = excluded.value;
   ```
4. **Web app:** in Vercel add `VITE_VAPID_PUBLIC_KEY` = the public key from step 1, and redeploy. In **Settings → Notifications** the app now says "even when BBchat is closed".
5. **Phone app:** run `eas init` in `mobile/` (adds the Expo project id to `app.json`), then `eas credentials` to add the Android (Firebase Cloud Messaging) and iOS (Apple push key) credentials, as in Expo's push notification guide. Builds made after that receive notifications. If you turn on *enhanced push security* in the Expo account, also add the access token as the `EXPO_ACCESS_TOKEN` secret.

To check it: **Edge Functions → push → Logs** shows each call and how many devices were notified.

The public (anon / publishable) key is meant to be in the app: what each person can read or change is decided by the row-level security in the migration. **Never** put the `service_role` (secret) key in the app or in Vercel.

---

## Work on it locally

Requirements: Docker and Node.js 22+.

```bash
supabase/local/up.sh
```

This starts Postgres, Auth, the REST API, Realtime, Storage and the `push` function on `http://localhost:54321`, applies the migrations, and prints the lines for `app/.env.local`:

```
VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=…
VITE_VAPID_PUBLIC_KEY=…
```

Locally the push function sends nothing to Google, Apple, Mozilla or Expo: it is pointed at port 4199 on your machine, where the live tests listen.

Then run the app (`npm run dev` in `app/`) and sign in with **+233 20 000 0001** to **+233 20 000 0029**, code **123456**. No SMS is sent. Open a second browser (or a private window) to be the other person.

| Command (in `app/`) | What it does |
|---|---|
| `npm run backend:up` / `backend:down` | Start the local backend / stop it and delete its data |
| `npm run test:db` | The 87 database tests |
| `npm run test:push` | The push encryption tests (no backend needed) |
| `npm run test:live` | Two people chatting, a photo and a voice note, blocking and reporting, notifications when the app is closed, and deleting an account, in real browsers through the local backend |
| `npm run test:live` in `mobile/` | A person on the mobile app (its web build) and a person on the web app: messages, location, photos and voice notes both ways, a group; blocking and reporting, muting a chat, and deleting an account from the phone |

**Changing the database:** add a new file in `migrations/` (never edit one that has been applied to the real project), add tests to `tests/database.test.sql`, then `backend:down`, `backend:up`, `test:db`.

**About `local/realtime-runtime.exs`:** it is the Realtime image's own configuration with one line changed so it listens on IPv4. Some machines and CI containers have no IPv6, and the stock file then fails to start. It is only used by the local stack.
