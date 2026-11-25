# BBchat — Review Findings & Fix Plan

Review date: 2026-11-11 (web app; the mobile app review is further down) · Scope: every file in the repo, plus a hands-on test of `index.html` in a browser (desktop 1024 px and mobile 375 px).

Work through the items **in order**. They are sorted by priority, and later items assume the earlier ones are done.

## Legend

| Indicator | Meaning | Rule |
|---|---|---|
| 🔴 **Critical** | Broken core function, or a legal / trust risk | Must fix **before any public deploy** |
| 🟠 **High** | Blocks maintenance or misleads users | Fix in the first sprint |
| 🟡 **Medium** | Quality, performance, SEO, PWA | Fix before calling it "v1" |
| 🟢 **Low** | Cleanup and polish | Fix when convenient |

Effort: **S** < 1 h · **M** ½–1 day · **L** several days
Status: `[ ]` open · `[~]` in progress · `[x]` done. Edit the checkbox in the table as you go.

---

## Summary board

| # | ID | Sev | Title | Effort | Status |
|---|---|---|---|---|---|
| 1 | BB-01 | 🔴 | Text fields lose focus after every keystroke | S | [x] quick fix 2026-11-12 |
| 2 | BB-02 | 🔴 | App source code is missing (only a compiled bundle exists) | M–L | [x] 2026-11-14 (recovered into `app/`) |
| 3 | BB-03 | 🔴 | Branded as a "WhatsApp Clone" | S | [x] naming 2026-11-12 (palette open) |
| 4 | BB-05 | 🔴 | False "end-to-end encrypted" claim | S | [x] 2026-11-12 |
| 5 | BB-06 | 🔴 | Fake payments use real provider names with no DEMO label | S | [x] 2026-11-12 |
| 6 | BB-04 | 🟠 | In-app Dark theme toggle does nothing | S | [x] 2026-11-14 |
| 7 | BB-07 | 🟠 | No persistence; log out does not clear state | M | [x] 2026-11-19 |
| 8 | BB-10 | 🟠 | Public dashboard shows made-up statistics | S | [x] 2026-11-19 |
| 9 | BB-11 | 🟠 | Stubs and duplicate files pose as real code | S | [x] 2026-11-19 |
| 10 | BB-12 | 🟠 | Four deploy targets configured; GitHub Pages publishes everything | S | [x] 2026-11-19 |
| 11 | BB-14 | 🟠 | Docs are wrong (missing `.htaccess`, wrong "separated" version, demo phone number) | S | [x] 2026-11-19 |
| 12 | BB-08 | 🟡 | PWA is broken: manifest not linked, service worker never registered and caches wrong files | M | [x] 2026-11-19 |
| 13 | BB-09 | 🟡 | `<title>` is "React Artifact"; no meta description, favicon or social tags | S | [x] 2026-11-19 |
| 14 | BB-13 | 🟡 | 443 KB HTML: 200 KB of base64 logo and the full Tailwind preflight inline | M | [x] 2026-11-19 |
| 15 | BB-15 | 🟡 | GA4 guide refers to a placeholder that does not exist | S | [x] 2026-11-25 |
| 16 | BB-16 | 🟡 | Invalid CSS and an undefined safe-area variable | S | [x] 2026-11-25 |
| 17 | BB-17 | 🟡 | OTP input: no paste, no labels; phone number not normalised | S | [x] 2026-11-25 |
| 18 | BB-18 | 🟢 | Settings toggles (Notifications, Chat lock) only change a label | S | [x] 2026-11-25 |
| 19 | BB-19 | 🟢 | Hard-coded dates and leftover export-tool code | S | [x] 2026-11-25 |
| 20 | BB-20 | 🟢 | No `.gitignore`, `package.json`, linting, tests or CI checks | M | [x] 2026-11-25 |

---

## 🔴 Critical

### BB-01 — Text fields lose focus after every keystroke · 🔴 · S

> ✅ **Quick fix applied 2026-11-12.** In `index.html`, all 17 call sites now call the inner components as plain functions (`Pt({…})`, `Ka({…})`, `Wa({})`, …) instead of `o(Pt,{…})`. Tested in the browser, typing key by key: the phone number (9 digits), OTP (auto-advance works while the countdown ticks), profile name, chat search ("mum" filters to Mum) and the message composer ("hello" + Enter sends, focus survives the auto-reply). Status, Calls, Channels, Settings and Chats still render, with no console errors.
> **2026-11-14:** carried into the recovered source (`BB-02`). In [app/src/App.jsx](app/src/App.jsx) the inner tabs are called as `PageShell({…})`, `ChatPane({…})`, `SettingsTab({})`, etc. A comment in the README (section 2) explains why. Moving them to module scope with props is an optional refactor, not a bug.

**Where:** `index.html`, inline `<script type="module">`, main component `Ia`. Seven sub-components are **declared inside** `Ia` and rendered as components: `Pt` (page wrapper), `Ka` (chat pane), `Wa`, `qa`, `Xa`, `Va`, `ja` (Status / Calls / Channels / Communities / Settings).

**What happens:** each render of `Ia` creates new function identities for these components. React treats each one as a *different component type*, so it unmounts and remounts the whole subtree on every state change. Every keystroke changes state, so the input is destroyed and recreated, and focus drops to `<body>`.

**Verified in the browser:**
- Phone, OTP, profile name and about, chat **search**, and the chat **message composer** each accept **one character**, then lose focus.
- In the OTP screen, auto-advance to the next box fails, and the 30 s countdown re-mounts the boxes every second.

**Impact:** the core feature (typing a message) is unusable for real users.

**Fix (quick, safe, no source needed):** none of the seven inner components uses hooks, so they can be **called as plain functions** instead of rendered as components. In the minified bundle, replace the 17 call sites:

