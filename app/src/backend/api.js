// BBchat backend (Supabase): plain functions, no React.
//
// The app runs in LIVE mode only when it is built with both settings below (Vercel →
// Settings → Environment Variables, or app/.env.local for development):
//   VITE_SUPABASE_URL       e.g. https://abcd1234.supabase.co
//   VITE_SUPABASE_ANON_KEY  the project's public "anon" key (safe in the app; row-level
//                           security in supabase/migrations decides what each person can read)
// Without them the app stays the on-device demo, and the Supabase library is never downloaded.

const URL = import.meta.env?.VITE_SUPABASE_URL ?? "";
const KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY ?? "";
export const LIVE = Boolean(URL && KEY);

let clientPromise = null;

/** The Supabase client, loaded on first use (a separate download, only in live mode). */
export function getClient() {
  if (!LIVE)
    return Promise.reject(new Error("The BBchat backend is not configured."));
  clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(URL, KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: "bbchat:auth",
      },
    }),
  );
  return clientPromise;
}

// ---------------------------------------------------------------- shapes

const SERVER_KINDS = [
  "text",
  "poll",
  "location",
  "sticker",
  "gif",
  "game",
  "translate",
  "image",
  "voice",
];

/** App message kind → database kind. Payments are always demo receipts (BB-06). */
export const toServerKind = (kind) =>
  kind === "payment"
    ? "payment_demo"
    : SERVER_KINDS.includes(kind)
      ? kind
      : "text";

export const toUiKind = (kind) => (kind === "payment_demo" ? "payment" : kind);

export function initials(name) {
  const words = String(name || "")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "BB";
  if (/^\d+$/.test(words.join(""))) return words.join("").slice(-2);
  return (
    words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)
  ).toUpperCase();
}

/** Body stored in messages.body for what the app sends. */
export function toServerBody(kind, text, extra = {}) {
  const body = { text: text || extra.poll?.q || "" };
  if (kind === "poll" && extra.poll) {
    body.question = extra.poll.q;
    body.options = extra.poll.opts.map((o) => o.label);
  }
  if (kind === "payment") {
    body.amount = String(extra.amount ?? "");
    body.method = String(extra.method ?? "");
  }
  if ((kind === "image" || kind === "voice") && extra.mediaPath) {
    body.path = extra.mediaPath;
    if (extra.durationMs) body.duration_ms = Math.round(extra.durationMs);
  }
  if (extra.replyTo) body.reply_to = String(extra.replyTo).slice(0, 300);
  return body;
}

export function pollFrom(body, votes, me) {
  return {
    q: body.question,
    opts: (body.options || []).map((label, i) => ({
      label,
      votes: votes.filter((v) => v.option_index === i).length,
    })),
    mine: votes.find((v) => v.user_id === me)?.option_index,
  };
}

/** Database message row → the shape the app already draws (see ChatPane in App.jsx). */
export function toUiMessage(row, me, members = {}, votes = []) {
  const b = row.body || {};
  const sender = members[row.sender_id];
  const m = {
    id: row.id,
    clientId: row.client_id,
    from: row.sender_id === me ? "me" : "them",
    senderId: row.sender_id,
    senderName: sender?.name || sender?.phone || "Member",
    text: b.text,
    kind: toUiKind(row.kind),
    at: Date.parse(row.created_at),
  };
  if (row.kind === "poll") m.poll = pollFrom(b, votes, me);
  if (row.kind === "payment_demo") {
    m.amount = b.amount;
    m.method = b.method;
  }
  if ((row.kind === "image" || row.kind === "voice") && b.path) {
    m.mediaPath = b.path;
    if (typeof b.duration_ms === "number") m.durationMs = b.duration_ms;
  }
  if (row.kind === "location" && b.url) m.url = b.url;
  if (b.reply_to) m.replyTo = b.reply_to;
  return m;
}

/** list_my_chats() row → the chat shape the app already draws. Keeps loaded messages. */
export function toUiChat(row, prev) {
  return {
    id: row.id,
    name: row.title,
    initials: initials(row.title),
    color: row.is_group ? "#0a1931" : row.color,
    last:
      row.last_message_preview ??
      (row.is_group ? "Group created" : "Say hello 👋"),
    at: Date.parse(row.last_message_at ?? row.created_at),
    unread: row.unread,
    online: false,
    fav: prev?.fav ?? false,
    group: row.is_group,
    otherPhone: row.other_phone,
    otherId: row.other_user_id ?? null,
    messages: prev?.messages ?? [],
    loaded: prev?.loaded ?? false,
  };
}

