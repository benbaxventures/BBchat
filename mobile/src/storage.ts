// What the on-device version saves, and how it is read back (BB-21, BB-27).
//
// - Saved under bbchat.local.v2, with times as timestamps. Data from the first version
//   (bbchat.local.v1, times as text such as "9:42" or "Yesterday") is converted once; the
//   old key is left untouched.
// - Data that can't be read is never overwritten silently: a copy is kept under a backup key
//   first, and if the phone's storage itself fails, saving stays off for this session.
// - The profile photo has its own key, so the main entry stays small (Android can fail to read
//   a single entry above about 2 MB).
// Plain functions over a minimal key-value interface; unit-tested in tests/unit/storage.test.ts.
import type { Chat, ConnectionEvent, Contact, Message, SavedState, StatusUpdate } from "./model.ts";
import { fromLegacyTime } from "./time.ts";

export const STORAGE_KEY = "bbchat.local.v2";
export const LEGACY_KEY = "bbchat.local.v1";
export const BACKUP_KEY = "bbchat.local.backup";
export const PHOTO_KEY = "bbchat.profile-photo.v1";

export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export type LoadResult = {
  /** null: nothing usable was saved, start with the sample chats. */
  state: SavedState | null;
  profilePhoto: string | null;
  /** false when saving now could overwrite data that couldn't be read. */
  canSave: boolean;
  /** A sentence for the person, or null. */
  problem: string | null;
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const optString = (v: unknown) => v === undefined || typeof v === "string";
const optBool = (v: unknown) => v === undefined || typeof v === "boolean";
const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const stringList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");

function hasMessageExtras(v: Record<string, unknown>) {
  return (
    optString(v.attachmentUri) &&
    optString(v.audioUri) &&
    optString(v.fileName) &&
    optString(v.fileMimeType) &&
    optString(v.locationUri) &&
    optString(v.replyTo) &&
    optString(v.senderName) &&
    optBool(v.starred) &&
    (v.reactions === undefined || stringList(v.reactions))
  );
}

function isMessage(v: unknown): v is Message {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    typeof v.text === "string" &&
    isTime(v.at) &&
    typeof v.fromMe === "boolean" &&
    hasMessageExtras(v)
  );
}

function hasChatBasics(v: Record<string, unknown>) {
  return (
    typeof v.id === "string" &&
    typeof v.name === "string" &&
    typeof v.initials === "string" &&
    typeof v.color === "string" &&
    typeof v.preview === "string" &&
    typeof v.unread === "number" &&
    optBool(v.pinned) &&
    optBool(v.archived) &&
    optBool(v.muted) &&
    optBool(v.isGroup) &&
    (v.members === undefined || stringList(v.members)) &&
    Array.isArray(v.messages)
  );
}

function isChat(v: unknown): v is Chat {
  return isRecord(v) && hasChatBasics(v) && isTime(v.at) && (v.messages as unknown[]).every(isMessage);
}

function isStatus(v: unknown): v is StatusUpdate {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    typeof v.name === "string" &&
    typeof v.initials === "string" &&
    typeof v.color === "string" &&
    typeof v.text === "string" &&
    isTime(v.at) &&
    optString(v.attachmentUri)
  );
}

function isConnectionEvent(v: unknown): v is ConnectionEvent {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    typeof v.chatId === "string" &&
    typeof v.chatName === "string" &&
    typeof v.connectedAt === "string" &&
    Number.isFinite(Date.parse(v.connectedAt))
  );
}

function isContact(v: unknown): v is Contact {
  return (
    isRecord(v) &&
    typeof v.id === "string" &&
    typeof v.name === "string" &&
    typeof v.initials === "string" &&
    typeof v.color === "string" &&
    optString(v.phoneNumber)
  );
}

export const isPhoto = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:image/");

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** A saved v2 entry, or null if it can't be used. */
export function readV2(raw: string): SavedState | null {
  const v = parse(raw);
  if (!isRecord(v) || v.version !== 2 || !Array.isArray(v.chats) || !v.chats.every(isChat)) return null;
  return {
    version: 2,
    chats: v.chats,
    statuses: Array.isArray(v.statuses) && v.statuses.every(isStatus) ? v.statuses : [],
    connectionEvents:
      Array.isArray(v.connectionEvents) && v.connectionEvents.every(isConnectionEvent) ? v.connectionEvents : [],
    contacts: Array.isArray(v.contacts) && v.contacts.every(isContact) ? v.contacts : [],
    profileName: typeof v.profileName === "string" ? v.profileName : "",
  };
}