```
o(Pt,{   →  Pt({      (5×)
o(Ka,{   →  Ka({      (2×)
o(Wa,{}) →  Wa({})    (2×)   … same for qa, Xa, Va, ja (2× each)
```

Match on a preceding `(`, `,`, `:`, `?` or space so that identifiers like `Lo(Pt,` are not touched.

**Fix (proper, after BB-02):** move each sub-component to module scope and pass the state it needs as props, or lift the state into context.

**Verify:** click the composer, type `hello` key by key, and confirm all five letters appear and the field keeps focus. Repeat for search, phone, profile name and OTP auto-advance.

---

### BB-02 — App source code is missing · 🔴 · M–L

> ✅ **Fixed 2026-11-14: source recovered into `app/`.** The original source was not available, so it was recovered from the compiled bundle with a Babel transform. The `jsx()` calls became JSX, and the minified names became meaningful ones (`Ia`→`App`, `Ka`→`ChatPane`, `Ae`→`sendMessage`, `Qt`→`payAmount`, about 100 in all). Seed data is in `src/data.js`, icons in `src/icons.jsx` and styles in `src/index.css` (Tailwind 3.4, `darkMode: "class"`).
> - **Build:** Vite 6 + `vite-plugin-singlefile` produces one self-contained `dist/index.html` (433 KB). `npm run release` copies it to the root `index.html`, so hosting is unchanged.
> - **Verified:** headless Edge drove the old and rebuilt apps through 12 screens (welcome, phone, profile, chat while typing, chat list, Status, Calls, Channels, Settings, payment, dark Settings, dark chat). **Pixels and text are identical**, with no console errors. `npm audit`: 0 vulnerabilities.
> - **Still optional:** split the 2,300-line `App.jsx` into one file per screen, and move to TypeScript.

**Where:** the whole repo. `index.html` is the compiled output of a React 18 + Tailwind 3.4.18 "artifact" export (the `<title>` is literally "React Artifact"). There is no `src/`, no `package.json` and no Tailwind config.
`index-separated.html`, `js/app.js` and `js/full-app.js` *claim* to be the maintainable version, but they are only 30-line stubs that print "open index.html".

**Impact:** every change means editing ~200 KB of minified JS. No one can review, test or safely extend it.

**Fix:**
1. Ask the person who handed over the site for the original source (or the chat/project in the AI tool that generated it; a `.freebuff/` folder suggests the Freebuff desktop tool).
2. If it cannot be recovered, rebuild it as Vite + React + TS + Tailwind. The formatted bundle (≈ 2,600 lines of app code after `prettier`) is a usable reference for screens, seed data and styling.
3. Split it into `src/screens/*`, `src/components/*`, `src/plugins/*` and `src/data/seed.ts`.

**Verify:** `npm run build` produces `dist/index.html`, and the app behaves the same as today (minus the bugs).

---

### BB-03 — Branded as a "WhatsApp Clone" · 🔴 · S

> ✅ **Naming fixed 2026-11-12.** The product is now "BBchat by BENBAX" in `manifest.json` (`name`), the `index-separated.html` `<title>`, `js/app.js`, `js/full-app.js`, both CSS headers and the `README-DEPLOY.md` title. `index.html` never contained "WhatsApp". `grep -ri whatsapp` now matches only this file and README.md.
> **Still open (design decision):** the colour palette and layout still closely follow WhatsApp. Moving the primary colour toward BENBAX navy `#0a1931` / gold `#f2b705` needs the owner's sign-off.

**Where:** the old `README.md` / `README-DEPLOY.md` title, `manifest.json` `name`, the `index-separated.html` `<title>`, `js/app.js`, and both CSS file headers. The UI also closely reuses WhatsApp's palette (`#075E54`, `#128C7E`, `#25D366`, `#efeae2`, `#d9fdd3`) and layout.

**Impact:** "WhatsApp" is a registered Meta trademark. Publicly calling the product a "WhatsApp Clone" on a company domain risks a takedown or app-store rejection. The first commit's README described it as "an original chat app inspired by familiar messaging workflows", which is the safer wording.

**Fix:** remove "WhatsApp" from every user-facing string and file. Consider shifting the primary colour toward BENBAX navy/gold so the product reads as its own brand. Get a business or legal decision on naming.

**Verify:** `grep -ri whatsapp .` returns only historical notes.

---

### BB-05 — False "end-to-end encrypted" claim · 🔴 · S

> ✅ **Fixed 2026-11-12.** Splash: "Loading BBchat demo…". Header badge: "Demo mode • local only". Chat banner: "🔒 Demo mode — messages stay on this device and are not sent or encrypted". Checked in the browser; no "end-to-end" or "BBchat Server" text is left in `index.html`.

**Where:** chat pane banner: "🔒 Messages are end-to-end encrypted on BBchat • BENBAX watermark active". Also the splash text "Connecting to BBchat Server…" and the app header badge "Connected to BBchat Server".

**Impact:** nothing is encrypted, and nothing even leaves the browser. A false security claim is a consumer-protection and trust problem.

**Fix:** replace it with an honest demo notice, e.g. "🔒 Demo mode — messages stay on this device and are not sent." Change the splash text to "Loading…".

**Verify:** search the bundle for `encrypted` and `Server`.

---

### BB-06 — Fake payments use real provider names with no DEMO label · 🔴 · S

