// Live mode: notifications when BBchat is closed (push), through the local backend and its push
// function (supabase/functions/push). A recorder on this machine stands in for the browsers'
// push services and for Expo: supabase/local/docker-compose.yml points the function at it.
// Uses test numbers +233 20 000 0014 (Esi), 0015 (Yaw), 0016 (Kwame) and 0017 (Adwoa).
import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";

// Full Chromium: the lighter headless browser can't show notifications.
test.use({ channel: "chromium" });

const run = Date.now().toString(36);
const SUPABASE_URL =
  process.env.BBCHAT_SUPABASE_URL ?? "http://localhost:54321";
const envFile = new URL("../../../supabase/local/.env", import.meta.url);
const local = existsSync(envFile)
  ? Object.fromEntries(
      readFileSync(envFile, "utf8")
        .split("\n")
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    )
  : {};
const SERVICE_KEY =
  process.env.BBCHAT_SERVICE_ROLE_KEY ?? local.SERVICE_ROLE_KEY ?? "";
const ANON_KEY = process.env.BBCHAT_SUPABASE_ANON_KEY ?? local.ANON_KEY ?? "";
const VAPID_PUBLIC_KEY = local.VAPID_PUBLIC_KEY ?? "";
// The push function runs in Docker; this machine is host.docker.internal there.
const RECORDER = "http://host.docker.internal:4199";

// ---------------------------------------------------------------- the recorder

const received = [];
let expoAnswer = "ok"; // or "DeviceNotRegistered": the phone uninstalled BBchat
const recorder = createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const body = Buffer.concat(chunks);
    received.push({ path: req.url, headers: req.headers, body });
    if (req.url === "/expo") {
      const tickets = JSON.parse(body.toString()).map(() =>
        expoAnswer === "ok"
          ? { status: "ok", id: "ticket" }
          : {
              status: "error",
              message: "not registered",
              details: { error: expoAnswer },
            },
      );
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ data: tickets }));
    } else {
      res.statusCode = 201; // what a push service answers
      res.end();
    }
  });
});
test.beforeAll(
  () => new Promise((resolve) => recorder.listen(4199, "0.0.0.0", resolve)),
);
test.afterAll(() => new Promise((resolve) => recorder.close(resolve)));

async function nextRequest(match) {
  await expect.poll(() => received.some(match), { timeout: 20_000 }).toBe(true);
  return received.find(match);
}

// ---------------------------------------------------------------- Web Push, receiver side

const b64u = (bytes) => Buffer.from(bytes).toString("base64url");
const fromB64u = (text) => new Uint8Array(Buffer.from(text, "base64url"));
const utf8 = (text) => new TextEncoder().encode(text);

async function hmac(key, data) {
  const k = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

/** Decrypt a push message the way the browser does (RFC 8291). */
async function decrypt(body, browserKeys, authSecret) {
  const salt = body.subarray(0, 16);
  const idlen = body[20];
  const serverPublic = body.subarray(21, 21 + idlen);
  const browserPublic = new Uint8Array(
    await crypto.subtle.exportKey("raw", browserKeys.publicKey),
  );
  const serverKey = await crypto.subtle.importKey(
    "raw",
    serverPublic,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: serverKey },
      browserKeys.privateKey,
      256,
    ),
  );
  const ikm = await hmac(
    await hmac(authSecret, shared),
    Buffer.concat([
      utf8("WebPush: info\0"),
      browserPublic,
      serverPublic,
      new Uint8Array([1]),
    ]),
  );
  const prk = await hmac(salt, ikm);
  const cek = (
    await hmac(
      prk,
      Buffer.concat([
        utf8("Content-Encoding: aes128gcm\0"),
        new Uint8Array([1]),
      ]),
    )
  ).slice(0, 16);
  const nonce = (
    await hmac(
      prk,
      Buffer.concat([utf8("Content-Encoding: nonce\0"), new Uint8Array([1])]),
    )
  ).slice(0, 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, [
    "decrypt",
  ]);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce },
      key,
      body.subarray(21 + idlen),
    ),
  );
  return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)));
}

/** The push service checks this header: a JWT signed with BBchat's VAPID key. */
async function checkVapid(header) {
  const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(header) ?? [];
  expect(k).toBe(VAPID_PUBLIC_KEY);
  const [head, claims, signature] = token.split(".");
  const pub = fromB64u(VAPID_PUBLIC_KEY);
  const key = await crypto.subtle.importKey(
    "raw",
    pub,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    fromB64u(signature),
    utf8(`${head}.${claims}`),
  );
  expect(valid).toBe(true);
  const { aud, exp } = JSON.parse(Buffer.from(claims, "base64url").toString());
  expect(aud).toBe(RECORDER);
  expect(exp).toBeGreaterThan(Date.now() / 1000);
}

