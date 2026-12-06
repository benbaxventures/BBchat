// The shapes the app draws. Times are timestamps in milliseconds (BB-27).

export type Message = {
  id: string;
  text: string;
  at: number;
  fromMe: boolean;
  /** Who wrote it, in groups. */
  senderName?: string;
  attachmentUri?: string;
  audioUri?: string;
  fileName?: string;
  fileMimeType?: string;
  locationUri?: string;
  replyTo?: string;
  reactions?: string[];
  starred?: boolean;
  // Live mode only.
  clientId?: string;
  kind?: string;
  pending?: boolean;
  failed?: boolean;
  /** Path of a photo or voice note in the backend's storage. */
  mediaPath?: string;
  durationMs?: number;
};

export type Chat = {
  id: string;
  name: string;
  initials: string;
  color: string;
  preview: string;
  at: number;
  unread: number;
  pinned?: boolean;
  archived?: boolean;
  muted?: boolean;
  isGroup?: boolean;
  members?: string[];
  /** The other person's number, in one-to-one live chats. */
  phone?: string;
  /** The other person's account id, in one-to-one live chats (block, report). */
  otherId?: string;
  messages: Message[];
  /** Live mode: the history has been fetched. */
  loaded?: boolean;
};

export type StatusUpdate = {
  id: string;
  name: string;
  initials: string;
  color: string;
  text: string;
  at: number;
  attachmentUri?: string;
};

export type ConnectionEvent = { id: string; chatId: string; chatName: string; connectedAt: string };

export type Contact = { id: string; name: string; initials: string; color: string; phoneNumber?: string };

/** Everything saved on the device (storage key bbchat.local.v2). */
export type SavedState = {
  version: 2;
  chats: Chat[];
  statuses: StatusUpdate[];
  connectionEvents: ConnectionEvent[];
  /** Only contacts imported from the address book; the samples come from the code. */
  contacts: Contact[];
  profileName: string;
};

/** "Ama Mensah" → "AM", "Tema Traders ⚓" → "TT", "" → "BB". */
export function initialsOf(name: string): string {
  const words = String(name ?? "")
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "BB";
  if (/^\d+$/.test(words.join(""))) return words.join("").slice(-2);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

let counter = 0;
/** A unique id for something made on this phone (BB-28: Date.now() alone can repeat). */
export function newId(prefix = ""): string {
  counter = (counter + 1) % 1679616;
  return `${prefix}${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
