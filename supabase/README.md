# BBchat backend (Supabase)

The backend turns BBchat from an on-device demo into real messaging: sign-in with an SMS code, accounts, one-to-one and group chats, messages, photos and voice notes that reach the other person live. The web app (`app/`) and the mobile app (`mobile/`) use it the same way, so people on either can chat.

It runs on [Supabase](https://supabase.com) (Postgres, Auth, Realtime, Storage), the option recommended in [SYSTEM-DESIGN.md](../SYSTEM-DESIGN.md) §5. Each app switches to **live mode** only when it is built with the project's URL and public key. Without them it stays the demo.

---

## What is in this folder

| Path | What it is |
|---|---|
| `migrations/20261125090000_bbchat_core.sql` | The database: tables, row-level security, chat functions, message checks, realtime |
| `migrations/20261125120000_bbchat_media.sql` | Photos and voice notes: the private `chat-media` bucket, who can add and read files, the `image` and `voice` message kinds |
| `tests/database.test.sql` | 56 database tests (pgTAP): who can see and do what |
| `tests/run.sh` | Runs the database tests against the local stack |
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
| Safety | Row-level security on every table (outsiders see nothing). Max 20 messages per 10 seconds per person. Blocking: blocked people cannot message you or start a chat with you. Reports are write-only and reviewed in the dashboard. Signed-out visitors can read nothing. |

**Not included yet:** documents and video, push notifications when the app is closed (Web Push / Expo push), voice and video calls, Status / Channels / Communities sharing (the app marks those as previews in live mode), and real payments (need a licensed provider; see SYSTEM-DESIGN.md §3.3).

---

## Set up the real backend (BENBAX, about 30 minutes)

You need a Supabase account and an SMS provider account.

1. **Create a project** at supabase.com. Pick a region close to Ghana (for example Europe West). Keep the database password safe.
2. **Create the database.** In the dashboard open **SQL Editor**, paste the whole of `migrations/20261125090000_bbchat_core.sql` and run it, then do the same with `migrations/20261125120000_bbchat_media.sql` (it creates the photo and voice-note bucket; Storage is part of every project). *(Or, with the Supabase CLI: `supabase link --project-ref <ref>` then `supabase db push`.)*
3. **Turn on phone sign-in.** **Authentication → Sign In / Providers → Phone**: enable it and connect an SMS provider (Twilio, MessageBird, Vonage or Textlocal; a Ghana provider such as Hubtel or Arkesel can be connected through the **Send SMS hook**). Set the message to `Your BBchat code is {{ .Code }}`. Turn **email** sign-in off.
4. **Optional, for demos and app-store review:** in the same Phone settings, add **test phone numbers** with a fixed code. No SMS is sent for those.
5. **Connect the app.** In **Project Settings → API** copy the **Project URL** and the public key (called **anon public**, or **publishable** in newer projects). In **Vercel → Settings → Environment Variables** add:
   - `VITE_SUPABASE_URL` = the Project URL
   - `VITE_SUPABASE_ANON_KEY` = that public key

   Redeploy. The app is now in live mode: the header shows **Connected** instead of "Demo mode".
6. **Before real people use it:** publish a privacy policy, register with Ghana's Data Protection Commission (SYSTEM-DESIGN.md §3.4), and check **Authentication → Rate Limits** (SMS sends cost money).

The public (anon / publishable) key is meant to be in the app: what each person can read or change is decided by the row-level security in the migration. **Never** put the `service_role` (secret) key in the app or in Vercel.

---

## Work on it locally

Requirements: Docker and Node.js 22+.

```bash
supabase/local/up.sh
```

This starts Postgres, Auth, the REST API, Realtime and Storage on `http://localhost:54321`, applies the migrations, and prints two lines for `app/.env.local`:

```
VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=…
```

Then run the app (`npm run dev` in `app/`) and sign in with **+233 20 000 0001** to **+233 20 000 0009**, code **123456**. No SMS is sent. Open a second browser (or a private window) to be the other person.

| Command (in `app/`) | What it does |
|---|---|
| `npm run backend:up` / `backend:down` | Start the local backend / stop it and delete its data |
| `npm run test:db` | The 56 database tests |
| `npm run test:live` | Two people chatting, then a photo and a voice note, in real browsers through the local backend |
| `npm run test:live` in `mobile/` | A person on the mobile app (its web build) and a person on the web app: messages, location, photos and voice notes both ways, a group |

**Changing the database:** add a new file in `migrations/` (never edit one that has been applied to the real project), add tests to `tests/database.test.sql`, then `backend:down`, `backend:up`, `test:db`.

**About `local/realtime-runtime.exs`:** it is the Realtime image's own configuration with one line changed so it listens on IPv4. Some machines and CI containers have no IPv6, and the stock file then fails to start. It is only used by the local stack.