> ✅ **Fixed 2026-11-12.**
> - **Pay sheet:** title "Send payment — DEMO", a yellow "DEMO ONLY — no money is moved. Never enter your real PIN." banner, the PIN label "DEMO PIN: 1234 (never your real PIN)", and the button "Demo pay GH₵ …".
> - **Success screen:** "Demo payment — no money moved" and "Share demo receipt in chat".
> - **Receipt bubble:** "DEMO • GH₵ 120 (not real)" with "… • demo receipt, no money moved". The chat message text reads "DEMO payment (no money moved): …".
> - **Seed data:** the "MTN MoMo" chat is now "Wallet Alerts (demo)", the "Binance Ghana" chat is "Crypto Desk (demo)", the "Binance Ghana" channel is "Crypto Basics", and the welcome chips "MTN MoMo" / "Binance Pay" became "Payments (demo)".
> - Checked end to end in the browser: open the sheet → PIN 1234 → share the receipt. No console errors.
> - **Still open:** the payment-method buttons still show the provider names (MTN MoMo, Vodafone Cash, AirtelTigo, Binance Pay), now inside a sheet labelled DEMO. Remove them if the business decision in `BB-03` says so.

**Where:** Pay plugin (MTN MoMo, Vodafone Cash, AirtelTigo, Binance Pay), a PIN hint "demo 1234", a "Payment sent ✓" screen and a shareable receipt bubble "Payment sent: GH₵ … via MTN MoMo". The seed chats "MTN MoMo" and "Binance Ghana" show "You received GH₵ 250.00".

**Impact:** a screenshot of a realistic "Payment sent" receipt can be used to deceive people. Using provider names implies a partnership that does not exist.

**Fix:** add a persistent **DEMO – no money is moved** badge on the Pay sheet, the success screen and the receipt bubble. Remove or rename the provider-branded seed chats. Never collect a real PIN in the client. Real payments must go through an official provider API with server-side verification (see the README, section 10).

**Verify:** every payment surface shows the DEMO badge.

---

## 🟠 High

### BB-04 — In-app Dark theme toggle does nothing · 🟠 · S

> ✅ **Fixed 2026-11-14** (in `app/src/App.jsx` and `app/src/index.css`, released to `index.html`).
> - The chosen theme is now set on `<html>` as `.dark` / `.light`, which override the device setting. The app starts from the device setting, so the Settings label is always correct.
> - The Classic chat wallpaper and the "TODAY" chip use theme variables. In light mode they keep the same colours.
> - **Found while testing:** before the fix, toggling Dark made the chat bubbles dark but left their text dark, so messages were unreadable. On a phone set to dark mode, Settings also said "Light".
> - **Verified** in headless Edge from both a light and a dark device setting: Dark → `rgb(11,20,26)`, Light → `rgb(238,242,239)`, and back again. All 10 light-theme screens are pixel-identical to before.

**Where:** Settings → Theme. It sets class `dark` on the root wrapper, but colours come from CSS variables that switch only inside `@media (prefers-color-scheme: dark)`. Only 4 `dark:` utilities exist.

**Verified:** after toggling, the label reads "Dark" and the toast says "Dark theme", but the body stays `rgb(238,242,239)` and the cards stay white.

**Fix:** duplicate the dark variable block under `.dark { … }` (or `:root.dark`), and put the class on `<html>` so that the body background also changes. Optionally offer System / Light / Dark.

**Verify:** toggle in Settings → the background and cards turn dark; toggle back → light.

---

### BB-07 — No persistence; log out does not clear state · 🟠 · M

> ✅ **Fixed 2026-11-19.** New [app/src/storage.js](app/src/storage.js) saves the signed-in user's profile, chats, open chat, theme, wallpaper, plugins, followed channels, status text and scheduled items in `localStorage` (`bbchat:v1`) after every change, with every access wrapped in try/catch. On return, the splash goes straight to the chats. **Log out** (3 buttons) deletes the saved data and remounts the app from scratch (new React key in `main.jsx`).
> **Verified** in headless Edge: send "Hello from Tema" → reload → still signed in, message still there. Log out → reload → welcome screen, message gone.

**Where:** all state is `useState` in `Ia`. There is no `localStorage` and no backend.

**Impact:** a page reload sends the user back to the splash and the sign-in flow, and every message and setting is lost. "Log out" only switches the screen back to welcome; profile and chats stay in memory.

**Fix (demo level):** persist `profile`, `chats`, `theme` and `wallpaper` to `localStorage` (wrapped in try/catch). Skip the sign-in flow if a profile exists. On log out, clear the storage and reset state.
**Fix (product level):** a real backend; see the README, section 10.

**Verify:** send a message, reload, and it is still there. Log out, reload, and you are back at welcome with no data.

---

### BB-10 — Public dashboard shows made-up statistics · 🟠 · S

> ✅ **Fixed 2026-11-19.** `dashboard.html` and `dashboard-bbchat.html` were deleted. **Verified:** `/dashboard.html` now returns 404 (before: 200 with "Total Users: 1,247 …").

**Where:** `dashboard.html` and its duplicate `dashboard-bbchat.html`: "Total Users: 1,247 • Total Chats: 3,420 • Total Minutes: 12,890 • Active Now: 42". Static text with no auth, reachable at `/dashboard`.

**Impact:** fabricated metrics on a public URL mislead anyone who finds them (investors, partners, users).

**Fix:** delete both files, or keep one behind auth with real data or clearly labelled sample data.

---

### BB-11 — Stubs and duplicate files pose as real code · 🟠 · S

> ✅ **Fixed 2026-11-19.** Removed `index-separated.html`, `js/`, `css/`, `assets/`, the root logo and favicon copies, `manifest.json`, `sw.js`, `README-DEPLOY.md`, `GA4-SETUP-GUIDE.md` and the root `index.html` (Vercel now builds from `app/`). Assets now live only in `app/src/assets` and `app/public`.

**Duplicates (byte-identical):** `dashboard.html` = `dashboard-bbchat.html` · `README.md`(old) = `README-DEPLOY.md` · `benbax-logo.png` = `assets/benbax-logo.png` · `favicon.ico` = `assets/favicon.ico` · `benbax-logo-64.png` = `assets/benbax-logo-64.png`.
**Near-duplicates / stubs:** `css/style.css` ≈ `css/full-style.css` · `js/app.js` ≈ `js/full-app.js` · `index-separated.html`.

