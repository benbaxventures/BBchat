# BBchat by BENBAX

BBchat is a chat app for BENBAX (Katamanso / Apolonia / Tema, Ghana), in three parts that share one backend:

- **Web app** ([app/](app/)): phone + code sign-in, chats, status, calls, channels, communities, settings and a plugins panel (payments, polls, games, translate, scheduler and more). Installable on phones as a web app.
- **Mobile app** ([mobile/](mobile/)): the iPhone / Android app (Expo + React Native). See [mobile/README.md](mobile/README.md).
- **Backend** ([supabase/](supabase/)): accounts, chats, messages, photos and voice notes, notifications, safety. See [supabase/README.md](supabase/README.md).

**Going live:** [LAUNCH.md](LAUNCH.md) lists what BENBAX has to do, in order, to put BBchat in front of real people.

> ⚠️ **Status: two modes in one app.**
> **Demo mode** (the default): no server. Messages are not sent to anyone and get canned replies; chats are **saved on your own device** (BB-07) until you log out. Payments are always DEMO.
> **Live mode** (when built with the BBchat backend settings, in the web app and the mobile app): real sign-in by SMS code, real chats between people (phone app ↔ web app too), messages, photos and voice notes delivered live, notifications when the app is closed, block and report, Delete my account, and a privacy policy and terms. See [supabase/README.md](supabase/README.md). The real backend is built and tested locally but **not set up for BENBAX yet**: the steps are in [LAUNCH.md](LAUNCH.md).
> Review issues (see [ISSUES.md](ISSUES.md)): web app BB-01 to BB-20 all fixed; mobile app BB-21 to BB-36 fixed except BB-34 (needs a check on an Android phone) and BB-35 (app ID, a decision for BENBAX). The plan to a real product is in [SYSTEM-DESIGN.md](SYSTEM-DESIGN.md).

---

## Contents