/** Data saved by the first version (times as text) → the current shape. null if unusable. */
export function migrateV1(raw: string, now = Date.now()): { state: SavedState; profilePhoto: string | null } | null {
  const v = parse(raw);
  if (!isRecord(v) || !Array.isArray(v.chats)) return null;
  const chats: Chat[] = [];
  for (const c of v.chats) {
    if (!isRecord(c) || !hasChatBasics(c) || typeof c.time !== "string") return null;
    const messages: Message[] = [];
    for (const m of c.messages as unknown[]) {
      if (!isRecord(m) || typeof m.id !== "string" || typeof m.text !== "string" || typeof m.fromMe !== "boolean")
        return null;
      if (typeof m.time !== "string" || !hasMessageExtras(m)) return null;
      const { time, ...rest } = m;
      messages.push({ ...(rest as Omit<Message, "at">), at: fromLegacyTime(time as string, now) });
    }
    const { time, online, ...rest } = c;
    const lastAt = messages.length ? Math.max(...messages.map((m) => m.at)) : 0;
    chats.push({
      ...(rest as Omit<Chat, "at" | "messages">),
      messages,
      at: Math.max(lastAt, messages.length ? 0 : fromLegacyTime(time as string, now)),
    });
  }
  const statuses: StatusUpdate[] = [];
  if (Array.isArray(v.statuses)) {
    for (const s of v.statuses) {
      if (!isRecord(s) || typeof s.time !== "string") continue;
      const { time, ...rest } = s;
      const status = { ...rest, at: fromLegacyTime(time as string, now) };
      if (isStatus(status)) statuses.push(status);
    }
  }
  return {
    state: {
      version: 2,
      chats,
      statuses,
      connectionEvents:
        Array.isArray(v.connectionEvents) && v.connectionEvents.every(isConnectionEvent) ? v.connectionEvents : [],
      contacts: Array.isArray(v.contacts) && v.contacts.every(isContact) ? v.contacts : [],
      profileName: "",
    },
    profilePhoto: isPhoto(v.profilePhoto) ? v.profilePhoto : null,
  };
}

const LOAD_FAILED =
  "Your saved chats couldn't be loaded, so nothing will be saved until BBchat is restarted (to avoid overwriting them).";

/** Read what this phone saved. Never throws. */
export async function loadSaved(store: KeyValueStore, now = Date.now()): Promise<LoadResult> {
  let raw: string | null;
  try {
    raw = await store.getItem(STORAGE_KEY);
  } catch {
    return { state: null, profilePhoto: null, canSave: false, problem: LOAD_FAILED };
  }
  let photo: string | null = null;
  try {
    const p = await store.getItem(PHOTO_KEY);
    if (isPhoto(p)) photo = p;
  } catch {
    /* a missing photo is not worth stopping for */
  }

  if (raw !== null) {
    const state = readV2(raw);
    if (state) return { state, profilePhoto: photo, canSave: true, problem: null };
    try {
      await store.setItem(`${BACKUP_KEY}.${now}`, raw);
      return {
        state: null,
        profilePhoto: photo,
        canSave: true,
        problem: "Your saved chats couldn't be read, so the sample chats are shown. A copy of the saved data was kept on this phone.",
      };
    } catch {
      return {
        state: null,
        profilePhoto: photo,
        canSave: false,
        problem: "Your saved chats couldn't be read. Nothing will be saved for now, so they are not overwritten.",
      };
    }
  }

  let legacy: string | null;
  try {
    legacy = await store.getItem(LEGACY_KEY);
  } catch {
    return { state: null, profilePhoto: photo, canSave: false, problem: LOAD_FAILED };
  }
  if (legacy === null) return { state: null, profilePhoto: photo, canSave: true, problem: null };
  const migrated = migrateV1(legacy, now);
  if (migrated) return { state: migrated.state, profilePhoto: photo ?? migrated.profilePhoto, canSave: true, problem: null };
  // The old entry stays where it is (this version never writes it), so nothing is lost.
  return {
    state: null,
    profilePhoto: photo,
    canSave: true,
    problem: "Chats saved by an earlier version couldn't be read, so the sample chats are shown. The old data was kept on this phone.",
  };
}

/** What gets written: drops live-only fields that mean nothing after a restart. */
export function serialise(state: SavedState): string {
  return JSON.stringify({
    ...state,
    chats: state.chats.map(({ loaded: _loaded, ...chat }) => ({
      ...chat,
      messages: chat.messages.map(({ pending: _p, failed: _f, ...m }) => m),
    })),
  });
}

export async function saveState(store: KeyValueStore, state: SavedState): Promise<void> {
  await store.setItem(STORAGE_KEY, serialise(state));
}

export async function saveProfilePhoto(store: KeyValueStore, photo: string | null): Promise<void> {
  if (photo) await store.setItem(PHOTO_KEY, photo);
  else await store.removeItem(PHOTO_KEY);
}