**Impact:** a new developer will edit `js/app.js` or `css/style.css` and see no change. They also bloat whatever gets deployed.

**Fix:** delete the stubs and duplicates. Keep a single `public/` (or `assets/`) folder for the logo, favicon and manifest. Remove `README-DEPLOY.md` (superseded by `README.md`).

---

### BB-12 — Four deploy targets; GitHub Pages publishes everything · 🟠 · S

> ✅ **Fixed 2026-11-19. Host: Vercel only.** [vercel.json](vercel.json) builds from source (`npm ci/build --prefix app`) and publishes **only `app/dist`**, so `proof/`, `docs/` and the markdown files are never served. `_redirects` (Netlify) was removed. The GitHub Pages workflow was replaced by [ci.yml](.github/workflows/ci.yml), which builds, audits and checks the output on every push and publishes nothing. **Still to do (needs BENBAX access):** create the Vercel project and point the DNS record.

**Where:** `vercel.json`, `_redirects` (Netlify), `.github/workflows/static.yml` (GitHub Pages, `path: '.'`), and cPanel instructions.

**Impact:** with GitHub Pages enabled, every push to `main` publishes the whole repo, including `.freebuff/project-id`, internal docs and the fake dashboard. Two hosts behind one domain also cause confusion.

**Fix:** choose one host (Vercel is the best fit for the existing config). Delete the other configs. If you keep the GitHub Pages workflow, upload only a build folder (`path: dist`).

---

### BB-14 — Docs are wrong · 🟠 · S

> ✅ **Fixed 2026-11-19.** [README.md](README.md) was rewritten for the new layout, the Vercel-only deploy, saving on the device, offline and install. The misleading `README-DEPLOY.md` (which included a personal phone number) and `GA4-SETUP-GUIDE.md` were deleted. Analytics remains BB-15.

- The old README lists `.htaccess`. **It does not exist.**
- It says `index-separated.html` is "for maintenance". It is a stub (BB-02).
- It publishes a specific mobile number (`054…3031`) as the "demo phone". The app accepts any 9+ digit number. If that number belongs to a real person, remove it.
- `GA4-SETUP-GUIDE.md` refers to `G-BBCHAT`, which is not present (BB-15).

**Fix:** done in the new `README.md`. Delete `README-DEPLOY.md` and fix or delete `GA4-SETUP-GUIDE.md`.

---

## 🟡 Medium

### BB-08 — PWA is broken · 🟡 · M

> ✅ **Fixed 2026-11-19.** New [manifest.webmanifest](app/public/manifest.webmanifest) (192, 512 and maskable icons, `start_url` "/", standalone) linked from `index.html`. A new [sw.js](app/public/sw.js) is registered in production: it caches the app shell and the current JS/CSS on install, uses network-first for pages, and deletes old caches. The old root `manifest.json` and `sw.js` were removed.
> **Verified:** Chrome/Edge installability check (`Page.getInstallabilityErrors`) shows **0 errors** (before: `no-manifest`). With the network switched off, a reload **still opens the app** (before: browser error page).

- `index.html` has no `<link rel="manifest">`, and nothing calls `navigator.serviceWorker.register`.
- `sw.js` pre-caches `css/style.css` and `js/app.js` (unused stubs), uses cache-first forever, never deletes old caches and has no `skipWaiting` or update path. **If it is registered as-is, users get stuck on old versions.**
- `manifest.json`: `start_url: "/index.html"` breaks under a sub-path (GitHub Pages `/BBchat/`, cPanel `/bbchat/`). Icons are 64 and 500; installability needs **192×192 and 512×512** (plus a maskable icon).

**Fix:** generate 192/512/maskable icons, set `start_url: "./"` and `scope: "./"`, and link the manifest with `<meta name="theme-color">`. Either remove `sw.js` or replace it with a versioned, network-first-for-HTML worker (e.g. Workbox via `vite-plugin-pwa`).

**Verify:** Chrome DevTools → Application → Manifest shows no errors; Lighthouse PWA "Installable" passes.

---

### BB-09 — Page metadata · 🟡 · S

> ✅ **Fixed 2026-11-19.** `app/index.html` now has the title "BBchat by BENBAX — Chat · Call · Connect", a meta description, theme colour, canonical URL, favicon (ico + 32 px PNG), apple-touch-icon, Open Graph and Twitter tags, and a 1200×630 preview image ([og-image.png](app/public/og-image.png)).

`<title>React Artifact</title>`. No `meta description`, no favicon link, no `theme-color`, no Open Graph or Twitter tags.

**Fix:**

```html
<title>BBchat by BENBAX</title>
<meta name="description" content="BBchat — chat, call and connect. A BENBAX demo from Tema, Ghana.">
<meta name="theme-color" content="#0a1931">
<link rel="icon" href="favicon.ico">
<link rel="apple-touch-icon" href="icons/icon-192.png">
<link rel="manifest" href="manifest.json">
<meta property="og:title" content="BBchat by BENBAX">
<meta property="og:image" content="https://bbchat.benbaxco.com/icons/og.png">
```

---

### BB-13 — Page weight · 🟡 · M

> ✅ **Fixed 2026-11-19.**
> - The single-file build was replaced by a normal build: content-hashed JS/CSS/images, cached for a year (`vercel.json`).
> - The logo is a 288 px WebP (7 KB) instead of the base64 500 px PNG (148 KB).
> - Fonts are self-hosted variable fonts (`@fontsource-variable/sora`, `…/plus-jakarta-sans`), so there is no render-blocking Google Fonts request, and they work offline.
> - **Measured** cold load on simulated slow 4G (150 ms, 1.6 Mbps; median of 3): **first screen 1.92 s → 0.83 s**, fonts ready 2.83 s → 1.29 s, data **272 KB → 144 KB**.
> - Visual check: 10 of 12 screens are pixel-identical; the other two differ by 3 px and 200 px (the cedi sign "₵" glyph).