// ---------------------------------------------------------------- helpers

async function admin(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
  });
  expect(res.status).toBe(200);
  return res.json();
}

const subscriptionCount = async (endpoint) =>
  (
    await admin(
      `push_subscriptions?select=id&endpoint=eq.${encodeURIComponent(endpoint)}`,
    )
  ).length;

async function signIn(page, localNumber, name) {
  await page.goto("/");
  await page.getByRole("button", { name: /Agree and Continue/ }).click();
  await page.getByLabel("PHONE NUMBER").fill(localNumber);
  await page.getByRole("button", { name: /Next/ }).click();
  await page.getByLabel("Digit 1 of 6").pressSequentially("123456");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  const nameBox = page.getByPlaceholder("e.g. BENBAX");
  const connected = page.getByText("Connected", { exact: true });
  await expect(nameBox.or(connected)).toBeVisible({ timeout: 15_000 });
  if (await nameBox.isVisible()) {
    await nameBox.fill(name);
    await page.getByRole("button", { name: /Enter BBchat/ }).click();
  }
  await expect(connected).toBeVisible({ timeout: 15_000 });
}

const visible = (locator) => locator.filter({ visible: true }).first();

async function send(page, text) {
  const box = visible(page.getByPlaceholder("Type a message"));
  await box.fill(text);
  await box.press("Enter");
}

/**
 * Test browsers can't reach a real push service, so the app is handed a subscription that
 * points at the recorder (with keys the test holds). Everything else is the real app.
 */
function fakePushService({ endpoint, p256dh, auth }) {
  let subscribed = false;
  const subscription = {
    endpoint,
    options: { applicationServerKey: null },
    toJSON: () => ({ endpoint, keys: { p256dh, auth } }),
    unsubscribe: async () => ((subscribed = false), true),
  };
  PushManager.prototype.getSubscription = async () =>
    subscribed ? subscription : null;
  PushManager.prototype.subscribe = async (options) => {
    subscription.options = {
      applicationServerKey: options.applicationServerKey,
    };
    subscribed = true;
    return subscription;
  };
}

/** Hand the service worker a push message, as Chrome does when one arrives (DevTools protocol). */
async function deliverPush(page, payload) {
  const cdp = await page.context().newCDPSession(page);
  const registrations = [];
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) =>
    registrations.push(...e.registrations),
  );
  await cdp.send("ServiceWorker.enable");
  await expect.poll(() => registrations.length).toBeGreaterThan(0);
  const origin = new URL(page.url()).origin;
  const { registrationId } = registrations.find(
    (r) => !r.isDeleted && r.scopeURL.startsWith(origin),
  );
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin,
    registrationId,
    data: JSON.stringify(payload),
  });
  await cdp.detach();
}

const shownNotifications = (page) =>
  page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return (await reg.getNotifications()).map((n) => ({
      title: n.title,
      body: n.body,
      tag: n.tag,
    }));
  });

// ---------------------------------------------------------------- tests

test("a new message reaches a closed browser as a notification, and opens its chat", async ({
  browser,
}) => {
  const browserKeys = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  const endpoint = `${RECORDER}/web/${run}`;
  const esiContext = await browser.newContext();
  await esiContext.grantPermissions(["notifications"]);
  await esiContext.addInitScript(fakePushService, {
    endpoint,
    p256dh: b64u(
      new Uint8Array(
        await crypto.subtle.exportKey("raw", browserKeys.publicKey),
      ),
    ),
    auth: b64u(authSecret),
  });
  const esi = await esiContext.newPage();
  const yaw = await (await browser.newContext()).newPage();
  await signIn(esi, "020 000 0014", "Esi");
  await signIn(yaw, "020 000 0015", "Yaw");

  // Esi turns notifications on: her browser is registered with the server
  await esi
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  const notifications = esi.getByRole("button", { name: /^Notifications/ });
  await notifications.click();
  await expect(notifications).toContainText(
    "On • new messages, even when BBchat is closed",
    { timeout: 15_000 },
  );
  expect(await subscriptionCount(endpoint)).toBe(1);

  // Yaw writes to Esi: the server sends Esi's browser an encrypted notification
  await yaw.getByRole("button", { name: "New chat" }).click();
  await yaw.getByLabel(/THEIR PHONE NUMBER/).fill("020 000 0014");
  await yaw.getByRole("button", { name: "Start chat" }).click();
  const text = `Fresh tilapia at 6 (${run})`;
  await send(yaw, text);
  const push = await nextRequest((r) => r.path === `/web/${run}`);
  expect(push.headers["content-encoding"]).toBe("aes128gcm");
  expect(Number(push.headers.ttl)).toBeGreaterThan(0);
  await checkVapid(push.headers.authorization);
  const payload = await decrypt(push.body, browserKeys, authSecret);
  expect(payload).toEqual({ title: "Yaw", body: text, chat: payload.chat });
  expect(payload.chat).toMatch(/^[0-9a-f-]{36}$/);

  // BBchat not on screen (another page of the site is): the service worker shows it
  await esi.goto("/privacy");
  await deliverPush(esi, payload);
  await expect
    .poll(() => shownNotifications(esi))
    .toEqual([{ title: "Yaw", body: text, tag: `chat-${payload.chat}` }]);
  await esi.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    for (const n of await reg.getNotifications()) n.close();
  });

  // BBchat on screen: no notification, the message is in the app already
  await esi.goto("/");
  await expect(esi.getByText("Connected", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await deliverPush(esi, payload);
  await esi.waitForTimeout(1000);
  expect(await shownNotifications(esi)).toEqual([]);

  // Tapping the notification opens BBchat on that chat
  await esi.goto(`/?chat=${payload.chat}`);
  await expect(visible(esi.locator("section").getByText(text))).toBeVisible({
    timeout: 15_000,
  });
  await expect(esi).toHaveURL(/\/$/);

  // Notifications off: the browser is removed from the server
  await esi.getByRole("button", { name: "Back to chats" }).click();
  await esi
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  await notifications.click();
  await expect(notifications).toContainText("Off");
  await expect.poll(() => subscriptionCount(endpoint)).toBe(0);
});

