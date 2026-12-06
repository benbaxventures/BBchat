// BBchat backend (Supabase) for the mobile app: plain functions, no React. The same backend,
// tables and rules as the web app (app/src/backend/api.js, supabase/migrations).
//
// The app runs in LIVE mode only when it is built with both settings below (EAS → Environment
// variables, or mobile/.env.local for development):
//   EXPO_PUBLIC_SUPABASE_URL       e.g. https://abcd1234.supabase.co
//   EXPO_PUBLIC_SUPABASE_ANON_KEY  the project's public key (safe in the app: row-level security
//                                  in supabase/migrations decides what each person can see)
// Without them the app stays the on-device demo.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import type { Chat, Message } from "../model.ts";
import { initialsOf } from "../model.ts";

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const LIVE = Boolean(URL && KEY);

let clientPromise: Promise<SupabaseClient> | null = null;

/** The Supabase client, created on first use. */
export function getClient(): Promise<SupabaseClient> {
  if (!LIVE) return Promise.reject(new Error("The BBchat backend is not configured."));
  clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) => {
    const client = createClient(URL, KEY, {
      auth: {
        storage: AsyncStorage,
        storageKey: "bbchat:auth",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    });
    // Phones pause apps in the background: refresh the sign-in only while BBchat is open
    // (Supabase's advice for React Native). Browsers handle this themselves.
    if (Platform.OS !== "web") {
      AppState.addEventListener("change", (state) => {
        if (state === "active") void client.auth.startAutoRefresh();
        else void client.auth.stopAutoRefresh();
      });
    }
    return client;
  });
  return clientPromise;
}

// ---------------------------------------------------------------- shapes

export type MessageRow = {
  id: string;
  chat_id: string;
  sender_id: string;
  kind: string;
  body: Record<string, unknown> | null;
  client_id: string | null;
  created_at: string;
};

export type ChatRow = {
  id: string;
  is_group: boolean;
  title: string;
  other_user_id: string | null;
  other_phone: string | null;
  color: string;
  last_message_at: string | null;
  last_message_preview: string | null;
  unread: number;
  created_at: string;
  muted?: boolean;
};

export type Member = { role?: string; name?: string; phone?: string; color?: string };
export type Members = Record<string, Member>;
export type Vote = { message_id: string; user_id: string; option_index: number };

export const MESSAGE_COLUMNS = "id,chat_id,sender_id,kind,body,client_id,created_at";

const str = (v: unknown) => (typeof v === "string" ? v : undefined);

/** What this app sends → messages.body. */
export function toServerBody(message: Pick<Message, "text" | "replyTo" | "locationUri" | "mediaPath" | "durationMs">) {
  const body: Record<string, unknown> = { text: message.text };
  if (message.replyTo) body.reply_to = message.replyTo.slice(0, 300);
  if (message.locationUri) body.url = message.locationUri;
  if (message.mediaPath) body.path = message.mediaPath;
  if (message.durationMs) body.duration_ms = Math.round(message.durationMs);
  return body;
}

/** Text for kinds this app shows as text (polls and the web app's extras). */
function describe(row: MessageRow, votes: Vote[]): string {
  const b = row.body ?? {};
  if (row.kind === "poll") {
    const options = Array.isArray(b.options) ? (b.options as unknown[]).map(String) : [];
    const lines = options.map((o, i) => `• ${o} (${votes.filter((v) => v.message_id === row.id && v.option_index === i).length})`);
    return [`📊 ${str(b.question) ?? str(b.text) ?? "Poll"}`, ...lines, "Vote in the BBchat web app."].join("\n");
  }
  if (row.kind === "payment_demo") return `${str(b.text) ?? "Payment"} (demo, no money moved)`;
  return str(b.text) ?? "";
}

/** Database message row → the message shape the app draws. */
export function toUiMessage(row: MessageRow, me: string | null, members: Members = {}, votes: Vote[] = []): Message {
  const b = row.body ?? {};
  const sender = members[row.sender_id];
  const message: Message = {
    id: row.id,
    clientId: row.client_id ?? undefined,
    kind: row.kind,
    text: describe(row, votes),
    at: Date.parse(row.created_at),
    fromMe: row.sender_id === me,
    senderName: sender?.name || sender?.phone || "Member",
  };
  const reply = str(b.reply_to);
  if (reply) message.replyTo = reply;
  if (row.kind === "location" && str(b.url)) message.locationUri = str(b.url);
  if ((row.kind === "image" || row.kind === "voice") && str(b.path)) message.mediaPath = str(b.path);
  if (typeof b.duration_ms === "number") message.durationMs = b.duration_ms;
  return message;
}

/** list_my_chats() row → the chat shape the app draws. Keeps what was already loaded. */
export function toUiChat(row: ChatRow, prev?: Chat): Chat {
  return {
    id: row.id,
    name: row.title,
    initials: initialsOf(row.title),
    color: row.is_group ? "#C9EACB" : row.color,
    preview: row.last_message_preview ?? (row.is_group ? "Group created" : "Say hello 👋"),
    at: Date.parse(row.last_message_at ?? row.created_at),
    unread: row.unread,
    isGroup: row.is_group,
    phone: row.other_phone ?? undefined,
    otherId: row.other_user_id ?? undefined,
    muted: row.muted ?? false,
    members: prev?.members,
    messages: prev?.messages ?? [],
    loaded: prev?.loaded ?? false,
  };
}