`index.html` is **443 KB**: ≈ 198 KB is the 500×500 logo as base64 (shown at most 96 px), ≈ 6 KB the 64 px logo, plus the full Tailwind preflight and a second copy of the Google Fonts `@import`.

**Fix:** serve the logo as a separate, cacheable file at 192 px in WebP/PNG (~10 KB). Load fonts with `<link rel="preconnect">` + `<link rel="stylesheet">` instead of `@import` (which blocks rendering). After BB-02, Vite and Tailwind purge produce a much smaller bundle with hashed filenames.

**Verify:** Lighthouse performance on mobile; target HTML + JS < 200 KB gzip.

---

### BB-15 — Analytics not installed · 🟡 · S

> ✅ **Fixed 2026-11-25.** [app/src/analytics.js](app/src/analytics.js) adds Google Analytics 4 **only with consent**. It is off unless the site is built with `VITE_GA_MEASUREMENT_ID` (set it in Vercel → Settings → Environment Variables). With an ID, a banner asks first; nothing is loaded from Google until the visitor taps **Allow**, and Settings → *Privacy • Usage statistics* turns it off again (and deletes the `_ga` cookies). The five events are wired: `new_user`, `chat_open`, `message_sent` (kind only), `plugin_used` (sheet name only), `payment_simulated` (method only). No message text, names or phone numbers are sent. Verified: a build with a test ID made 0 Google requests before consent and 1 after; the data sent held no message text or phone number. A build without an ID shows no banner and makes no Google requests (smoke test). **Still needed from BENBAX:** the real Measurement ID and a privacy policy page.

`GA4-SETUP-GUIDE.md` says "Replace G-BBCHAT in index.html". No `gtag` or GA code exists anywhere. The listed events (`new_user`, `chat_open`, `message_sent`, `plugin_used`, `payment_simulated`) are not wired.

