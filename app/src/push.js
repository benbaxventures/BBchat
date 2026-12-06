// Notifications when BBchat is closed (Web Push).
// In live mode, and when the site is built with VITE_VAPID_PUBLIC_KEY (the public key of the
// server's push function, see supabase/README.md), turning Notifications on also registers this
// browser with the BBchat server. New messages then arrive even when every BBchat tab is closed;
// the service worker (public/sw.js) shows them. Turning Notifications off, or signing out,
// removes the browser again.
import { getClient, LIVE } from "./backend/api.js";

const VAPID_KEY = import.meta.env?.VITE_VAPID_PUBLIC_KEY ?? "";

/** True when this build and this browser can get notifications while BBchat is closed. */
export function pushAvailable() {
  return (
    LIVE &&
    Boolean(VAPID_KEY) &&
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

/** base64url → bytes */
function keyBytes(value) {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function sameKey(current, wanted) {
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return (
    bytes.length === wanted.length && bytes.every((b, i) => b === wanted[i])
  );
}

/** The service worker, once it is running (none in development builds: gives up after 10 s). */
async function worker() {
  const timeout = new Promise((resolve) => setTimeout(resolve, 10_000, null));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

/**
 * Register this browser for push. Needs notification permission. Resolves to true when the
 * server will send this browser notifications.
 */
export async function enablePush() {
  if (!pushAvailable() || Notification.permission !== "granted") return false;
  const reg = await worker();
  if (!reg) return false;
  const key = keyBytes(VAPID_KEY);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options?.applicationServerKey, key)) {
    // made with another key (the server's keys were changed): start again
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  });
  const { endpoint, keys } = sub.toJSON();
  const sb = await getClient();
  const { error } = await sb.rpc("register_push", {
    p_kind: "web",
    p_endpoint: endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
  });
  if (error) throw error;
  return true;
}

/** Stop push for this browser (Notifications turned off, or signing out). */
export async function disablePush() {
  if (!pushAvailable()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  try {
    const sb = await getClient();
    await sb.rpc("unregister_push", { p_endpoint: sub.endpoint });
  } catch {
    // signed out already: the server drops the browser once it stops accepting pushes
  }
  await sub.unsubscribe().catch(() => {});
}
