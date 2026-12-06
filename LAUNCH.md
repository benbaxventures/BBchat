# BBchat launch checklist

What BENBAX has to do, **in this order**, to put BBchat in front of real people. The code for every step is done and tested; what is left needs BENBAX's accounts, decisions and signatures.

**Already built:** SMS sign-in, one-to-one and group chats, live delivery, photos and voice notes, notifications when the app is closed, block and report, Delete my account, the privacy policy and terms (drafts), the web app and the phone app (iPhone / Android) on one backend.

| # | Step | Who | Needs | Time |
|---|---|---|---|---|
| 1 | Merge the work | Developer | GitHub | 1 hour |
| 2 | Make the decisions | Management | — | 1 meeting |
| 3 | Create the Supabase project | Developer | Supabase account | 30 min |
| 4 | Create the database | Developer | Step 3 | 15 min |
| 5 | Turn on SMS sign-in | Developer + finance | SMS provider account | 1–3 days (sender ID approval) |
| 6 | Turn on notifications | Developer | Supabase CLI | 30 min |
| 7 | Put the web app online | Developer | Vercel, DNS | 1 hour |
| 8 | Finish the legal pages | Management + lawyer | Step 2 | 1–2 weeks |
| 9 | Register with the Data Protection Commission | Management | Step 8 | 2–4 weeks |
| 10 | Test it yourselves | Everyone | Steps 3–7 | 1 day |
| 11 | Set up moderation | Management | Step 3 | 1 hour |
| 12 | Build and publish the phone apps | Developer | Expo, Apple, Google accounts | 1–2 weeks (store review) |
| 13 | Soft launch, then open up | Everyone | All of the above | 2–4 weeks |

Steps 8–9 and 12 take the longest and are mostly waiting: start them early, alongside 3–7. Real people should not be invited before step 9 is filed and step 10 passes.

---

## 1. Merge the work

The work is on the branch `claude/busy-mayer-tzglki`. Open a pull request into `main`, check that CI is green (web app, mobile app, backend), review, merge.

**Done when:** `main` has the four migrations in `supabase/migrations/` and CI passes on `main`.

## 2. Make the decisions

These go into the legal pages, the stores and the backend, and some cannot be changed later.

| Decision | Why it matters | Recommendation |
|---|---|---|
| Company name and postal address | Shown in the privacy policy and terms; the data controller | BENBAX's registered company |
| Support email and privacy email | Shown in the app, the legal pages and the stores; push services contact it | e.g. support@benbaxco.com, privacy@benbaxco.com |
| App ID (BB-35) | **Cannot change** after the first store upload | `com.benbax.bbchat` (or keep `com.bbchat.app` if BENBAX owns that name) |
| Supabase region | Where the data lives; stated in the privacy policy | EU West (Ireland), the closest to Ghana with good links |
| SMS provider | Cost per code, delivery in Ghana | A Ghana provider (Hubtel, Arkesel) through Supabase's Send SMS hook, or Twilio / Vonage |
| Supabase plan | Daily backups and support | Pro (paid) before launch: free projects pause when idle and have no daily backups |
| Launch date | Shown on the legal pages ("last updated") | — |

## 3. Create the Supabase project

At supabase.com create the project in the chosen region. Keep the database password in the password manager. In **Project Settings → API** note the **Project URL** and the public **anon / publishable** key (never use the `service_role` key outside Supabase).

**Done when:** the project dashboard opens and shows the URL and keys.

## 4. Create the database

Run the four migrations in order of their names ([supabase/README.md](supabase/README.md), "Set up the real backend", step 2): core, media, push, delete account.

**Done when:** **Table editor** shows `profiles`, `chats`, `chat_members`, `messages`, `blocks`, `reports`, `push_subscriptions`, and **Storage** shows the private `chat-media` bucket.

## 5. Turn on SMS sign-in

**Authentication → Sign In / Providers → Phone**: enable, connect the SMS provider, message `Your BBchat code is {{ .Code }}`. Turn email sign-in off. In **Authentication → Rate Limits** keep SMS sends low (each costs money). Add one **test phone number** with a fixed code for the app-store reviewers (step 12).

Ghana networks require an approved **sender ID** (for example `BBchat`); the provider files it, which takes a few days.

**Done when:** a real Ghana number receives a code and can sign in.

## 6. Turn on notifications

Follow "Turn on notifications when the app is closed" in [supabase/README.md](supabase/README.md): make the keys (`node supabase/functions/push/make-keys.mjs`), deploy the `push` function, add its secrets, and point the database at it.