**Fix:** decide whether analytics is wanted. If so, add the GA4 snippet with the real Measurement ID and a cookie-consent banner (Ghana's Data Protection Act 2012 and GDPR for EU visitors). Fire the five events from the relevant handlers.

---

### BB-16 — Invalid CSS and an undefined variable · 🟡 · S

> ✅ **Fixed 2026-11-25.** The stray `@import` and raw `@tailwind` lines disappeared with the Vite rebuild (BB-02): the built CSS contains neither (checked). The undefined `var(--safe-area-inset-top)` is replaced by `env(safe-area-inset-*)` through small classes in [app/src/index.css](app/src/index.css) (`safe-top`, `safe-pad`, `safe-bottom-nav`, `safe-bottom-sheet`, `safe-drawer`), and the viewport tag now has `viewport-fit=cover`. The bottom tab bar, bottom sheets and Plugins drawer also keep clear of the iPhone home bar. Side effect fixed: the splash screen had lost its top padding (an invalid variable resets it to 0); it is 24 px again (smoke test).

- In the last `<style>` block, `@import url(fonts…)` appears **after** other rules, so browsers ignore it. Raw `@tailwind base; @tailwind components; @tailwind utilities;` directives were left in the compiled CSS (ignored, but evidence of a broken build step).
- `paddingTop: var(--safe-area-inset-top)` is used on splash and other pages, but `--safe-area-inset-top` is never defined. On notched iPhones in standalone mode, content can sit under the status bar.

**Fix:** remove the stray `@import` and `@tailwind` lines. Use `env(safe-area-inset-top)` and add `viewport-fit=cover` to the viewport meta tag.

---

### BB-17 — OTP and phone input details · 🟡 · S

> ✅ **Fixed 2026-11-25.** Pasting a code (even "Your code is 123 456") fills all six boxes; the first box has `autocomplete="one-time-code"` for SMS autofill, and an autofilled code is spread across the boxes. Each box is labelled "Digit n of 6" inside a "6-digit code" group; Enter verifies. Phone numbers go through [app/src/phone.js](app/src/phone.js): `054 123 4567`, `+233 54 123 4567` and `00233541234567` all become `+233541234567` (E.164), shown as "+233 54 123 4567". Each country checks its own length (Ghana 9 digits after +233) with a clear message. The number is kept on the profile for the backend sign-in. 7 unit tests + 2 smoke tests.

- The OTP boxes have `maxLength=1` and no paste handler, so pasting `123456` only fills one box. No `autocomplete="one-time-code"`, so iOS/Android SMS autofill will not work once real SMS exists.
- The six OTP inputs have no `aria-label` (screen readers hear "edit text" × 6).
- The phone number is not normalised: entering `054…` displays `+233 054…` (Ghana numbers drop the leading 0 after +233).

**Fix:** handle `onPaste` and spread the digits; add `autocomplete="one-time-code"` on the first box and `aria-label="Digit n of 6"`; strip a leading `0` when a country code is chosen.

---

## 🟢 Low

### BB-18 — Settings toggles do nothing · 🟢 · S

> ✅ **Fixed 2026-11-25 (implemented).** **Notifications** now asks the browser for permission ([app/src/notify.js](app/src/notify.js)) and shows the real state (On / Off / Blocked / Not supported). A reply that arrives while BBchat is in the background shows a system notification (through the service worker, so it also works in the installed app on Android); tapping it opens BBchat. **Chat lock** ([app/src/lock.js](app/src/lock.js)) sets a 4-digit PIN, stored only as a salted SHA-256 hash. BBchat asks for it when it opens and after a minute in the background; 5 wrong PINs → 30 s wait; "Forgot PIN" logs out (clears the device). Turning it off needs the PIN. The label no longer promises "Disappearing" messages, which do not exist. 4 unit tests + 2 smoke tests.
"Notifications" and "Privacy • Chat lock" flip a label and show a toast, with no effect. Either implement them (Notification API permission request; a PIN screen for lock) or mark them "Coming soon".

### BB-19 — Hard-coded dates and leftover export-tool code · 🟢 · S

> ✅ **Fixed 2026-11-25.** Messages, chats and calls now store a timestamp and are labelled when shown ([app/src/time.js](app/src/time.js)): times today, "Yesterday", weekday, then the date. The sample chats are dated relative to the visitor's first open, and the chat shows a divider for each day ("Today", "Yesterday", …) instead of a fixed "TODAY". The scheduler starts at now + 1 h (rounded to 5 min), refuses past times, shows the target chat, and **actually sends** due messages while the app is open (overdue ones on the next open), marking them "Sent ✓". The sample scheduled item is tomorrow 9:00. The leftover export-tool script and `data-clippy` manifest were already gone after BB-02 (checked). 9 unit tests + 1 smoke test (with a fast-forwarded clock).
- The scheduler defaults to `2026-06-20 10:00` and a seeded item on `2026-06-20`, which is already in the past. Default to "now + 1 h".
- The seed message times ("09:24", "Yesterday") are static.
- Leftover export-tool code at the bottom of `index.html`: an external-link rewriter script and an empty `data-clippy-inline-media-manifest` JSON. Remove them in the rebuild.

### BB-20 — Project hygiene · 🟢 · M

> ✅ **Fixed 2026-11-25.** `.gitignore`, the git baseline and `package.json` were done earlier. Added: **ESLint 10** (`npm run lint`, zero warnings allowed), **Prettier** (`npm run format:check`), **unit tests** with Node's built-in runner (`npm run test:unit`, 18 tests: phone, dates, chat lock) and **Playwright smoke tests** (`npm run test:e2e`, 7 tests × phone + desktop = 14: sign-in → send a message → reload → theme toggle, plus code paste, chat lock, notifications, scheduler and analytics). CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) now runs all of these on every push and pull request on Node 22 and keeps the test report when something fails. `npm run check` runs the fast checks locally.
- No root `.gitignore` (add `node_modules/`, `dist/`, `.freebuff/`, `.vercel/`, `.env*`).
- Most files are **untracked** in git (only `README.md` and the workflow are committed). Commit a clean baseline before changing anything, so every fix is reviewable.
- No `package.json`, ESLint, Prettier, tests or PR checks. Add Playwright smoke tests for: sign-in → send a message → reload → theme toggle.

---

## 📱 Mobile app review (BB-21 to BB-36)

Review date: 2026-11-25 · Scope: the Expo / React Native app from the branch `benbaxventures-bbchat-mobile-app` (now in [mobile/](mobile/)): every source file, plus hands-on tests of its web build at phone size (Pixel 7). The iPhone and Android builds were not run (they need an Expo account and devices). Same legend as above.

| # | ID | Sev | Title | Effort | Status |
|---|---|---|---|---|---|
| 21 | BB-21 | 🔴 | Saved chats that can't be read are replaced by the sample chats (data loss) | S | [x] 2026-11-25 |
| 22 | BB-22 | 🔴 | "Delivered" ticks ✓✓ and green "online" dots, but nothing leaves the phone | S | [x] 2026-11-25 |
| 23 | BB-23 | 🔴 | Dashboard card "Verified Bitcoin received" | S | [x] 2026-11-25 |
| 24 | BB-24 | 🟠 | Android back button closes the app from inside a chat | S | [x] 2026-11-25 |
| 25 | BB-25 | 🟠 | A chat opens at its oldest message; new messages are below the screen | S | [x] 2026-11-25 |
| 26 | BB-26 | 🟠 | "Meta AI" button in the main header | S | [x] 2026-11-25 |
| 27 | BB-27 | 🟠 | Times are frozen text ("Now" forever); chat list not in latest-first order | M | [x] 2026-11-25 |
| 28 | BB-28 | 🟡 | One tap adds a ❤️; a message reading "Photo" shows blank; message ids can clash | S | [x] 2026-11-25 |
| 29 | BB-29 | 🟡 | Photos, voice notes and files are kept as temporary file links | M | [x] 2026-11-25 (live mode) |
| 30 | BB-30 | 🟡 | Sample people and wording don't fit Ghana / BENBAX | S | [x] 2026-11-25 |
| 31 | BB-31 | 🟡 | Icon-only buttons have no label for screen readers; 8 px text | S | [x] 2026-11-25 |
| 32 | BB-32 | 🟡 | Background pattern of 240 logos is re-rendered on every keystroke | S | [x] 2026-11-25 |
| 33 | BB-33 | 🟢 | No lint, tests or CI for the mobile app | M | [x] 2026-11-25 |
| 34 | BB-34 | 🟢 | Keyboard may cover the message box on Android (check on a device) | S | [ ] needs a device |
| 35 | BB-35 | 🟢 | App ID `com.bbchat.app`: decide before the first store upload | S | [ ] decision for BENBAX |
| 36 | BB-36 | 🟢 | Messages never leave the phone (no backend) | L | [x] 2026-11-25 |

### BB-21 — Saved chats that can't be read are replaced by the sample chats · 🔴 · S

> ✅ **Fixed 2026-11-25.** Saving and loading moved to [mobile/src/storage.ts](mobile/src/storage.ts). Data that can't be read is copied to a backup key before anything is saved; if the phone's storage itself fails, saving stays off for the session and the app says so. The profile photo has its own key. Data saved by the first version (`bbchat.local.v1`) is converted to the new format and the old entry is left untouched. 6 unit tests + 2 smoke tests (unreadable data is kept; old data is converted).

`App.tsx` loads everything from one storage key (`bbchat.local.v1`). If that read fails, or the saved data doesn't match what this version expects (for example after an app update changes the format), it shows the sample chats **and then saves them over the person's data**. Tested: saved data in an older shape was gone after one launch, replaced by Maya Chen & co. On Android the read can also fail once the saved data passes about 2 MB, which the profile photo (stored inside it as text) makes likely.

**Fix:** never save over data that couldn't be read: keep a copy under a backup key and stop autosaving if storage itself fails. Store the profile photo under its own key.

### BB-22 — "Delivered" ticks and "online" dots, but nothing leaves the phone · 🔴 · S

> ✅ **Fixed 2026-11-25.** No ✓✓ and no online dots anywhere; the chat header says "Demo chat on this phone" (groups: member count) instead of "online" / the dead "tap here"; each chat starts with "Demo: messages stay on this phone and are not sent."; the profile says the same. The Chats tab dot now appears only when there are unread chats. Smoke-tested.

Every message you send shows ✓✓ (the familiar "delivered" mark), every contact in "Start a conversation" has a green online dot, a new chat is marked online, and the chat header says "online". In this version messages stay on the phone and nobody's presence is known. Same kind of false claim as BB-05. The header's "tap here for contact info" does nothing when tapped.

**Fix:** no ticks or online dots in the on-device version; in live mode show real states (sending, sent, not sent). Replace the dead "tap here" line.

### BB-23 — Dashboard card "Verified Bitcoin received" · 🔴 · S

> ✅ **Fixed 2026-11-25.** The Bitcoin card and wording are gone. The dashboard (still behind its password) is "Chat activity on this phone": the count and list of chat openings, which stay on the phone. Smoke-tested.

The Dashboard tab says "A clear view of chat activity and verified Bitcoin" and shows **Verified Bitcoin received · 0 BTC**. There is no wallet or payment of any kind. The card promises a crypto-payment feature the app doesn't have, and taking crypto payments in Ghana needs Bank of Ghana / SEC clearance first (see SYSTEM-DESIGN.md §3.3). Same reasoning as BB-06 and BB-10 on the web app.

**Fix:** remove the Bitcoin card and wording. Keep the on-device chat-activity list.

### BB-24 — Android back button closes the app from inside a chat · 🟠 · S

> ✅ **Fixed 2026-11-25.** A `BackHandler` closes the open chat first (not while recording a voice note), then returns to the Chats tab, and only then lets Android close the app. Open sheets already close on back through their `Modal`. *Needs a check on an Android phone* (the web build has no back button).

The app has no navigation library and no `BackHandler`, so the Android back button (or back gesture) inside a chat leaves the app instead of returning to the chat list. Most phones in Ghana are Android.

**Fix:** handle the back button: close the open chat (and the open tab) first.

### BB-25 — A chat opens at its oldest message · 🟠 · S

> ✅ **Fixed 2026-11-25.** The message list scrolls to the newest message when a chat opens and when one is added, unless you have scrolled up to read older ones. Smoke-tested with a 60-message chat and with sending.

The message list never scrolls to the end. Tested with a 60-message chat: it opened on message 0; message 59 was off-screen. A message you send can also land below the screen.

**Fix:** scroll to the newest message when a chat opens and when a message is added.

### BB-26 — "Meta AI" button in the main header · 🟠 · S

> ✅ **Fixed 2026-11-25.** Removed (button and code).

The sparkles button at the top of the chat list opens meta.ai. It uses another company's product name in BBchat's main screen without an agreement (app stores reject apps that use third-party marks without permission), and it sends people out of the app. The web app dropped "WhatsApp Clone" branding for the same reason (BB-03).

**Fix:** remove it. Easy to restore if BENBAX gets an agreement.

### BB-27 — Times are frozen text · 🟠 · M

> ✅ **Fixed 2026-11-25.** Messages, chats and status updates store a timestamp; [mobile/src/time.ts](mobile/src/time.ts) labels them when shown (same rules as the web app) and the labels refresh every minute. Chats show day dividers ("Yesterday", "Today"). The list is pinned first, then latest first; sending moves the chat to the top. Old saved times ("9:42", "Yesterday", "Mon") are converted. 4 unit tests + 3 smoke tests.

Times are saved as text when something happens ("9:42", "Yesterday", "Now"), so a chat says "Now" forever and yesterday's "9:42" never becomes "Yesterday". The list is sorted only by pinned, so the chat you just wrote in doesn't move to the top. Same problem as BB-19 on the web app.

**Fix:** store a timestamp on each message and chat, format it when shown (time today, "Yesterday", weekday, date), and sort pinned first, then latest first. Convert data saved by the current version.

### BB-28 — Small message bugs · 🟡 · S

> ✅ **Fixed 2026-11-25.** Tap-to-react removed (reactions stay in the long-press menu); only photo captions hide the word "Photo"; ids are random (`newId`). Smoke-tested.

- One tap on any message adds or removes a ❤️ (tested). Easy to do by accident while scrolling. Reactions are already in the long-press menu.
- A text message that is exactly `Photo` shows as an empty bubble (tested), because that word is used to hide the caption of photos.
- Message ids are `Date.now()`, so two messages created in the same millisecond share an id.

**Fix:** remove tap-to-react; hide the caption only on photo messages; use random ids.

### BB-29 — Media kept as temporary file links · 🟡 · M

> ✅ **Fixed 2026-11-25 (live mode).** Photos and voice notes are uploaded to the backend's private Storage bucket (`supabase/migrations/20261125120000_bbchat_media.sql`: members of the chat only, 10 MB, files can't be replaced) and shown through one-hour signed links, so they survive restarts and reach the other person. The web app got the same (Attach → Photos / Camera, tap-to-record voice notes). Tested both ways between the phone app and the web app (`npm run test:live` in `mobile/`) and web to web (`app/tests/live/media.spec.js`), plus 9 database tests. The on-device demo keeps the limitation and says so in the profile sheet; documents are not uploaded yet.