/** Error from Supabase → a sentence for the person. */
export function friendlyError(error) {
  const m = error?.message || String(error || "");
  if (/not_on_bbchat/.test(m))
    return "That number isn’t on BBchat yet. Ask them to join first.";
  if (/after \d+ seconds|rate limit|too many/i.test(m))
    return "Too many tries. Please wait a moment and try again.";
  if (
    /expired or is invalid|invalid.*(otp|token)|otp.*(invalid|expired)/i.test(m)
  )
    return "That code didn’t match or has expired.";
  if (
    /failed to fetch|networkerror|network request failed|load failed/i.test(m)
  )
    return "No connection. Check your internet and try again.";
  if (/can.t message this person/i.test(m))
    return "You can’t message this person.";
  return m || "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------- calls

async function call(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

/** Text a sign-in code to this number (E.164, e.g. +233241234567). */
export async function sendCode(phone) {
  const sb = await getClient();
  await call(sb.auth.signInWithOtp({ phone }));
}

/** Check the code. Returns the new session. */
export async function verifyCode(phone, code) {
  const sb = await getClient();
  const data = await call(
    sb.auth.verifyOtp({ phone, token: code, type: "sms" }),
  );
  if (data.session) sb.realtime.setAuth(data.session.access_token);
  return data.session;
}

export async function getSession() {
  const sb = await getClient();
  return (await call(sb.auth.getSession())).session;
}

export async function signOut() {
  const sb = await getClient();
  await sb.removeAllChannels();
  await sb.auth.signOut({ scope: "local" });
}

export async function getProfile(userId) {
  const sb = await getClient();
  return call(
    sb
      .from("profiles")
      .select("id,phone,name,about,color")
      .eq("id", userId)
      .single(),
  );
}

export async function saveProfile(userId, { name, about, color }) {
  const sb = await getClient();
  return call(
    sb
      .from("profiles")
      .update({ name: name.trim(), about: about.trim(), color })
      .eq("id", userId)
      .select("id,phone,name,about,color")
      .single(),
  );
}

export async function listChats() {
  const sb = await getClient();
  return call(sb.rpc("list_my_chats"));
}

/** The latest 100 messages of a chat, its members, and the votes on its polls. */
export async function loadChat(chatId) {
  const sb = await getClient();
  const [rows, members] = await Promise.all([
    call(
      sb
        .from("messages")
        .select("id,chat_id,sender_id,kind,body,client_id,created_at")
        .eq("chat_id", chatId)
        .order("created_at", { ascending: false })
        .limit(100),
    ),
    call(
      sb
        .from("chat_members")
        .select("user_id,role,profiles(name,color,phone)")
        .eq("chat_id", chatId),
    ),
  ]);
  rows.reverse();
  const pollIds = rows.filter((r) => r.kind === "poll").map((r) => r.id);
  const votes = pollIds.length ? await loadVotes(pollIds) : [];
  const byId = {};
  for (const m of members)
    byId[m.user_id] = { role: m.role, ...(m.profiles || {}) };
  return { rows, members: byId, votes };
}

export async function loadVotes(messageIds) {
  const sb = await getClient();
  return call(
    sb
      .from("poll_votes")
      .select("message_id,user_id,option_index")
      .in("message_id", messageIds),
  );
}

/** Store a message. `clientId` makes a retry safe: the same message is never stored twice. */
export async function insertMessage(chatId, kind, text, extra, clientId) {
  const sb = await getClient();
  const { data, error } = await sb
    .from("messages")
    .insert({
      chat_id: chatId,
      kind: toServerKind(kind),
      body: toServerBody(kind, text, extra),
      client_id: clientId,
    })
    .select("id,chat_id,sender_id,kind,body,client_id,created_at")
    .single();
  if (error?.code === "23505") {
    // Already stored by an earlier try whose answer was lost: fetch it.
    return call(
      sb
        .from("messages")
        .select("id,chat_id,sender_id,kind,body,client_id,created_at")
        .eq("chat_id", chatId)
        .eq("client_id", clientId)
        .single(),
    );
  }
  if (error) throw error;
  return data;
}

export async function votePoll(messageId, option) {
  const sb = await getClient();
  await call(sb.rpc("vote_poll", { p_message: messageId, p_option: option }));
}

export async function markRead(chatId) {
  const sb = await getClient();
  await call(sb.rpc("mark_chat_read", { p_chat: chatId }));
}

export async function startDirectChat(phone) {
  const sb = await getClient();
  return call(sb.rpc("start_direct_chat", { p_phone: phone }));
}

export async function createGroup(title, phones) {
  const sb = await getClient();
  return call(sb.rpc("create_group", { p_title: title, p_phones: phones }));
}

/** Live updates for everything the signed-in person can see (row-level security applies). */
export async function subscribe(
  userId,
  { onMessage, onVote, onMembership, onStatus },
) {
  const sb = await getClient();
  const channel = sb
    .channel(`bbchat-${userId}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages" },
      (p) => onMessage(p.new),
    )
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "poll_votes" },
      (p) => onVote(p.new?.message_id ?? p.old?.message_id),
    )
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "chat_members" },
      (p) => onMembership(p.new),
    )
    .subscribe((status) => onStatus(status));
  return () => sb.removeChannel(channel);
}

// ---------------------------------------------------------------- photos and voice notes

/** Private storage bucket for chat media; only chat members can add or read (supabase/migrations). */
// ---------------------------------------------------------------- safety

/** The ids of the people you blocked. */
export async function listBlocked() {
  const sb = await getClient();
  const rows = await call(sb.from("blocks").select("blocked_id"));
  return rows.map((r) => r.blocked_id);
}

export async function block(userId) {
  const sb = await getClient();
  const { error } = await sb.from("blocks").insert({ blocked_id: userId });
  if (error && error.code !== "23505") throw error; // already blocked: fine
}

export async function unblock(userId) {
  const sb = await getClient();
  await call(sb.from("blocks").delete().eq("blocked_id", userId));
}

/** Reports go to BENBAX only; the reported person isn't told. */
export async function reportUser(userId, reason, messageId = null) {
  const sb = await getClient();
  await call(
    sb.from("reports").insert({
      reported_user_id: userId,
      reason: reason.slice(0, 500),
      message_id: messageId,
    }),
  );
}

export const MEDIA_BUCKET = "chat-media";
/** The bucket's limit (10 MB). */
export const MEDIA_MAX_BYTES = 10 * 1024 * 1024;

const EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "audio/mp4": "m4a",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
};

/** "audio/webm;codecs=opus" → "audio/webm" */
export const baseType = (type) =>
  String(type || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

export const mediaTypeAllowed = (type) => baseType(type) in EXTENSIONS;

/** Storage path of a message's file: "<chat id>/<message client id>.<ext>". */
export function mediaPathFor(chatId, clientId, type) {
  return `${chatId}/${clientId}.${EXTENSIONS[baseType(type)] ?? "bin"}`;
}

/** Upload a photo or voice note (a File or Blob). Safe to retry: same message, same path. */
export async function uploadMedia(chatId, clientId, blob) {
  const sb = await getClient();
  const path = mediaPathFor(chatId, clientId, blob.type);
  const { error } = await sb.storage
    .from(MEDIA_BUCKET)
    .upload(path, blob, { contentType: baseType(blob.type), upsert: false });
  // Already there from an earlier try whose answer was lost.
  if (error && !/already exists|duplicate/i.test(error.message)) throw error;
  return path;
}

const signed = new Map();

/** A link to a stored file, valid for an hour (cached so a chat doesn't ask again). */
export async function mediaUrl(path) {
  const hit = signed.get(path);
  if (hit && hit.until > Date.now() + 5 * 60_000) return hit.url;
  const sb = await getClient();
  const data = await call(
    sb.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600),
  );
  signed.set(path, { url: data.signedUrl, until: Date.now() + 3600_000 });
  return data.signedUrl;
}

// ---------------------------------------------------------------- delete my account

/**
 * Delete the signed-in person's account for good: first their photos and voice notes (Storage),
 * then the account, which takes their profile, messages, memberships and devices with it
 * (supabase/migrations/20261207090000_bbchat_delete_account.sql).
 */
export async function deleteMyAccount() {
  const sb = await getClient();
  const paths = await call(sb.rpc("my_media_paths"));
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await sb.storage
      .from(MEDIA_BUCKET)
      .remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  await call(sb.rpc("delete_my_account"));
  await signOut();
}