1. [Repository layout](#1-repository-layout)
2. [How the app works](#2-how-the-app-works)
3. [Feature status](#3-feature-status)
4. [Demo sign-in](#4-demo-sign-in)
5. [Running locally](#5-running-locally)
6. [Deploying (Vercel)](#6-deploying-vercel)
7. [Configuration files](#7-configuration-files)
8. [Brand assets](#8-brand-assets)
9. [Issues, design and proof](#9-issues-design-and-proof)
10. [Contacts](#10-contacts)

---

## 1. Repository layout

```
BBchat/
├── app/                       ← the app: edit here
│   ├── src/
│   │   ├── main.jsx           entry: fonts, <App/>, service-worker registration
│   │   ├── App.jsx            all screens and state
│   │   ├── storage.js         save / load / clear on this device (BB-07)
│   │   ├── data.js            sample chats and calls (dated from "now"), countries, replies
│   │   ├── phone.js           phone numbers → +233… (E.164) (BB-17)
│   │   ├── time.js            "Today", "Yesterday", scheduler times (BB-19)
│   │   ├── notify.js          browser notifications (BB-18)
│   │   ├── lock.js            chat-lock PIN, stored only as a salted hash (BB-18)
│   │   ├── analytics.js       Google Analytics, only with consent (BB-15)
│   │   ├── backend/           live mode: api.js (Supabase calls), useLive.js (chats, live updates)
│   │   ├── media.jsx          live mode: photos, voice notes, recording
│   │   ├── icons.jsx          35 Lucide icons
│   │   ├── index.css          Tailwind, theme colours, animations
│   │   └── assets/            logos (288 px WebP used in the app; 500 px PNG master)
│   ├── public/                copied as-is into the build
│   │   ├── manifest.webmanifest   install-on-phone settings (BB-08)
│   │   ├── sw.js                  service worker: offline + install (BB-08)
│   │   ├── icons/                 192, 512, maskable, apple-touch, favicon-32
│   │   ├── favicon.ico
│   │   └── og-image.png           link-preview image, 1200×630 (BB-09)
│   ├── tests/
│   │   ├── unit/              phone, dates, chat lock (node --test)
│   │   ├── e2e/               browser smoke tests on phone + desktop (Playwright)
│   │   └── live/              two people chatting, photos and voice notes, through the local backend
│   ├── index.html             page title, description, sharing tags (BB-09)
│   ├── vite.config.js         build → app/dist/
│   ├── eslint.config.js · .prettierrc.json · playwright.config.js   (BB-20)
│   ├── playwright.live.config.js   live-mode browser tests
│   └── package.json
├── mobile/                    the iPhone / Android app (Expo, React Native; see its README)
│   ├── App.tsx                screens and state
│   ├── src/                   dates, phone numbers, saved data, sample chats; backend/ (live mode); screens/SignIn.tsx
│   └── tests/                 unit/, e2e/ (web build at phone size), live/ (phone app ↔ web app)
├── supabase/                  the backend: database migrations, push function, tests, local stack (see its README)
├── vercel.json                hosting (the only host: BB-12)
├── .github/workflows/ci.yml   checks on every push: web app, mobile app, backend (publishes nothing)
├── docs/                      architecture diagram
├── proof/                     before/after proof reports for management
├── README.md · ISSUES.md · SYSTEM-DESIGN.md · LAUNCH.md
└── BBchat-Review-and-Fix-Plan.docx
```

The handover's stubs, duplicates, fake dashboard and extra hosting files were removed in BB-10 and BB-11. They remain in git history (commit `bd3e148`).

---

## 2. How the app works

Everything runs in the browser. React state lives in `App` ([app/src/App.jsx](app/src/App.jsx)). Its tabs (`ChatPane`, `StatusTab`, `CallsTab`, `ChannelsTab`, `CommunitiesTab`, `SettingsTab`) are inner functions that share that state.

> The inner tabs are **called as functions** (`ChatPane({})`), not rendered as `<ChatPane />`. This is deliberate (BB-01): rendering a component declared inside `App` would remount it on every keystroke.

**Screen flow:** splash (1.9 s) → welcome → phone → code (`123456`) → profile → app (Chats · Status · Calls · Channels · Communities · Settings). A **returning signed-in user skips straight from the splash to their chats** (BB-07).

**Saved on the device (BB-07):** after sign-in, the profile, chats and messages, open chat, theme, wallpaper, plugin toggles, followed channels, status text and scheduled messages are saved in the browser's `localStorage` (key `bbchat:v1`) after every change. **Log out** deletes it and restarts the app. If storage is blocked (some private modes), the app still works, just without saving.

**Messages:** sending adds the message to the open chat. After 1.4 s, one of 5 canned replies arrives. Polls, payments, stickers and locations are message "kinds" in the same list.

**Payments:** simulated and labelled **DEMO** everywhere (PIN `1234`). No money moves (BB-06).

**Live mode:** if the build has `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, [app/src/backend/useLive.js](app/src/backend/useLive.js) replaces the demo data: the phone screen texts a real code, the profile is saved on the server, chats come from `list_my_chats()`, and new messages, poll votes and new chats arrive through Supabase Realtime. A message shows at once as "Sending…", then ✓✓ once stored, or "Not sent • Tap to retry" (a retry is never stored twice). "New chat" starts a chat by phone number or makes a group. **Photos** (Attach → Photos / Camera) and **voice notes** (tap the mic, talk, tap again) are uploaded to the backend's private storage and shown to the chat's members through short-lived links ([app/src/media.jsx](app/src/media.jsx)). Calls show "coming later"; Status, Channels and Communities are marked as previews. Without those settings, the Supabase library is never downloaded.

**Theme:** CSS variables in [app/src/index.css](app/src/index.css). The app starts from the device's light/dark setting, and the Settings → Theme toggle overrides it (BB-04).

**Offline and install (BB-08):** after the first visit, the service worker keeps a copy of the app, so it opens without signal. Pages are fetched fresh when online. Phones can install it to the home screen ("Add to Home screen" / "Install app").

---

## 3. Feature status

Legend: ✅ works · 🟡 simulated (demo only) · ❌ not working

| Area | Status | Notes |
|---|---|---|
| Typing in every field | ✅ | BB-01 |
| Sign-in | 🟡 | Fixed code `123456`, no SMS. Code paste + SMS autofill, numbers normalised to +233… (BB-17) |
| Chats, search, filters | ✅ | |
| Send message + reply | 🟡 / ✅ | Demo: canned reply. Live mode: real people, delivered live |
| Live mode: SMS sign-in, chats, groups, polls, unread counts | ✅ | Tested locally with two people (`npm run test:live`); needs BENBAX's Supabase project to go live |
| Live mode: photos and voice notes | ✅ | Private storage, members only, up to 10 MB; tested web ↔ web and phone app ↔ web |
| Live mode: notifications when the app is closed | ✅ | Web Push (browsers) and Expo push (phones); mute a chat to silence it; tapping opens the chat. Needs the push keys and function on the real project ([LAUNCH.md](LAUNCH.md) step 6) |
| Live mode: block and report | ✅ | Contact / group info (web), chat options (phone). Blocked people can't message you; reports go to BENBAX's dashboard |
| Live mode: Delete my account | ✅ | Settings (web), profile (phone), after typing DELETE. Removes profile, messages, photos, voice notes |
| Privacy policy and terms | 🟡 | Drafts at /privacy and /terms, linked at sign-up and in Settings; BENBAX's details and a lawyer's review still needed ([LAUNCH.md](LAUNCH.md) step 8) |
| Mobile app (iPhone / Android) | ✅ | Demo and live mode; tested on its web build; store builds need an Expo account ([mobile/README.md](mobile/README.md)) |
| Saved after reload, cleared on log out | ✅ | BB-07 |
| Install on phone, open offline | ✅ | BB-08 (needs HTTPS, so on the live site) |
| Page title, description, link preview | ✅ | BB-09 |
| Demo notices (no false claims) | ✅ | BB-05 |
| Payments | 🟡 | DEMO labels everywhere (BB-06) |
| Calls | 🟡 | "On call" pill only |
| Status, Channels, Communities, polls, games, translate, scheduler | 🟡 | Local demo only |
| Theme (Light / Dark), Wallpaper | ✅ | BB-04 |
| Notifications | ✅ | Asks the browser; replies in the background show a notification (BB-18). Live mode: also when BBchat is closed |
| Chat lock | ✅ | 4-digit PIN when the app opens and after 1 min in the background (BB-18) |
| Scheduler | ✅ | Starts at now + 1 h; sends while the app is open (BB-19) |
| Dates and times | ✅ | "Today", "Yesterday", weekday, from the real date (BB-19) |
| Analytics | ✅ | Off until a GA4 ID is set; then only after the visitor taps Allow (BB-15) |

---

## 4. Demo sign-in

| Step | Value |
|---|---|
| Country | any (Ghana +233 is the default) |
| Phone | a valid number for the country, e.g. Ghana `024 123 4567` (the leading 0 is dropped: **+233 24 123 4567**) |
| Code | `123456` (type or paste it; focus moves box to box) |
| Payment PIN | `1234` (demo) |

---

## 5. Running locally

Requirements: Node.js 22+ (CI uses Node 22) and a modern browser. No internet connection is needed for fonts; they are bundled.

```bash
cd app
```

```bash
npm install
```

```bash
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). Edits reload instantly. The service worker is only active in production builds.

The mobile app runs from `mobile/` (`npm install`, then `npm start` for Expo Go or `npm run web` in a browser); its scripts and live-mode settings are in [mobile/README.md](mobile/README.md).

| Script (in `app/`) | What it does |
|---|---|
| `npm run dev` | Development server with live reload |
| `npm run build` | Production build to `app/dist/` |
| `npm run preview` | Serves `app/dist/` locally (test offline and install here) |
| `npm run lint` | ESLint, no warnings allowed (BB-20) |
| `npm run format` / `format:check` | Prettier: fix / check code style |
| `npm run test:unit` | Unit tests (phone numbers, dates, chat lock), a few seconds |
| `npm run test:e2e` | Browser smoke tests on phone and desktop sizes; builds first. One-off setup: `npx playwright install chromium` |
| `npm run check` | Lint + format + unit tests + build: run before pushing |
| `npm run backend:up` / `backend:down` | Start / stop the local backend in Docker (see [supabase/README.md](supabase/README.md)) |
| `npm run test:db` | Database tests: who can see and do what (local backend must be running) |
| `npm run test:live` | Two people chatting in real browsers through the local backend |

---

## 6. Deploying (Vercel)

Vercel is the **only** hosting setup (BB-12). It builds the app from source on every push, so there is no built file to commit.

1. In Vercel, **import** the GitHub repository. Leave the settings empty; `vercel.json` provides them (install `npm ci --prefix app`, build `npm run build --prefix app`, output `app/dist`).
2. Choose the **production branch** (`main`). Other branches and pull requests get preview links automatically.
3. Optional, analytics (BB-15): in **Settings → Environment Variables** add `VITE_GA_MEASUREMENT_ID` = your GA4 Measurement ID (`G-…`), then redeploy. Without it, no analytics code runs and no consent banner shows.
4. Live mode (when the backend is set up): add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_VAPID_PUBLIC_KEY` (notifications) the same way. Steps: [supabase/README.md](supabase/README.md) and [LAUNCH.md](LAUNCH.md).
5. Add the domain `bbchat.benbaxco.com`, then create a DNS record `CNAME bbchat → cname.vercel-dns.com` at your DNS provider (Cloudflare: proxy **DNS only** while the certificate is issued).

Only `app/dist` is published. `proof/`, `docs/` and the markdown files are **never** served.

**Other hosts (not set up):** to host elsewhere, run `npm run build` and upload the *contents* of `app/dist/` to the web root (it must be the domain root, because paths start with `/`).

### Pre-deploy checklist

- [x] BB-01 to BB-06 fixed (typing, source, naming, theme, claims, payments)
- [x] BB-07 to BB-14 fixed (saving, install/offline, metadata, no fake dashboard, cleanup, one host, size, docs)
- [x] BB-15 to BB-20 fixed (consent-based analytics, safe areas, code paste + phone numbers, notifications + chat lock, real dates, lint + tests in CI)
- [x] Only the app is published (`outputDirectory: app/dist`)
- [x] Privacy policy and terms (drafts), block and report, notifications when closed, Delete my account
- [ ] Vercel project created and domain connected (needs BENBAX's Vercel and DNS access)
- [ ] Everything else before real people use it: [LAUNCH.md](LAUNCH.md)

---

## 7. Configuration files

**[vercel.json](vercel.json)**: install and build commands, output `app/dist`, clean URLs. Built files in `/assets/` (with content-hashed names) are cached for a year; `sw.js` is never cached, so updates reach users. It also adds `nosniff` and `Referrer-Policy` security headers. There is no catch-all rewrite, so missing pages return a real 404.

**[app/public/manifest.webmanifest](app/public/manifest.webmanifest)**: name "BBchat by BENBAX", `start_url` and `scope` `/`, standalone display, theme `#075E54`, 192, 512 and maskable 512 icons.

**[app/public/sw.js](app/public/sw.js)**: cache `bbchat-v5`. On install it caches the app shell plus the current JS and CSS. Pages are network-first (fresh when online, cached when offline); same-origin files are cache-first. Old caches are deleted on activate. In live mode it also shows the notifications the server pushes while BBchat is closed (not while the app is on screen). Tapping a notification focuses or opens the app on that chat (BB-18). **Change the `CACHE` name whenever `sw.js` itself changes.**

**[.github/workflows/ci.yml](.github/workflows/ci.yml)**: on every push and pull request it runs `npm ci`, `npm audit --omit=dev`, lint, the format check, unit tests, `npm run build`, checks the build output, then the Playwright smoke tests (the report is kept when one fails). It deploys nothing.

---

## 8. Brand assets

| File | Size | Used for |
|---|---|---|
| `app/src/assets/benbax-logo-288.webp` | 7 KB | All in-app logos (96 px max sharp; 280 px faint watermark) |
| `app/src/assets/benbax-logo-64.png` | 4.6 KB | Small header logo |
| `app/src/assets/benbax-logo.png` | 148 KB | **Master** (not shipped; used to generate the files above) |
| `app/public/icons/*` | 1–50 KB | Phone and desktop app icons |
| `app/public/og-image.png` | 35 KB | Link preview on WhatsApp, Facebook, X, LinkedIn |

Fonts: Sora and Plus Jakarta Sans (variable, self-hosted via `@fontsource-variable`). Palette: navy `#0a1931`, teal `#075E54` / `#128C7E`, green `#25D366`, gold `#f2b705`, chat background `#efeae2`.

---

## 9. Issues, design and proof

* **[ISSUES.md](ISSUES.md)**: all 20 issues (BB-01 to BB-20) by priority, each with its fix and how it was verified.
* **[SYSTEM-DESIGN.md](SYSTEM-DESIGN.md)**: goals, current system, target v2 (real accounts and messaging), roadmap, decisions needed.
* **[LAUNCH.md](LAUNCH.md)**: the steps to go live with real people, in order.
* **[proof/](proof)**: before/after reports for management (Week 2: BB-01 to BB-06; Week 3: BB-07 to BB-14).

---

## 10. Contacts

BENBAX — https://www.benbaxco.com · https://www.benbaxventures.com · Katamanso Apolonia, Tema, Ghana