Photos, voice notes and files are saved as links to the picker's or recorder's temporary copy. The operating system may clear those, and in the web build they stop working after a reload (the README already warns about this).

**Fix:** in live mode, upload to the backend's storage (done together with BB-36). The on-device version keeps the limitation, stated in the app.

### BB-30 — Sample content doesn't fit Ghana / BENBAX · 🟡 · S

> ✅ **Fixed 2026-11-25.** New samples in [mobile/src/seed.ts](mobile/src/seed.ts): Ama Mensah (Katamanso market), Tema Traders (harbour group, with sender names), Kwame Asante, BENBAX Family (Sunday lunch at Apolonia), Akosua Frimpong; contacts add Yaw Boateng and Efua Owusu; Communities opens Tema Traders. Times are relative to the first launch. The profile has a **Your name** field; your avatar initials and status posts use it.

The sample chats are Maya Chen, Noah Williams, Aria Patel, "Design friends" and "Sunday lunch crew", while the web app and BENBAX's audience are in Katamanso, Apolonia and Tema. Your own avatar is a fixed "B" and your status posts are by "You".

**Fix:** Ghanaian sample people and groups matching the web app (Ama Mensah, Kwame Asante, Tema Traders, …).

### BB-31 — Accessibility · 🟡 · S

> ✅ **Fixed 2026-11-25.** Every pressable has a role (button, tab, checkbox), and icon-only ones have labels (back, new chat, attach, calls, close, reactions, …); chat rows read "name, last message, time, unread". No text is smaller than 11 px.