**Done when:** **Edge Functions → push → Logs** shows a call after a message is sent (the count of devices is 0 until someone turns notifications on).

## 7. Put the web app online

In Vercel ([README.md](README.md), "Deploying"): import the repository, production branch `main`, and these environment variables:

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | the Project URL (step 3) |
| `VITE_SUPABASE_ANON_KEY` | the public anon / publishable key (step 3) |
| `VITE_VAPID_PUBLIC_KEY` | the public key from step 6 |
| `VITE_GA_MEASUREMENT_ID` | optional, only if BENBAX wants usage statistics (asked first) |

Connect `bbchat.benbaxco.com` (DNS: `CNAME bbchat → cname.vercel-dns.com`). The phone app links to the legal pages on this domain.

**Done when:** https://bbchat.benbaxco.com shows **Connected** after sign-in, and /privacy and /terms open.

## 8. Finish the legal pages

`app/public/privacy.html` and `app/public/terms.html` are drafts written from what the app really does. Fill every highlighted `[BENBAX: …]` gap (company name, address, emails, Supabase region, SMS provider, backup period, DPC number, launch date), then have a Ghanaian lawyer review both. Change the pages only through a pull request so the history is kept.

**Done when:** no yellow gaps are left and the lawyer has signed off.

## 9. Register with the Data Protection Commission

BBchat processes personal data (phone numbers, names, messages, photos, voice notes), so BENBAX must register as a data controller with Ghana's Data Protection Commission (Data Protection Act, 2012, Act 843), and renew the registration when it expires. Put the registration number in the privacy policy.

**Done when:** the registration is filed and its number is on /privacy.

## 10. Test it yourselves

With two phones and a laptop, on the live site and in a phone app build:

- [ ] Sign up with a real number; the SMS arrives; set a name
- [ ] Start a chat by number; make a group; messages arrive live both ways
- [ ] Send a photo and a voice note; they open on the other device
- [ ] Turn Notifications on (web Settings; phone permission), close the app, get a message: a notification arrives; tapping it opens the chat
- [ ] Mute the chat: no more notifications from it
- [ ] Block the other person: they cannot message you; unblock; report them: the report is in **Table editor → reports**
- [ ] Delete my account on a test number: the person disappears from the other device's chat; signing up again starts fresh
- [ ] Turn off Wi-Fi and data: the app still opens; messages show "Not sent • Tap to retry" and go when back online

**Done when:** every box is ticked on both the web app and the phone app.

## 11. Set up moderation

Reports arrive in **Table editor → reports** (who reported whom, the reason, when). Decide who reads them and how often (at least daily at launch), and what you do:

- warn, or
- suspend: in **Authentication → Users** open the person and ban them for a while (the Auth admin "ban duration"), or
- remove: **Delete user** there (deletes their account and messages; their photos and voice notes stay in **Storage → chat-media** until you delete them too).

Anything illegal (threats, child abuse material) goes to the police. Write the routine down in one page so a second person can cover.

## 12. Build and publish the phone apps

In `mobile/` ([mobile/README.md](mobile/README.md)):

1. Create an Expo account, run `eas init` (adds the project id), set the app ID chosen in step 2 in `app.json`.
2. In **EAS → Environment variables** set `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` (step 3) and, if the site is not on bbchat.benbaxco.com, `EXPO_PUBLIC_SITE_URL`.
3. `eas credentials`: Android push (Firebase Cloud Messaging) and iOS push (Apple push key), so notifications reach the phones.
4. `eas build --profile preview` and check on a real Android phone that the keyboard does not cover the message box (BB-34).
5. Google Play (US$25 once) and Apple Developer (US$99 a year): store listing, screenshots, the privacy policy link, the **Data safety** / **App privacy** forms (phone number, name, messages, photos, audio, device notification token; not sold; deletable in the app), and the test phone number from step 5 for the reviewers.
6. `eas build --profile production`, then `eas submit`.

**Done when:** both stores have approved the app.

## 13. Soft launch, then open up

Invite a small group first (for example 30–50 people from BENBAX's own community) for two weeks. Watch every day: SMS spend (provider dashboard), Supabase usage (**Reports**), the push function's logs, new reports. Fix what comes up, then open sign-up to everyone.

**Keep doing after launch:** read reports daily, check SMS spend weekly, renew the DPC registration on time, and keep the legal pages up to date when the app changes.

---

**Not in this launch** (later, each needs its own work): real payments (a licensed provider, Bank of Ghana rules), voice and video calls, documents and video messages, end-to-end encryption. The app already labels payments as DEMO and calls as "coming later".
