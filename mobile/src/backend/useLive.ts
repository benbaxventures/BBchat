// BBchat live mode for the mobile app: the signed-in person, their chats and live updates, as
// React state. A port of the web app's hook (app/src/backend/useLive.js) to this app's shapes.
import React from "react";
import { AppState } from "react-native";
import type { Chat, Message } from "../model.ts";
import { newId } from "../model.ts";
import * as api from "./api.ts";

export type LiveStatus = "off" | "loading" | "signedOut" | "signedIn";
export type Connection = "connecting" | "online" | "offline";

/** Fields of a message being sent; the rest is filled in here. */
export type Outgoing = Pick<Message, "text"> &
  Partial<Pick<Message, "kind" | "replyTo" | "locationUri" | "attachmentUri" | "audioUri" | "durationMs" | "fileMimeType">>;

/** Upload a photo or voice note before its message is stored; returns the storage path. */
export type Uploader = (chatId: string, message: Message) => Promise<string>;

const previewOf = (m: Message) => (m.fromMe ? `You: ${m.text}` : m.senderName && m.senderName !== "Member" ? `${m.senderName}: ${m.text}` : m.text) || "New message";

export function useLive({
  enabled,
  activeChatId,
  onIncoming,
  onError,
  upload,
}: {
  enabled: boolean;
  activeChatId: string | null;
  onIncoming?: (chat: Chat, message: Message) => void;
  onError?: (text: string) => void;
  upload?: Uploader;
}) {
  const [status, setStatus] = React.useState<LiveStatus>(enabled ? "loading" : "off");
  const [me, setMe] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<api.Profile | null>(null);
  const [chats, setChats] = React.useState<Chat[]>([]);
  const [connection, setConnection] = React.useState<Connection>("connecting");
  const [blocked, setBlocked] = React.useState<string[]>([]); // ids of the people you blocked

  const meRef = React.useRef<string | null>(null);
  const chatsRef = React.useRef<Chat[]>(chats);
  const membersRef = React.useRef<Record<string, api.Members>>({});
  const activeRef = React.useRef(activeChatId);
  const handlersRef = React.useRef({ onIncoming, onError, upload });
  const wasOffline = React.useRef(false);
  React.useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);
  React.useEffect(() => {
    activeRef.current = activeChatId;
  }, [activeChatId]);
  React.useEffect(() => {
    handlersRef.current = { onIncoming, onError, upload };
  }, [onIncoming, onError, upload]);

  const report = React.useCallback((e: unknown) => handlersRef.current.onError?.(api.friendlyError(e)), []);

  const updateChat = React.useCallback((chatId: string, fn: (c: Chat) => Chat) => {
    setChats((list) => list.map((c) => (c.id === chatId ? fn(c) : c)));
  }, []);

  const refreshChats = React.useCallback(async () => {
    try {
      const rows = await api.listChats();
      setChats((prev) => rows.map((r) => api.toUiChat(r, prev.find((c) => c.id === r.id))));
    } catch (e) {
      report(e);
    }
  }, [report]);

  // Load (or reload) a chat's messages. Messages still being sent stay in the list.
  const loadChat = React.useCallback(
    async (chatId: string) => {
      try {
        const { rows, members, votes } = await api.loadChat(chatId);
        membersRef.current[chatId] = members;
        const loaded = rows.map((r) => api.toUiMessage(r, meRef.current, members, votes));
        updateChat(chatId, (c) => {
          // Keep what the server's answer doesn't have yet: messages being sent, and ones that
          // arrived live while the history was loading.
          const ids = new Set(loaded.map((m) => m.id));
          const clientIds = new Set(loaded.map((m) => m.clientId).filter(Boolean));
          const newest = loaded.length ? loaded[loaded.length - 1].at : 0;
          const extra = c.messages.filter(
            (m) => !ids.has(m.id) && !(m.clientId && clientIds.has(m.clientId)) && (m.pending || m.failed || m.at >= newest),
          );
          // A photo or voice note just sent keeps its local copy, so it doesn't flicker.
          const local = new Map(c.messages.filter((m) => m.clientId).map((m) => [m.clientId, m]));
          const merged = loaded.map((m) => {
            const mine = m.clientId ? local.get(m.clientId) : undefined;
            return mine ? { ...m, attachmentUri: mine.attachmentUri, audioUri: mine.audioUri } : m;
          });
          return {
            ...c,
            members: Object.keys(members),
            messages: [...merged, ...extra].sort((a, b) => a.at - b.at),
            loaded: true,
          };
        });
      } catch (e) {
        report(e);
      }
    },
    [report, updateChat],
  );

  const markRead = React.useCallback(
    (chatId: string) => {
      updateChat(chatId, (c) => ({ ...c, unread: 0 }));
      api.markRead(chatId).catch(() => {});
    },
    [updateChat],
  );

  const applySession = React.useCallback(
    async (session: { user: { id: string } } | null) => {
      if (!session) {
        meRef.current = null;
        membersRef.current = {};
        setMe(null);
        setProfile(null);
        setChats([]);
        setBlocked([]);
        setStatus("signedOut");
        return null;
      }
      meRef.current = session.user.id;
      setMe(session.user.id);
      const [p, ids] = await Promise.all([api.getProfile(session.user.id), api.listBlocked().catch(() => [] as string[])]);
      setProfile(p);
      setBlocked(ids);
      setStatus("signedIn");
      await refreshChats();
      return p;
    },
    [refreshChats],
  );

  // Restore the session saved on this phone (if any).
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    api
      .getSession()
      .then((s) => (alive ? applySession(s) : null))
      .catch((e) => {
        if (!alive) return;
        setStatus("signedOut");
        report(e);
      });
    return () => {
      alive = false;
    };
  }, [enabled, applySession, report]);

  // ---------------------------------------------------------------- live updates
  const onMessage = React.useCallback(
    (row: api.MessageRow) => {
      const chat = chatsRef.current.find((c) => c.id === row.chat_id);
      if (!chat) {
        void refreshChats(); // a chat someone else just started with me
        return;
      }
      const msg = api.toUiMessage(row, meRef.current, membersRef.current[row.chat_id]);
      const looking = activeRef.current === row.chat_id && AppState.currentState === "active";
      setChats((list) => {
        const c = list.find((x) => x.id === row.chat_id);
        if (!c) return list;
        // Added even before the chat's history is loaded; loadChat merges the two.
        const j = c.messages.findIndex((m) => m.id === row.id || (row.client_id && m.clientId === row.client_id));
        const messages =
          j >= 0
            ? c.messages.map((m, k) => (k === j ? { ...msg, attachmentUri: m.attachmentUri, audioUri: m.audioUri } : m))
            : [...c.messages, msg];
        const next = { ...c, messages, preview: previewOf(msg), at: msg.at, unread: msg.fromMe || looking ? 0 : c.unread + 1 };
        return [next, ...list.filter((x) => x.id !== c.id)];
      });
      if (!msg.fromMe) {
        if (looking) api.markRead(row.chat_id).catch(() => {});
        handlersRef.current.onIncoming?.(chat, msg);
      }
    },
    [refreshChats],
  );

  // Poll counts changed (polls are made in the web app): reload that chat to show them.
  const onVote = React.useCallback(
    (messageId: string) => {
      const chat = chatsRef.current.find((c) => c.messages.some((m) => m.id === messageId));
      if (chat) void loadChat(chat.id);
    },
    [loadChat],
  );

  React.useEffect(() => {
    if (status !== "signedIn" || !me) return;
    let stop = () => {};
    let alive = true;
    // After being offline or in the background, fetch what was missed.
    const catchUp = () => {
      void refreshChats();
      if (activeRef.current) void loadChat(activeRef.current);
    };
    api
      .subscribe(me, {
        onMessage,
        onVote,
        onMembership: (row) => {
          if (row.user_id === meRef.current) void refreshChats();
        },
        onStatus: (s) => {
          if (!alive) return;
          if (s === "SUBSCRIBED") {
            setConnection("online");
            if (wasOffline.current) catchUp();
            wasOffline.current = false;
          } else if (s === "CHANNEL_ERROR" || s === "TIMED_OUT" || s === "CLOSED") {
            setConnection("offline");
            wasOffline.current = true;
          }
        },
      })
      .then((unsubscribe) => {
        if (alive) stop = unsubscribe;
        else unsubscribe();
      })
      .catch(report);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") catchUp();
    });
    return () => {
      alive = false;
      stop();
      sub.remove();
    };
  }, [status, me, onMessage, onVote, refreshChats, loadChat, report]);

  // ---------------------------------------------------------------- actions
  const openChat = React.useCallback(
    async (chatId: string) => {
      // The list may not be re-rendered yet (a chat just created), so load unless known loaded.
      const c = chatsRef.current.find((x) => x.id === chatId);
      if (!c?.loaded) await loadChat(chatId);
      markRead(chatId);
    },
    [loadChat, markRead],
  );

  const deliver = React.useCallback(
    async (chatId: string, local: Message) => {
      try {
        let mediaPath = local.mediaPath;
        if (!mediaPath && (local.kind === "image" || local.kind === "voice")) {
          const uploader = handlersRef.current.upload;
          if (!uploader) throw new Error("Photos and voice notes can't be sent yet.");
          mediaPath = await uploader(chatId, local);
          updateChat(chatId, (c) => ({
            ...c,
            messages: c.messages.map((m) => (m.clientId === local.clientId ? { ...m, mediaPath } : m)),
          }));
        }
        const row = await api.insertMessage(chatId, local.kind ?? "text", api.toServerBody({ ...local, mediaPath }), local.clientId!);
        const saved = api.toUiMessage(row, meRef.current, membersRef.current[chatId]);
        const kept = { ...saved, attachmentUri: local.attachmentUri, audioUri: local.audioUri };
        updateChat(chatId, (c) => ({
          ...c,
          messages: c.messages.some((m) => m.id === saved.id && m.clientId !== local.clientId)
            ? c.messages.filter((m) => m.clientId !== local.clientId || m.id === saved.id)
            : c.messages.map((m) => (m.clientId === local.clientId ? kept : m)),
        }));
        return true;
      } catch (e) {
        updateChat(chatId, (c) => ({
          ...c,
          messages: c.messages.map((m) => (m.clientId === local.clientId ? { ...m, pending: false, failed: true } : m)),
        }));
        report(e);
        return false;
      }
    },
    [report, updateChat],
  );

  /** Send a message: it shows at once as "Sending…", then as sent ✓ (or "Not sent · Tap to retry"). */
  const send = React.useCallback(
    (chatId: string, outgoing: Outgoing) => {
      const local: Message = {
        kind: "text",
        ...outgoing,
        id: newId("local-"),
        clientId: newId(),
        fromMe: true,
        at: Date.now(),
        pending: true,
      };
      updateChat(chatId, (c) => ({ ...c, messages: [...c.messages, local], preview: previewOf(local), at: local.at }));
      setChats((list) => {
        const c = list.find((x) => x.id === chatId);
        return c ? [c, ...list.filter((x) => x.id !== chatId)] : list;
      });
      return deliver(chatId, local);
    },
    [deliver, updateChat],
  );

  const retry = React.useCallback(
    (chatId: string, message: Message) => {
      updateChat(chatId, (c) => ({
        ...c,
        messages: c.messages.map((m) => (m.clientId === message.clientId ? { ...m, failed: false, pending: true } : m)),
      }));
      return deliver(chatId, message);
    },
    [deliver, updateChat],
  );

  const startDirect = React.useCallback(
    async (phone: string) => {
      const chatId = await api.startDirectChat(phone);
      await refreshChats();
      return chatId;
    },
    [refreshChats],
  );

  const createGroup = React.useCallback(
    async (title: string, phones: string[]) => {
      const r = await api.createGroup(title, phones);
      await refreshChats();
      return { chatId: r.chat_id, missing: r.missing || [] };
    },
    [refreshChats],
  );

  const sendCode = React.useCallback((phone: string) => api.sendCode(phone), []);

  const verifyCode = React.useCallback(
    async (phone: string, code: string) => applySession(await api.verifyCode(phone, code)),
    [applySession],
  );

  const saveProfile = React.useCallback(async (p: { name: string }) => {
    const saved = await api.saveProfile(meRef.current!, p);
    setProfile(saved);
    return saved;
  }, []);

  const signOut = React.useCallback(async () => {
    try {
      await api.signOut();
    } finally {
      await applySession(null);
    }
  }, [applySession]);

  /** Delete the account (and everything in it) for good, then sign out. */
  const deleteAccount = React.useCallback(async () => {
    await api.deleteMyAccount();
    await applySession(null);
  }, [applySession]);

  const block = React.useCallback(async (userId: string) => {
    await api.block(userId);
    setBlocked((ids) => (ids.includes(userId) ? ids : [...ids, userId]));
  }, []);

  const unblock = React.useCallback(async (userId: string) => {
    await api.unblock(userId);
    setBlocked((ids) => ids.filter((id) => id !== userId));
  }, []);

  const reportUser = React.useCallback((userId: string, reason: string) => api.reportUser(userId, reason), []);

  /** Mute or unmute a chat for all your devices (a muted chat sends no notifications). */
  const setMuted = React.useCallback(
    async (chatId: string, muted: boolean) => {
      updateChat(chatId, (c) => ({ ...c, muted }));
      try {
        await api.setChatMuted(chatId, muted);
      } catch (e) {
        updateChat(chatId, (c) => ({ ...c, muted: !muted }));
        throw e;
      }
    },
    [updateChat],
  );

  /** A chat's members by account id (fetched if the chat hasn't been opened yet). */
  const membersOf = React.useCallback(async (chatId: string) => {
    const known = membersRef.current[chatId];
    if (known && Object.keys(known).length) return known;
    const members = await api.listMembers(chatId);
    membersRef.current[chatId] = members;
    return members;
  }, []);

  return {
    status,
    me,
    profile,
    chats,
    connection,
    blocked,
    block,
    unblock,
    reportUser,
    setMuted,
    membersOf,
    sendCode,
    verifyCode,
    saveProfile,
    signOut,
    deleteAccount,
    openChat,
    send,
    retry,
    markRead,
    startDirect,
    createGroup,
    refreshChats,
  };
}

export type Live = ReturnType<typeof useLive>;
