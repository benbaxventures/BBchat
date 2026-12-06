// BBchat live mode: the signed-in person, their chats and live updates, as React state.
// App.jsx uses this instead of its on-device demo data when the backend is configured (LIVE).
import React from "react";
import * as api from "./api.js";

const newClientId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const previewOf = (m) =>
  (m.kind === "poll" ? m.poll?.q : m.text) || "New message";

/**
 * @param {{ enabled: boolean, activeChatId: any, onIncoming?: (chat, message) => void, onError?: (text) => void }} opts
 */
export function useLive({ enabled, activeChatId, onIncoming, onError }) {
  // loading → signedOut | signedIn
  const [status, setStatus] = React.useState(enabled ? "loading" : "off");
  const [me, setMe] = React.useState(null);
  const [profile, setProfile] = React.useState(null);
  const [chats, setChats] = React.useState([]);
  // connecting | online | offline (live updates)
  const [connection, setConnection] = React.useState("connecting");
  const [blocked, setBlocked] = React.useState([]); // ids of the people you blocked

  const meRef = React.useRef(null);
  const chatsRef = React.useRef(chats);
  const membersRef = React.useRef({}); // chatId → { userId → { name, phone, color, role } }
  const activeRef = React.useRef(activeChatId);
  const handlersRef = React.useRef({ onIncoming, onError });
  const wasOffline = React.useRef(false);
  React.useEffect(() => {
    chatsRef.current = chats;
  }, [chats]);
  React.useEffect(() => {
    activeRef.current = activeChatId;
  }, [activeChatId]);
  React.useEffect(() => {
    handlersRef.current = { onIncoming, onError };
  }, [onIncoming, onError]);

  const report = React.useCallback(
    (e) => handlersRef.current.onError?.(api.friendlyError(e)),
    [],
  );

  const updateChat = React.useCallback((chatId, fn) => {
    setChats((list) => list.map((c) => (c.id === chatId ? fn(c) : c)));
  }, []);

  const refreshChats = React.useCallback(async () => {
    try {
      const rows = await api.listChats();
      setChats((prev) =>
        rows.map((r) =>
          api.toUiChat(
            r,
            prev.find((c) => c.id === r.id),
          ),
        ),
      );
    } catch (e) {
      report(e);
    }
  }, [report]);

  // Load (or reload) a chat's messages. Messages still being sent stay in the list.
  const loadChat = React.useCallback(
    async (chatId) => {
      try {
        const { rows, members, votes } = await api.loadChat(chatId);
        membersRef.current[chatId] = members;
        const loaded = rows.map((r) =>
          api.toUiMessage(r, meRef.current, members, votes),
        );
        updateChat(chatId, (c) => {
          // Keep what is not in the server's answer yet: messages being sent, and ones that
          // arrived live while the history was loading.
          const ids = new Set(loaded.map((m) => m.id));
          const clientIds = new Set(
            loaded.map((m) => m.clientId).filter(Boolean),
          );
          const newest = loaded.length ? loaded[loaded.length - 1].at : 0;
          const extra = c.messages.filter(
            (m) =>
              !ids.has(m.id) &&
              !(m.clientId && clientIds.has(m.clientId)) &&
              (m.pending || m.failed || m.at >= newest),
          );
          // A photo or voice note sent from here keeps its local copy, so it doesn't reload.
          const local = new Map(
            c.messages.filter((m) => m.localUrl).map((m) => [m.clientId, m]),
          );
          const merged = loaded.map((m) =>
            local.has(m.clientId)
              ? { ...m, localUrl: local.get(m.clientId).localUrl }
              : m,
          );
          return {
            ...c,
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
    (chatId) => {
      updateChat(chatId, (c) => ({ ...c, unread: 0 }));
      api.markRead(chatId).catch(() => {});
    },
    [updateChat],
  );

  const applySession = React.useCallback(
    async (session) => {
      if (!session) {
        meRef.current = null;
        (setMe(null), setProfile(null), setChats([]), setStatus("signedOut"));
        setBlocked([]);
        return null;
      }
      meRef.current = session.user.id;
      setMe(session.user.id);
      const [p, ids] = await Promise.all([
        api.getProfile(session.user.id),
        api.listBlocked().catch(() => []),
      ]);
      setProfile(p);
      setBlocked(ids);
      setStatus("signedIn");
      await refreshChats();
      return p;
    },
    [refreshChats],
  );

  // Restore the session saved on this device (if any).
  React.useEffect(() => {
    if (!enabled) return;
    let alive = true;
    api
      .getSession()
      .then((s) => alive && applySession(s))
      .catch((e) => {
        if (alive) (setStatus("signedOut"), report(e));
      });
    return () => {
      alive = false;
    };
  }, [enabled, applySession, report]);

  // ---------------------------------------------------------------- live updates
  const onMessage = React.useCallback(
    (row) => {
      const chat = chatsRef.current.find((c) => c.id === row.chat_id);
      if (!chat) return refreshChats(); // a chat someone else just started with me
      const msg = api.toUiMessage(
        row,
        meRef.current,
        membersRef.current[row.chat_id],
      );
      const mine = msg.from === "me";
      const looking = activeRef.current === row.chat_id && !document.hidden;
      setChats((list) => {
        const c = list.find((x) => x.id === row.chat_id);
        if (!c) return list;
        // Added even before the chat's history is loaded; loadChat merges the two.
        const j = c.messages.findIndex(
          (m) =>
            m.id === row.id || (row.client_id && m.clientId === row.client_id),
        );
        const messages =
          j >= 0
            ? c.messages.map((m, k) =>
                k === j
                  ? { ...msg, poll: m.poll ?? msg.poll, localUrl: m.localUrl }
                  : m,
              )
            : [...c.messages, msg];
        const next = {
          ...c,
          messages,
          last: previewOf(msg),
          at: msg.at,
          unread: mine || looking ? 0 : c.unread + 1,
        };
        return [next, ...list.filter((x) => x.id !== c.id)];
      });
      if (!mine) {
        if (looking) api.markRead(row.chat_id).catch(() => {});
        handlersRef.current.onIncoming?.(chat, msg);
      }
    },
    [refreshChats],
  );

  const onVote = React.useCallback(
    async (messageId) => {
      const chat = chatsRef.current.find((c) =>
        c.messages.some((m) => m.id === messageId),
      );
      if (!chat) return;
      try {
        const votes = await api.loadVotes([messageId]);
        updateChat(chat.id, (c) => ({
          ...c,
          messages: c.messages.map((m) =>
            m.id === messageId && m.poll
              ? {
                  ...m,
                  poll: api.pollFrom(
                    {
                      question: m.poll.q,
                      options: m.poll.opts.map((o) => o.label),
                    },
                    votes,
                    meRef.current,
                  ),
                }
              : m,
          ),
        }));
      } catch {
        /* the next reload shows the right counts */
      }
    },
    [updateChat],
  );

  React.useEffect(() => {
    if (status !== "signedIn" || !me) return;
    let stop = () => {};
    let alive = true;
    // After being offline or in the background, fetch what was missed.
    const catchUp = () => {
      if (document.hidden) return;
      refreshChats();
      if (activeRef.current) loadChat(activeRef.current);
    };
    api
      .subscribe(me, {
        onMessage,
        onVote,
        onMembership: (row) => row.user_id === meRef.current && refreshChats(),
        onStatus: (s) => {
          if (!alive) return;
          if (s === "SUBSCRIBED") {
            setConnection("online");
            if (wasOffline.current) catchUp();
            wasOffline.current = false;
          } else if (
            s === "CHANNEL_ERROR" ||
            s === "TIMED_OUT" ||
            s === "CLOSED"
          ) {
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
    window.addEventListener("online", catchUp);
    document.addEventListener("visibilitychange", catchUp);
    return () => {
      alive = false;
      stop();
      window.removeEventListener("online", catchUp);
      document.removeEventListener("visibilitychange", catchUp);
    };
  }, [status, me, onMessage, onVote, refreshChats, loadChat, report]);

  // ---------------------------------------------------------------- actions
  const openChat = React.useCallback(
    async (chatId) => {
      // The list may not be re-rendered yet (a chat just created), so load unless known loaded.
      const c = chatsRef.current.find((x) => x.id === chatId);
      if (!c?.loaded) await loadChat(chatId);
      markRead(chatId);
    },
    [loadChat, markRead],
  );

  const deliver = React.useCallback(
    async (chatId, local) => {
      try {
        // Photos and voice notes: upload the file first (once), then store the message.
        let mediaPath = local.mediaPath;
        if (!mediaPath && local.file) {
          mediaPath = await api.uploadMedia(chatId, local.clientId, local.file);
          updateChat(chatId, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.clientId === local.clientId ? { ...m, mediaPath } : m,
            ),
          }));
        }
        const row = await api.insertMessage(
          chatId,
          local.kind,
          local.text,
          { ...local, mediaPath },
          local.clientId,
        );
        const saved = api.toUiMessage(
          row,
          meRef.current,
          membersRef.current[chatId],
        );
        updateChat(chatId, (c) => ({
          ...c,
          messages: c.messages.some((m) => m.id === saved.id)
            ? c.messages.filter(
                (m) => m.clientId !== local.clientId || m.id === saved.id,
              )
            : c.messages.map((m) =>
                m.clientId === local.clientId
                  ? {
                      ...saved,
                      poll: m.poll ?? saved.poll,
                      localUrl: m.localUrl,
                    }
                  : m,
              ),
        }));
        return true;
      } catch (e) {
        updateChat(chatId, (c) => ({
          ...c,
          messages: c.messages.map((m) =>
            m.clientId === local.clientId
              ? { ...m, pending: false, failed: true }
              : m,
          ),
        }));
        report(e);
        return false;
      }
    },
    [report, updateChat],
  );

  /** Send a message: it shows at once as "sending", then as sent (or "not sent: tap to retry"). */
  const send = React.useCallback(
    (chatId, { kind = "text", text = "", ...extra }) => {
      const local = {
        id: `local-${newClientId()}`,
        clientId: newClientId(),
        from: "me",
        text,
        kind,
        ...extra,
        at: Date.now(),
        pending: true,
      };
      updateChat(chatId, (c) => ({
        ...c,
        messages: [...c.messages, local],
        last: previewOf(local),
        at: local.at,
      }));
      return deliver(chatId, local);
    },
    [deliver, updateChat],
  );

  const retry = React.useCallback(
    (chatId, message) => {
      updateChat(chatId, (c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.clientId === message.clientId
            ? { ...m, failed: false, pending: true }
            : m,
        ),
      }));
      return deliver(chatId, message);
    },
    [deliver, updateChat],
  );

  const vote = React.useCallback(
    async (messageId, option) => {
      const chat = chatsRef.current.find((c) =>
        c.messages.some((m) => m.id === messageId),
      );
      if (!chat) return;
      // Show the vote at once; the live update brings everyone's counts.
      updateChat(chat.id, (c) => ({
        ...c,
        messages: c.messages.map((m) => {
          if (m.id !== messageId || !m.poll) return m;
          const opts = m.poll.opts.map((o, i) => ({
            ...o,
            votes:
              o.votes - (m.poll.mine === i ? 1 : 0) + (option === i ? 1 : 0),
          }));
          return { ...m, poll: { ...m.poll, opts, mine: option } };
        }),
      }));
      try {
        await api.votePoll(messageId, option);
      } catch (e) {
        report(e);
        onVote(messageId);
      }
    },
    [onVote, report, updateChat],
  );

  const startDirect = React.useCallback(
    async (phone) => {
      const chatId = await api.startDirectChat(phone);
      await refreshChats();
      return chatId;
    },
    [refreshChats],
  );

  const createGroup = React.useCallback(
    async (title, phones) => {
      const r = await api.createGroup(title, phones);
      await refreshChats();
      return { chatId: r.chat_id, missing: r.missing || [] };
    },
    [refreshChats],
  );

  const sendCode = React.useCallback((phone) => api.sendCode(phone), []);

  const verifyCode = React.useCallback(
    async (phone, code) => applySession(await api.verifyCode(phone, code)),
    [applySession],
  );

  const saveProfile = React.useCallback(async (p) => {
    const saved = await api.saveProfile(meRef.current, p);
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

  const block = React.useCallback(async (userId) => {
    await api.block(userId);
    setBlocked((ids) => (ids.includes(userId) ? ids : [...ids, userId]));
  }, []);

  const unblock = React.useCallback(async (userId) => {
    await api.unblock(userId);
    setBlocked((ids) => ids.filter((id) => id !== userId));
  }, []);

  const reportUser = React.useCallback(
    (userId, reason, messageId) => api.reportUser(userId, reason, messageId),
    [],
  );

  const membersOf = React.useCallback(
    (chatId) => membersRef.current[chatId] ?? {},
    [],
  );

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
    membersOf,
    sendCode,
    verifyCode,
    saveProfile,
    signOut,
    deleteAccount,
    openChat,
    send,
    retry,
    vote,
    markRead,
    startDirect,
    createGroup,
    refreshChats,
  };
}
