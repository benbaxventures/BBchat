// Supabase Edge Function "push": sends the notifications for one new message.
// The database calls it after each message (private.queue_push, via pg_net) with
// {"message_id": "…"} and the PUSH_SECRET; push_targets() says who to notify and what to show.
//
// Settings (Supabase → Edge Functions → Secrets; SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are
// provided by Supabase):
//   PUSH_SECRET        a long random string, also stored in private.settings (push_secret)
//   VAPID_PUBLIC_KEY   } the web app's push keys (supabase/README.md shows how to make them);
//   VAPID_PRIVATE_KEY  } the public one is also the web app's VITE_VAPID_PUBLIC_KEY
//   VAPID_SUBJECT      mailto: address of BENBAX, shown to the push services
//   EXPO_ACCESS_TOKEN  optional: only if "enhanced push security" is on in the Expo account
//
// Deploy: supabase functions deploy push --no-verify-jwt   (it checks PUSH_SECRET itself)
import { endpointAllowed, sendWebPush, type Vapid } from "./webpush.ts";

type Target = {
  subscription_id: string;
  kind: "web" | "expo";
  endpoint: string;
  p256dh: string | null;
  auth: string | null;
  chat_id: string;
  title: string;
  body: string;
};

const env = (name: string) => Deno.env.get(name) ?? "";
const SUPABASE_URL = env("SUPABASE_URL").replace(/\/+$/, "");
const SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const PUSH_SECRET = env("PUSH_SECRET");
const VAPID: Vapid = { publicKey: env("VAPID_PUBLIC_KEY"), privateKey: env("VAPID_PRIVATE_KEY"), subject: env("VAPID_SUBJECT") };
const EXPO_PUSH_URL = env("EXPO_PUSH_URL") || "https://exp.host/--/api/v2/push/send";
const EXPO_ACCESS_TOKEN = env("EXPO_ACCESS_TOKEN");
const EXTRA_HOSTS = env("PUSH_EXTRA_HOSTS").split(",").map((h) => h.trim()).filter(Boolean); // local tests only

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

function sameSecret(given: string, expected: string): boolean {
  if (!expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`${name} failed: ${res.status} ${body}`);
  return (body ? JSON.parse(body) : null) as T;
}

async function sendWeb(targets: Target[], gone: string[]) {
  if (!VAPID.publicKey || !VAPID.privateKey || !VAPID.subject) return 0;
  let sent = 0;
  await Promise.all(
    targets.map(async (t) => {
      if (!t.p256dh || !t.auth || !endpointAllowed(t.endpoint, EXTRA_HOSTS)) {
        gone.push(t.subscription_id);
        return;
      }
      try {
        const payload = { title: t.title, body: t.body, chat: t.chat_id };
        const r = await sendWebPush({ endpoint: t.endpoint, p256dh: t.p256dh, auth: t.auth }, payload, VAPID);
        if (r.ok) sent++;
        else if (r.gone) gone.push(t.subscription_id);
        else console.warn(`web push: ${r.status} from ${new URL(t.endpoint).host}`);
      } catch (e) {
        console.error("web push failed:", e);
      }
    }),
  );
  return sent;
}

async function sendExpo(targets: Target[], gone: string[]) {
  let sent = 0;
  for (let i = 0; i < targets.length; i += 100) {
    const batch = targets.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${EXPO_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify(
        batch.map((t) => ({
          to: t.endpoint,
          title: t.title,
          body: t.body,
          data: { chat: t.chat_id },
          sound: "default",
          priority: "high",
          channelId: "messages",
        })),
      ),
    });
    if (!res.ok) {
      console.warn(`expo push: ${res.status} ${await res.text()}`);
      continue;
    }
    const tickets = ((await res.json()) as { data?: { status: string; details?: { error?: string } }[] }).data ?? [];
    tickets.forEach((ticket, n) => {
      if (ticket.status === "ok") sent++;
      else if (ticket.details?.error === "DeviceNotRegistered") gone.push(batch[n].subscription_id);
    });
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!sameSecret(req.headers.get("authorization") ?? "", `Bearer ${PUSH_SECRET}`)) return json({ error: "unauthorized" }, 401);
  const { message_id } = await req.json().catch(() => ({}));
  if (typeof message_id !== "string" || !/^[0-9a-f-]{36}$/.test(message_id)) return json({ error: "message_id" }, 400);

  const targets = await rpc<Target[]>("push_targets", { p_message: message_id });
  const gone: string[] = [];
  const [web, expo] = await Promise.all([
    sendWeb(targets.filter((t) => t.kind === "web"), gone),
    sendExpo(targets.filter((t) => t.kind === "expo"), gone),
  ]);
  if (gone.length) await rpc("drop_push_subscriptions", { p_ids: gone });
  return json({ web, expo, removed: gone.length });
});