/** Error from Supabase → a sentence for the person. */
export function friendlyError(error: unknown): string {
  const m = (error as { message?: string })?.message || String(error || "");
  if (/not_on_bbchat/.test(m)) return "That number isn’t on BBchat yet. Ask them to join first.";
  if (/after \d+ seconds|rate limit|too many/i.test(m)) return "Too many tries. Please wait a moment and try again.";
  if (/expired or is invalid|invalid.*(otp|token)|otp.*(invalid|expired)/i.test(m)) return "That code didn’t match or has expired.";
  if (/failed to fetch|networkerror|network request failed|load failed/i.test(m))
    return "No connection. Check your internet and try again.";
  if (/can.t message this person/i.test(m)) return "You can’t message this person.";
  return m || "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------- calls

/** Unwrap a Supabase answer: its data, or throw its error. */
async function call<T>(promise: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await promise;
  if (error) throw error;
  return data as T;
}

/** Text a sign-in code to this number (E.164, e.g. +233241234567). */
export async function sendCode(phone: string) {
  const sb = await getClient();
  await call<unknown>(sb.auth.signInWithOtp({ phone }));
}

/** Check the code. Returns the new session. */
export async function verifyCode(phone: string, code: string) {
  const sb = await getClient();
  const data = await call<{ session: Session | null }>(sb.auth.verifyOtp({ phone, token: code, type: "sms" }));
  if (data.session) sb.realtime.setAuth(data.session.access_token);
  return data.session;
}

export async function getSession() {
  const sb = await getClient();
  return (await call<{ session: Session | null }>(sb.auth.getSession())).session;
}

export async function signOut() {
  const sb = await getClient();
  await sb.removeAllChannels();
  await sb.auth.signOut({ scope: "local" });
}

export type Profile = { id: string; phone: string; name: string; about: string; color: string };

export async function getProfile(userId: string): Promise<Profile> {
  const sb = await getClient();
  return call<Profile>(sb.from("profiles").select("id,phone,name,about,color").eq("id", userId).single());
}

export async function saveProfile(userId: string, { name }: { name: string }): Promise<Profile> {
  const sb = await getClient();
  return call<Profile>(sb.from("profiles").update({ name: name.trim() }).eq("id", userId).select("id,phone,name,about,color").single());
}

export async function listChats(): Promise<ChatRow[]> {
  const sb = await getClient();
  return call<ChatRow[]>(sb.rpc("list_my_chats"));
}

/** The latest 100 messages of a chat, its members, and the votes on its polls. */
export async function loadChat(chatId: string) {
  const sb = await getClient();
  const [rows, members] = await Promise.all([
    call<MessageRow[]>(
      sb.from("messages").select(MESSAGE_COLUMNS).eq("chat_id", chatId).order("created_at", { ascending: false }).limit(100),
    ),
    call<MemberRow[]>(
      sb.from("chat_members").select("user_id,role,profiles(name,color,phone)").eq("chat_id", chatId),
    ),
  ]);
  rows.reverse();
  const pollIds = rows.filter((r) => r.kind === "poll").map((r) => r.id);
  const votes = pollIds.length ? await loadVotes(pollIds) : [];
  return { rows, members: membersById(members), votes };
}

type MemberRow = { user_id: string; role: string; profiles: Member | null };
const membersById = (members: MemberRow[]): Members => {
  const byId: Members = {};
  for (const m of members) byId[m.user_id] = { role: m.role, ...(m.profiles ?? {}) };
  return byId;
};

/** A chat's members, by account id. */
export async function listMembers(chatId: string): Promise<Members> {
  const sb = await getClient();
  return membersById(await call<MemberRow[]>(sb.from("chat_members").select("user_id,role,profiles(name,color,phone)").eq("chat_id", chatId)));
}

// ---------------------------------------------------------------- safety

/** The ids of the people you blocked. */
export async function listBlocked(): Promise<string[]> {
  const sb = await getClient();
  return (await call<{ blocked_id: string }[]>(sb.from("blocks").select("blocked_id"))).map((r) => r.blocked_id);
}

export async function block(userId: string) {
  const sb = await getClient();
  const { error } = await sb.from("blocks").insert({ blocked_id: userId });
  if (error && error.code !== "23505") throw error; // already blocked: fine
}

export async function unblock(userId: string) {
  const sb = await getClient();
  await call(sb.from("blocks").delete().eq("blocked_id", userId));
}

/** Reports go to BENBAX only; the reported person isn't told. */
export async function reportUser(userId: string, reason: string, messageId: string | null = null) {
  const sb = await getClient();
  await call(sb.from("reports").insert({ reported_user_id: userId, reason: reason.slice(0, 500), message_id: messageId }));
}

// ---------------------------------------------------------------- notifications

/** A muted chat sends no notifications to any of your devices. */
export async function setChatMuted(chatId: string, muted: boolean) {
  const sb = await getClient();
  await call(sb.rpc("set_chat_muted", { p_chat: chatId, p_muted: muted }));
}

/** Send this phone new messages while BBchat is closed (Expo push token). */
export async function registerPush(token: string) {
  const sb = await getClient();
  await call(sb.rpc("register_push", { p_kind: "expo", p_endpoint: token }));
}

export async function unregisterPush(token: string) {
  const sb = await getClient();
  await call(sb.rpc("unregister_push", { p_endpoint: token }));
}

export async function loadVotes(messageIds: string[]): Promise<Vote[]> {
  const sb = await getClient();
  return call<Vote[]>(sb.from("poll_votes").select("message_id,user_id,option_index").in("message_id", messageIds));
}

/** Store a message. `clientId` makes a retry safe: the same message is never stored twice. */
export async function insertMessage(chatId: string, kind: string, body: Record<string, unknown>, clientId: string): Promise<MessageRow> {
  const sb = await getClient();
  const { data, error } = await sb
    .from("messages")
    .insert({ chat_id: chatId, kind, body, client_id: clientId })
    .select(MESSAGE_COLUMNS)
    .single();
  if ((error as { code?: string } | null)?.code === "23505") {
    // Already stored by an earlier try whose answer was lost: fetch it.
    return call<MessageRow>(sb.from("messages").select(MESSAGE_COLUMNS).eq("chat_id", chatId).eq("client_id", clientId).single());
  }
  if (error) throw error;
  return data as MessageRow;
}

export async function markRead(chatId: string) {
  const sb = await getClient();
  await call<unknown>(sb.rpc("mark_chat_read", { p_chat: chatId }));
}

export async function startDirectChat(phone: string): Promise<string> {
  const sb = await getClient();
  return call<string>(sb.rpc("start_direct_chat", { p_phone: phone }));
}

export async function createGroup(title: string, phones: string[]): Promise<{ chat_id: string; missing: string[] }> {
  const sb = await getClient();
  return call<{ chat_id: string; missing: string[] }>(sb.rpc("create_group", { p_title: title, p_phones: phones }));
}

/** Live updates for everything the signed-in person can see (row-level security applies). */
export async function subscribe(
  userId: string,
  handlers: {
    onMessage: (row: MessageRow) => void;
    onVote: (messageId: string) => void;
    onMembership: (row: { chat_id: string; user_id: string }) => void;
    onStatus: (status: string) => void;
  },
) {
  const sb = await getClient();
  const channel = sb
    .channel(`bbchat-${userId}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) =>
      handlers.onMessage(p.new as MessageRow),
    )
    .on("postgres_changes", { event: "*", schema: "public", table: "poll_votes" }, (p) => {
      const row = (p.new ?? p.old) as Partial<Vote>;
      if (row?.message_id) handlers.onVote(row.message_id);
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_members" }, (p) =>
      handlers.onMembership(p.new as { chat_id: string; user_id: string }),
    )
    .subscribe((status) => handlers.onStatus(status));
  return () => {
    void sb.removeChannel(channel);
  };
}

// ---------------------------------------------------------------- photos and voice notes

/** Private storage bucket for chat media; only chat members can read or add (see supabase/migrations). */
export const MEDIA_BUCKET = "chat-media";

const EXTENSIONS: Record<string, string> = {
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

/** The storage path for a message's file: "<chat id>/<message client id>.<ext>". */
export function mediaPathFor(chatId: string, clientId: string, contentType: string): string {
  const type = contentType.split(";")[0].trim().toLowerCase();
  return `${chatId}/${clientId}.${EXTENSIONS[type] ?? "bin"}`;
}

/** Upload a photo or voice note (a local file or blob URI). Safe to retry: same message, same path. */
export async function uploadMedia(chatId: string, clientId: string, uri: string, contentType: string): Promise<string> {
  const sb = await getClient();
  const path = mediaPathFor(chatId, clientId, contentType);
  const data = await (await fetch(uri)).arrayBuffer();
  const { error } = await sb.storage.from(MEDIA_BUCKET).upload(path, data, { contentType: contentType.split(";")[0], upsert: false });
  // Already there from an earlier try whose answer was lost.
  if (error && !/already exists|duplicate/i.test(error.message)) throw error;
  return path;
}

const signed = new Map<string, { url: string; until: number }>();

/** A link to a stored file, valid for an hour (cached so lists don't ask again). */
export async function mediaUrl(path: string): Promise<string> {
  const hit = signed.get(path);
  if (hit && hit.until > Date.now() + 5 * 60_000) return hit.url;
  const sb = await getClient();
  const data = await call<{ signedUrl: string }>(sb.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600));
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
  const paths = await call<string[]>(sb.rpc("my_media_paths"));
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await sb.storage.from(MEDIA_BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  await call(sb.rpc("delete_my_account"));
  await signOut();
}