Only 12 of the 64 buttons have an `accessibilityLabel`. Icon-only ones (back, new chat, attach, call, video, close) are read as "button" by TalkBack/VoiceOver. Some text is 8 px (the "YOUR SPACE, YOUR PEOPLE" label) or 11 px.

**Fix:** label every icon-only button and give buttons a role; raise the smallest text to at least 11 px.

### BB-32 — Background pattern cost · 🟡 · S

> ✅ **Fixed 2026-11-25.** `LogoPattern` is memoised with `React.memo`, so typing no longer re-renders its 240 images.

`LogoPattern` draws 240 copies of the logo behind each screen and is re-rendered with the whole app on every keystroke. That is noticeable on low-end Android phones.

**Fix:** memoise it (it never changes).

### BB-33 — No checks for the mobile app · 🟢 · M

> ✅ **Fixed 2026-11-25.** `npm run lint` (ESLint 9 + `eslint-config-expo`, zero warnings allowed), `npm run test:unit` (14 tests: dates, phone numbers, storage), `npm run test:e2e` (7 Playwright smoke tests on the web build at phone size) and `npm run check`. CI has a new **mobile** job running all of them. The audit warnings are unchanged (they are inside Expo's build tools; fixing them needs Expo to update).

Only `tsc` exists. No lint, no tests, nothing in CI. `npm audit` reports 14 warnings (2 high), all in Expo's build tools (glob, minimatch, postcss, image-size), not in code that ships in the app.

**Fix:** ESLint (`eslint-config-expo`), unit tests for the date and phone helpers, a browser smoke test on the web build, and a `mobile` job in CI.

### BB-34 — Keyboard on Android (to check on a device) · 🟢 · S

Expo SDK 54 always draws Android apps edge to edge, and `KeyboardAvoidingView` has no behaviour set on Android. On some Android versions the keyboard can then cover the message box. This can't be checked without a device or emulator.

**Fix:** test on a real Android phone; if the box is covered, use `behavior="padding"` on Android too or `react-native-keyboard-controller`.

### BB-35 — App ID · 🟢 · decision

`app.json` uses `com.bbchat.app` for both stores. An app ID can never change after the first upload, and this one implies owning the domain bbchat.app. **Decision for BENBAX:** keep it, or use one based on a domain BENBAX owns, e.g. `com.benbaxco.bbchat`. Not changed.

### BB-36 — Messages never leave the phone · 🟢 · L

> ✅ **Fixed 2026-11-25 (live mode).** Built with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`, the app uses the same backend as the web app ([mobile/src/backend/](mobile/src/backend/)): phone + SMS-code sign-in and name ([mobile/src/screens/SignIn.tsx](mobile/src/screens/SignIn.tsx)), chats started by number or from the address book, groups from numbers, live messages with Sending… / ✓ / Not sent · Tap to retry, replies, location, unread counts, a notification while open, catch-up after being offline, sign out. Pin / archive / mute stay on the phone; status updates are marked as a preview; demo-only actions (reactions, stars, delete) are hidden. Tested end to end: `npm run test:live` in `mobile/` has a person on the phone app and a person on the web app chat one-to-one and in a group (also in CI). Photos and voice notes follow with storage (BB-29).

The mobile app is on-device only. **Fix:** connect it to the same Supabase backend as the web app (live mode), so a person on the phone app and a person on the web app can chat.

---

## Suggested sprint plan

| Sprint | Items | Outcome |
|---|---|---|
| **0 — Baseline** (½ day) | BB-20 (git baseline + `.gitignore`) ✅, BB-11 ✅, BB-14 ✅ | Clean, honest repo |
| **1 — Make it usable & honest** (1 day) | BB-01 (quick patch), BB-05, BB-06, BB-03, BB-10, BB-09, BB-12 | Safe to put on a public URL as a **demo** |
| **2 — Rebuild source** (2–4 days) | BB-02 ✅ done, BB-04 ✅ done, BB-16, BB-13 | Maintainable Vite project, small bundle |
| **3 — Demo polish** (1–2 days) | BB-07 ✅, BB-08 ✅, BB-17 ✅, BB-18 ✅, BB-19 ✅, BB-15 ✅, BB-16 ✅, BB-20 ✅ | Installable PWA demo with persistence |
| **4 — Real product** | Backend, real OTP, real messaging, real payments | Out of scope for this review; needs product decisions |
