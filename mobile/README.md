# BBchat mobile app

BBchat for iOS and Android, built with Expo and React Native. It lives in `mobile/` next to the web app (`app/`) and the backend (`supabase/`); see the [main README](../README.md).

## Run locally

Requires Node.js 22.18 or newer. In this folder, install dependencies with `npm install`, then start Expo with `npm start`. Open the project in Expo Go or use `npm run ios` / `npm run android` with the corresponding development environment installed. `npm run web` opens the same app in a browser.

## Live mode (real messaging)

With the backend settings, the app signs people in with their phone number and a 6-digit SMS code, and messages go through the same Supabase backend as the web app, so a person on the phone app can chat with a person on the web app. Without them it is the on-device demo.

Set these two values (EAS → Project → Environment variables for builds, or `mobile/.env.local` when developing; see `supabase/README.md` for where to find them):

```
EXPO_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<the public anon / publishable key>
```

Never put the `service_role` key in the app. In live mode:

- **Sign in:** phone number (Ghana by default; Nigeria, UK, USA too), SMS code, then your name the first time.
- **Chats:** start one with a phone number or an address-book contact; make groups from numbers (numbers not on BBchat are reported, not added). Messages arrive live; unread counts and a notification while the app is open (not for a muted chat).
- **Messages:** text, replies (the quoted text travels with the message), current location, **photos** (library or camera) and **voice notes** (tap the mic, then tap stop to send), stored in the backend's private storage. Each shows **Sending…**, **✓** (stored on the server; not "read") or **Not sent · Tap to retry**. Polls and demo payments made in the web app show as text.
- **Notifications:** while the app is open, a notice for messages in other chats; when it is closed, a push notification from the server (once notifications are allowed and the build has push set up: `eas init` and `eas credentials`, see [LAUNCH.md](../LAUNCH.md) step 12). Tapping one opens the chat. **Mute** (chat options) is saved on the server, so a muted chat stays quiet everywhere.
- **Safety:** block or report a person from the chat options (in a group, pick the member to report).
- **Delete my account:** in the profile, after typing DELETE. Removes the profile, messages, photos and voice notes from the server.
- **Kept on this phone:** pin, archive, the profile picture, status updates (marked as a preview), the dashboard.
- **Not yet:** documents, reactions and stars shared with others, deleting for everyone, calls.

Try it locally: start the backend (`supabase/local/up.sh` from the repository root), put the two values it prints into `mobile/.env.local` (as `EXPO_PUBLIC_…`), then `npm run web` and sign in with +233 20 000 0001 … 0029, code 123456 (no SMS is sent). `npm run test:live` runs a live chat between this app and the web app against that backend.

## Checks

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript |
| `npm run lint` | ESLint with Expo's rules (no warnings allowed) |
| `npm run test:unit` | Unit tests for dates, phone numbers and saved data (`tests/unit/`) |
| `npm run test:e2e` | Browser smoke tests on the web build at phone size (`tests/e2e/`) |
| `npm run test:live` | Live chat between this app and the web app through the local backend (`tests/live/`; start the backend first) |
| `npm run check` | Type check, lint and unit tests together |

CI runs all of them on every push (the `mobile` job in `.github/workflows/ci.yml`). The review findings for this app are BB-21 to BB-36 in [ISSUES.md](../ISSUES.md).

## Build installable mobile apps

BBchat targets native iOS and Android using Expo. EAS builds can run from this folder (`mobile/`). Before the first store upload, decide the app ID (BB-35). To create installable cloud builds, sign in to an Expo account with `npx eas-cli login`, then run:

- `npm run build:android` to create an Android APK for direct testing and installation.
- `npm run build:ios` to create an iOS internal-testing build. Apple signing credentials and registered test devices are required.
- `npm run build:all` to build both platforms.

For an iOS simulator build, use `npx eas-cli build --platform ios --profile development`. Store releases use the `production` profile; publishing to the App Store or Google Play additionally requires the corresponding developer accounts and store setup. Builds run through EAS and require an Expo account; no signed app binaries are included in this repository.

## What's included

- Search conversations and message text; filter unread, group, and archived chats.
- Create group conversations, and pin, archive, mute, mark unread, or delete chats.
- Reply to messages, add emoji reactions, star messages, and delete your own messages.
- Pick or take photos, and record and play back voice notes on supported devices.
- Import phone contacts with permission, share files, copy/share messages, and send a one-time current-location map link.
- Share text or photo status updates and browse sample updates.
- Sample chats with Ghanaian people and groups (Tema Traders, BENBAX Family), with times that stay right as days pass.
- Request device notification permission and send a local notification test.
- The Benbax logo and Benbax's green, cyan, and amber brand palette.
- Choose, crop, change, and remove a profile picture; the selected image is saved locally on this device.
- Local chat and status persistence on the current device.
- A dashboard that records and lists conversation openings locally on the current device (no payment or crypto features).
- A device-local password gate for the dashboard; native builds use secure storage.

## Current limitations

Without the backend settings this is a local-first prototype; messages, statuses, and dashboard connection records are not delivered to other users or synchronized across devices. With them, see **Live mode** above. A connection record is created when a conversation is opened and is stored only on that device. The dashboard password is a local app lock, not server authentication; on web, it is stored in browser storage and does not protect against someone with browser access. Real multi-user connection reporting requires a backend. Device contacts are only read after the user grants permission. Location is only accessed after the user selects “Share current location,” and BBchat sends a one-time map link rather than tracking location in the background. Local notification permissions and test notifications work on native builds; remote push delivery still requires EAS credentials, a push token registry, and a server. A backend is also required for accounts, real-time messaging, read receipts, online presence, group invitations, end-to-end encryption, cloud media storage, and live voice/video calls. Camera and microphone access require device permission; web browsers also require a secure context for media features. Local media references may not survive clearing app data or restarting a browser session.