// ---------------------------------------------------------------- phones (Expo), server side

async function signInByApi(phone, name) {
  const headers = { apikey: ANON_KEY, "Content-Type": "application/json" };
  let res = await fetch(`${SUPABASE_URL}/auth/v1/otp`, {
    method: "POST",
    headers,
    body: JSON.stringify({ phone }),
  });
  expect(res.status).toBe(200);
  res = await fetch(`${SUPABASE_URL}/auth/v1/verify`, {
    method: "POST",
    headers,
    body: JSON.stringify({ phone, token: "123456", type: "sms" }),
  });
  expect(res.status).toBe(200);
  const { access_token: token, user } = await res.json();
  const as = async (method, path, body) => {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
      method,
      headers: {
        ...headers,
        Authorization: `Bearer ${token}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify(body),
    });
    expect(r.ok, `${path}: ${r.status} ${await r.clone().text()}`).toBe(true);
    const out = await r.text();
    return out ? JSON.parse(out) : null;
  };
  await as("PATCH", `profiles?id=eq.${user.id}`, { name });
  return { id: user.id, as };
}

test("phones get their notifications through Expo, unless the chat is muted", async () => {
  const kwame = await signInByApi("+233200000016", "Kwame");
  const adwoa = await signInByApi("+233200000017", "Adwoa");
  const token = `ExponentPushToken[bbchat-${run}]`;
  await adwoa.as("POST", "rpc/register_push", {
    p_kind: "expo",
    p_endpoint: token,
  });
  const chat = await kwame.as("POST", "rpc/start_direct_chat", {
    p_phone: "+233200000017",
  });
  const sendText = (text) =>
    kwame.as("POST", "messages", {
      chat_id: chat,
      kind: "text",
      body: { text },
      client_id: crypto.randomUUID(),
    });
  const toAdwoa = (text) => (r) =>
    r.path === "/expo" && r.body.toString().includes(text);

  await sendText(`Meeting at 4 (${run})`);
  const request = await nextRequest(toAdwoa(`Meeting at 4 (${run})`));
  expect(JSON.parse(request.body.toString())).toEqual([
    {
      to: token,
      title: "Kwame",
      body: `Meeting at 4 (${run})`,
      data: { chat },
      sound: "default",
      priority: "high",
      channelId: "messages",
    },
  ]);

  // Muted: nothing is sent for that chat
  await adwoa.as("POST", "rpc/set_chat_muted", { p_chat: chat, p_muted: true });
  await sendText(`Muted news (${run})`);
  await adwoa.as("POST", "rpc/set_chat_muted", {
    p_chat: chat,
    p_muted: false,
  });
  await sendText(`Back on (${run})`);
  await nextRequest(toAdwoa(`Back on (${run})`));
  expect(received.some(toAdwoa(`Muted news (${run})`))).toBe(false);

  // Expo says the phone no longer has BBchat: the server forgets it
  expoAnswer = "DeviceNotRegistered";
  await sendText(`Anyone there? (${run})`);
  await nextRequest(toAdwoa(`Anyone there? (${run})`));
  await expect.poll(() => subscriptionCount(token)).toBe(0);
  expoAnswer = "ok";
});
