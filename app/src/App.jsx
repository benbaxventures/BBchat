import React, { Fragment } from "react";
// BB-13: 288 px WebP (7 KB) instead of the 500 px PNG (148 KB); shown at most 96 px sharp.
import logoUrl from "./assets/benbax-logo-288.webp";
import logoSmallUrl from "./assets/benbax-logo-64.png";
import { loadSaved, saveState, clearSaved } from "./storage.js";
import {
  displayPhone,
  normalisePhone,
  otpDigits,
  PHONE_RULES,
} from "./phone.js";
import {
  atClock,
  clock,
  dayLabel,
  defaultScheduleTime,
  formatChatTime,
  fromInputs,
  toDateInput,
  toTimeInput,
} from "./time.js";
import { notifyPermission, requestNotify, showNotice } from "./notify.js";
import { disablePush, enablePush, pushAvailable } from "./push.js";
import {
  analyticsAvailable,
  getConsent,
  setConsent,
  track,
} from "./analytics.js";
import {
  LIVE,
  friendlyError,
  MEDIA_MAX_BYTES,
  mediaTypeAllowed,
} from "./backend/api.js";
import {
  MediaImage,
  VoiceNote,
  recordingSupported,
  startRecording,
} from "./media.jsx";
import { useLive } from "./backend/useLive.js";
import {
  checkPin,
  isPin,
  lockSupported,
  makeLock,
  MAX_TRIES,
  RELOCK_AFTER_MS,
  WAIT_MS,
} from "./lock.js";
import {
  makeSeedChats,
  makeSeedCalls,
  COUNTRIES,
  AUTO_REPLIES,
  EMOJIS,
  STICKERS,
  TRANSLATIONS,
} from "./data.js";
import {
  ArrowLeftIcon,
  BellIcon,
  CameraIcon,
  ChartColumnIcon,
  CheckCheckIcon,
  ChevronRightIcon,
  CircleHelpIcon,
  CreditCardIcon,
  EllipsisVerticalIcon,
  EyeIcon,
  FileTextIcon,
  Gamepad2Icon,
  GiftIcon,
  ImageIcon,
  LanguagesIcon,
  LogOutIcon,
  MapPinIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  MicIcon,
  PaperclipIcon,
  PhoneCallIcon,
  PhoneIcon,
  PlusIcon,
  QrCodeIcon,
  SearchIcon,
  SendIcon,
  SettingsIcon,
  ShieldIcon,
  SmileIcon,
  SparklesIcon,
  StickerIcon,
  UsersIcon,
  VideoIcon,
  XIcon,
} from "./icons.jsx";

function Avatar({ chat: chat, size = 44 }) {
  return (
    <div
      className="relative shrink-0"
      style={{
        width: size,
        height: size,
      }}
    >
      <div
        className="w-full h-full rounded-full grid place-items-center text-white font-display font-bold"
        style={{
          background: chat.color,
          fontSize: size * 0.35,
        }}
      >
        {chat.initials}
      </div>
      {chat.online && (
        <span className="absolute bottom-0 right-0 w-3 h-3 bg-[#25D366] border-2 border-white rounded-full" />
      )}
    </div>
  );
}

function Logo({
  size = 24,
  watermark = false,
  pulse = false,
  spin = false,
  header = false,
}) {
  return (
    <div
      aria-hidden={watermark}
      className={`relative shrink-0 overflow-hidden rounded-full bg-white grid place-items-center ${pulse ? "logo-pulse" : ""} ${spin ? "logo-spin" : ""}`}
      style={{
        width: size,
        height: size,
        boxShadow: watermark ? "none" : "0 2px 8px rgba(0,0,0,.18)",
        opacity: watermark ? 0.05 : 1,
      }}
    >
      <img
        src={header ? logoSmallUrl : logoUrl}
        alt="Original BENBAX logo"
        width={size}
        height={size}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block",
        }}
      />
    </div>
  );
}

function LogoSmall({ size = 24 }) {
  return <Logo size={size} />;
}

export default function App({ onReset }) {
  // BB-07: what was saved on this device last time (null for a new visitor).
  const [savedState] = React.useState(loadSaved);
  let [screen, setScreen] = React.useState("splash"),
    [country, setCountry] = React.useState(COUNTRIES[0]),
    [phone, setPhone] = React.useState(""),
    [phoneError, setPhoneError] = React.useState(""),
    [otp, setOtp] = React.useState(["", "", "", "", "", ""]),
    [otpError, setOtpError] = React.useState(false),
    [resendSeconds, setResendSeconds] = React.useState(30),
    [canResend, setCanResend] = React.useState(false),
    [profile, setProfile] = React.useState(
      savedState?.profile ?? {
        name: "",
        about: "Available on BBchat",
        color: "#075E54",
      },
    ),
    [showQr, setShowQr] = React.useState(false),
    [tab, setTab] = React.useState("chats"),
    [chats, setChats] = React.useState(
      () => savedState?.chats ?? makeSeedChats(),
    ),
    // Live mode starts with no chat open; the demo opens its first sample chat.
    [activeChatId, setActiveChatId] = React.useState(
      LIVE ? 0 : (savedState?.activeChatId ?? 1),
    ),
    [search, setSearch] = React.useState(""),
    [filter, setFilter] = React.useState("All"),
    [draft, setDraft] = React.useState(""),
    [isTyping, setIsTyping] = React.useState(false),
    [toast, setToast] = React.useState(""),
    [showEmoji, setShowEmoji] = React.useState(false),
    [showAttach, setShowAttach] = React.useState(false),
    // Live mode: a voice note being recorded ({ started, stop, cancel }), and the photo pickers.
    [recording, setRecording] = React.useState(null),
    [, setRecordTick] = React.useState(0),
    photoInput = React.useRef(null),
    cameraInput = React.useRef(null),
    [showPlugins, setShowPlugins] = React.useState(false),
    [plugins, setPlugins] = React.useState(
      savedState?.plugins ?? {
        Stickers: true,
        GIFs: true,
        Polls: true,
        Payments: true,
        Location: true,
        "AI Assistant": true,
        "Business Catalog": true,
        "Status Saver": false,
        Backup: true,
        Themes: true,
        Privacy: true,
        "Disappearing Messages": false,
        "Voice Changer": false,
        "Video Filters": false,
        Translate: true,
        Scheduler: true,
        Broadcast: true,
        Channels: true,
        Communities: true,
        Games: true,
        Music: true,
        Files: true,
      },
    ),
    [sheet, setSheet] = React.useState(""),
    [pollQuestion, setPollQuestion] = React.useState(
      "Which time works for the BENBAX meetup?",
    ),
    [pollOptions, setPollOptions] = React.useState([
      "Saturday 10am",
      "Saturday 2pm",
      "Sunday 10am",
      "Sunday 2pm",
    ]),
    [payAmount, setPayAmount] = React.useState("120"),
    [payMethod, setPayMethod] = React.useState("MTN MoMo"),
    [payPin, setPayPin] = React.useState(""),
    [payStep, setPayStep] = React.useState("form"),
    // BB-19: the scheduler starts one hour from now (it was fixed at 2026-06-20, already past).
    [scheduleDate, setScheduleDate] = React.useState(() =>
      toDateInput(defaultScheduleTime()),
    ),
    [scheduleTime, setScheduleTime] = React.useState(() =>
      toTimeInput(defaultScheduleTime()),
    ),
    [scheduleText, setScheduleText] = React.useState("BENBAX weekly update"),
    [scheduled, setScheduled] = React.useState(
      () =>
        savedState?.scheduled ??
        // live mode starts empty; the demo has one sample item
        (LIVE ? [] : null) ?? [
          {
            id: 1,
            at: atClock(-1, "09:00"), // tomorrow, 9am
            text: "Send Tema Traders market update",
            chatId: 9,
            chatName: "Tema Traders",
            sent: false,
          },
        ],
    ),
    [board, setBoard] = React.useState(Array(9).fill("")),
    [gameResult, setGameResult] = React.useState(""),
    [translatePhrase, setTranslatePhrase] = React.useState("Thank you"),
    [translateLang, setTranslateLang] = React.useState("Twi"),
    // BB-04: start from the device's light/dark setting; the Settings toggle then overrides it.
    [darkMode, setDarkMode] = React.useState(
      () =>
        savedState?.darkMode ??
        window.matchMedia?.("(prefers-color-scheme: dark)").matches ??
        false,
    ),
    [wallpaper, setWallpaper] = React.useState(
      savedState?.wallpaper ?? "Classic",
    ),
    // BB-18: Notifications is on only when the person switched it on AND the browser allowed it.
    [notifications, setNotifications] = React.useState(
      savedState?.notifications ?? false,
    ),
    [notifPerm, setNotifPerm] = React.useState(notifyPermission),
    // Live mode: this browser gets notifications from the server even when BBchat is closed.
    [pushOn, setPushOn] = React.useState(false),
    // A tapped notification opens its chat (/?chat=<id>, or a message from the service worker).
    [chatToOpen, setChatToOpen] = React.useState(() =>
      new URLSearchParams(window.location.search).get("chat"),
    ),
    // BB-18: chat lock = a 4-digit PIN (stored only as a salted hash) asked when the app opens
    // and after it has been in the background for a minute.
    [chatLock, setChatLock] = React.useState(
      Boolean(savedState?.chatLock && savedState?.lock),
    ),
    [lock, setLock] = React.useState(savedState?.lock ?? null),
    [locked, setLocked] = React.useState(
      Boolean(savedState?.chatLock && savedState?.lock),
    ),
    [pinInput, setPinInput] = React.useState(""),
    [pinInput2, setPinInput2] = React.useState(""),
    [pinError, setPinError] = React.useState(""),
    [pinTries, setPinTries] = React.useState(0),
    [pinWaitUntil, setPinWaitUntil] = React.useState(0),
    // BB-15: analytics consent ("granted" / "denied" / null = not asked). Only used when the
    // site is built with a GA4 Measurement ID.
    [consent, setConsentState] = React.useState(getConsent),
    [followedChannels, setFollowedChannels] = React.useState(
      savedState?.followedChannels ?? [1],
    ),
    [myStatus, setMyStatus] = React.useState(
      savedState?.myStatus ?? "Building BENBAX from Katamanso ✨",
    ),
    [activeCall, setActiveCall] = React.useState(""),
    [menuOpen, setMenuOpen] = React.useState(false),
    hiddenAt = React.useRef(0),
    newUserTracked = React.useRef(false),
    otpRefs = React.useRef([]),
    // The chat is drawn twice (laptop and phone layouts, one hidden): one list each.
    messagesRef = React.useRef(null),
    phoneMessagesRef = React.useRef(null),
    // BB-17: the number as it will be verified (+233 without the leading 0).
    phoneInfo = normalisePhone(country.c, phone),
    notificationsOn = notifications && notifPerm === "granted";
  // Live mode: waiting for the server, its error messages, and the "New chat" form.
  const [busy, setBusy] = React.useState(false),
    [formError, setFormError] = React.useState(""),
    [newChatMode, setNewChatMode] = React.useState("person"),
    [newChatPhone, setNewChatPhone] = React.useState(""),
    [newGroupTitle, setNewGroupTitle] = React.useState(""),
    [newGroupPhones, setNewGroupPhones] = React.useState("");
  // Live mode (the app is built with the Supabase settings): sign-in, chats and messages
  // come from the BBchat server. Otherwise everything below uses the on-device demo data.
  const live = useLive({
    enabled: LIVE,
    activeChatId,
    // BB-18: a message that arrives while BBchat is in the background shows a notification
    // (with push on, the service worker shows it instead: one notification, not two).
    onIncoming: (chat, msg) => {
      if (notificationsOn && !pushOn && document.hidden)
        showNotice(chat.name, msg.text || "New message", `chat-${chat.id}`);
    },
    onError: (text) => setToast(text),
  });
  // Live mode: report a person (contact / group info sheet).
  // Live mode: "Delete my account" asks the person to type DELETE first.
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [reportFor, setReportFor] = React.useState(null), // { id, name }
    [reportReason, setReportReason] = React.useState(""),
    [reportNote, setReportNote] = React.useState(""),
    [reportBlock, setReportBlock] = React.useState(false);
  // ---- Live mode: contact / group info, block and report ----
  const REPORT_REASONS = [
    "Spam or adverts",
    "Scam or fraud",
    "Harassment or threats",
    "Inappropriate content",
    "Pretending to be someone else",
    "Something else",
  ];
  const iBlocked = (chat) =>
    Boolean(chat?.otherId) && live.blocked.includes(chat.otherId);
  const openChatInfo = () => {
    (setReportFor(null), setFormError(""), setSheet("chatinfo"));
  };
  const toggleBlock = async (userId, name) => {
    if (!userId) return;
    const blocking = !live.blocked.includes(userId);
    setBusy(true);
    try {
      await (blocking ? live.block(userId) : live.unblock(userId));
      showToast(
        blocking
          ? `You blocked ${name}. They can’t message you or add you to groups.`
          : `You unblocked ${name}.`,
      );
    } catch (e) {
      showToast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const startReport = (id, name) => {
    (setReportFor({ id, name }), setReportReason(""), setReportNote(""));
    (setReportBlock(false), setFormError(""));
  };
  const sendReport = async () => {
    if (!reportReason) return setFormError("Choose what is wrong.");
    const note = reportNote.trim().slice(0, 400);
    setBusy(true);
    try {
      await live.reportUser(
        reportFor.id,
        note ? `${reportReason}: ${note}` : reportReason,
      );
      if (reportBlock && !live.blocked.includes(reportFor.id))
        await live.block(reportFor.id);
      (setSheet(""), setReportFor(null));
      showToast(
        reportBlock
          ? `Report sent and ${reportFor.name} blocked. BENBAX will review it.`
          : "Report sent. BENBAX will review it.",
      );
    } catch (e) {
      setFormError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const allChats = LIVE ? live.chats : chats;
  const activeChat = LIVE
    ? allChats.find((m) => m.id === activeChatId)
    : allChats.find((m) => m.id === activeChatId) || allChats[0];
  (React.useEffect(() => {
    if (screen === "splash") {
      // Live mode: wait until we know whether this device is signed in.
      if (LIVE && live.status === "loading") return;
      // BB-07: a returning signed-in user goes straight back to their chats.
      const next = !LIVE
        ? savedState?.signedIn
          ? "app"
          : "welcome"
        : live.status !== "signedIn"
          ? "welcome"
          : live.profile?.name
            ? "app"
            : "profile";
      let m = setTimeout(() => setScreen(next), 1900);
      return () => clearTimeout(m);
    }
    // savedState is read once at start-up and never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, live.status]),
    React.useEffect(() => {
      if (screen === "otp" && resendSeconds > 0) {
        let m = setTimeout(() => setResendSeconds(resendSeconds - 1), 1000);
        return () => clearTimeout(m);
      }
      if (resendSeconds === 0) setCanResend(true);
    }, [screen, resendSeconds]),
    React.useEffect(() => {
      for (const list of [messagesRef.current, phoneMessagesRef.current])
        list?.scrollTo({ top: list.scrollHeight, behavior: "smooth" });
    }, [activeChat?.messages, isTyping, activeChatId]),
    React.useEffect(() => {
      if (toast) {
        let m = setTimeout(() => setToast(""), 2600);
        return () => clearTimeout(m);
      }
    }, [toast]));
  // Redraw the recording timer twice a second while a voice note is being recorded.
  React.useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setRecordTick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [recording]);
  // Live mode: show the profile stored on the server.
  React.useEffect(() => {
    if (!LIVE || !live.profile) return;
    const { name, about, color, phone } = live.profile;
    setProfile({ name, about, color, phone });
  }, [live.profile]);
  // Live mode: if the session ends (for example signed out on another tab), go back to the start.
  React.useEffect(() => {
    if (LIVE && live.status === "signedOut" && screen === "app")
      setScreen("welcome");
  }, [live.status, screen]);
  // BB-04: put the chosen theme on <html> so the colour variables in index.css
  // (and Tailwind `dark:` classes) apply to the whole page, body included.
  React.useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", darkMode);
    root.classList.toggle("light", !darkMode);
  }, [darkMode]);
  // BB-07: while signed in, save chats and settings on this device after every change.
  React.useEffect(() => {
    if (screen !== "app") return;
    saveState({
      // Live mode: the server keeps the chats and the sign-in; this device keeps settings only.
      signedIn: !LIVE,
      profile: LIVE ? undefined : profile,
      chats: LIVE ? undefined : chats,
      activeChatId: LIVE ? undefined : activeChatId,
      plugins,
      scheduled,
      darkMode,
      wallpaper,
      notifications,
      chatLock,
      lock,
      followedChannels,
      myStatus,
    });
  }, [
    screen,
    profile,
    chats,
    activeChatId,
    plugins,
    scheduled,
    darkMode,
    wallpaper,
    notifications,
    chatLock,
    lock,
    followedChannels,
    myStatus,
  ]);
  // BB-18: lock again when the app comes back after a minute or more in the background.
  React.useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) hiddenAt.current = Date.now();
      else {
        setNotifPerm(notifyPermission()); // the person may have changed it in the browser
        if (
          chatLock &&
          hiddenAt.current &&
          Date.now() - hiddenAt.current >= RELOCK_AFTER_MS
        )
          setLocked(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [chatLock]);
  // BB-19: if the scheduler's time has passed since it was last opened, start again from now + 1 h.
  React.useEffect(() => {
    if (sheet !== "schedule") return;
    if (!(fromInputs(scheduleDate, scheduleTime) > Date.now())) {
      const t = defaultScheduleTime();
      setScheduleDate(toDateInput(t));
      setScheduleTime(toTimeInput(t));
    }
    // only when the sheet opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet]);
  // BB-15: count which add-ons are opened (the sheet name only, nothing typed in it).
  React.useEffect(() => {
    if (
      [
        "poll",
        "pay",
        "location",
        "gif",
        "sticker",
        "schedule",
        "game",
        "translate",
      ].includes(sheet)
    )
      track("plugin_used", { plugin: sheet });
  }, [sheet]);
  // BB-19: scheduled messages are sent when their time comes (checked every 15 s while the app is open;
  // ones that fell due while it was closed are sent on the next open).
  React.useEffect(() => {
    if (screen !== "app") return;
    const deliver = () => {
      const now = Date.now();
      const due = scheduled.filter(
        (x) =>
          !x.sent &&
          x.at &&
          x.at <= now &&
          (!LIVE || allChats.some((c) => c.id === x.chatId)),
      );
      if (!due.length) return;
      if (LIVE) {
        setScheduled((list) =>
          list.map((x) =>
            due.some((d) => d.id === x.id) ? { ...x, sent: true } : x,
          ),
        );
        for (const d of due)
          live.send(d.chatId, { kind: "text", text: d.text });
        return showToast(
          due.length === 1
            ? "Scheduled message sent"
            : `${due.length} scheduled messages sent`,
        );
      }
      setScheduled((list) =>
        list.map((x) =>
          due.some((d) => d.id === x.id) ? { ...x, sent: true } : x,
        ),
      );
      setChats((list) =>
        list.map((c) => {
          const mine = due.filter((d) => d.chatId === c.id);
          if (!mine.length) return c;
          const msgs = mine.map((d, i) => ({
            id: now + i,
            from: "me",
            text: d.text,
            at: now,
            scheduled: true,
          }));
          return {
            ...c,
            messages: [...c.messages, ...msgs],
            last: msgs[msgs.length - 1].text,
            at: now,
            time: undefined,
          };
        }),
      );
      showToast(
        due.length === 1
          ? "Scheduled message sent"
          : `${due.length} scheduled messages sent`,
      );
    };
    deliver();
    const timer = setInterval(deliver, 15000);
    return () => clearInterval(timer);
    // live.send and allChats change often; the list length is enough to retry once chats load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, scheduled, allChats.length]);
  // BB-07: log out = forget everything saved on this device and start fresh.
  const logOut = async () => {
    if (LIVE) {
      await disablePush().catch(() => {});
      await live.signOut().catch(() => {});
    }
    clearSaved();
    if (onReset) onReset();
    else window.location.reload();
  };
  // Live mode: delete the account for good (photos and voice notes first), then start fresh.
  const deleteAccount = async () => {
    if (busy) return;
    (setBusy(true), setFormError(""));
    try {
      await disablePush().catch(() => {});
      await live.deleteAccount();
    } catch (e) {
      setFormError(friendlyError(e));
      setBusy(false);
      return;
    }
    clearSaved();
    if (onReset) onReset();
    else window.location.reload();
  };
  let showToast = (m) => setToast(m),
    verifyOtp = async () => {
      if (LIVE) {
        // Live mode: the server checks the SMS code.
        if (busy) return;
        if (otp.join("").length !== 6) {
          setFormError("Enter all 6 digits.");
          return;
        }
        (setBusy(true), setFormError(""));
        try {
          const p = await live.verifyCode(phoneInfo.e164, otp.join(""));
          setScreen(p?.name ? "app" : "profile");
        } catch (e) {
          setFormError(friendlyError(e));
          (setOtpError(true), setTimeout(() => setOtpError(false), 500));
        } finally {
          setBusy(false);
        }
        return;
      }
      if (otp.join("") === "123456") {
        setProfile((p) => ({ ...p, phone: phoneInfo.e164 }));
        setScreen("profile");
      } else (setOtpError(true), setTimeout(() => setOtpError(false), 500));
    },
    // BB-17: put several digits (paste or SMS autofill) into the boxes, starting at box `start`.
    fillOtp = (start, digits) => {
      const next = [...otp];
      let i = start;
      for (const d of digits) {
        if (i > 5) break;
        next[i++] = d;
      }
      setOtp(next);
      otpRefs.current[Math.min(i, 5)]?.focus();
    },
    sendMessage = (m, C = "text", T = {}) => {
      if (!m.trim() && C === "text") return;
      track("message_sent", { kind: C });
      if (LIVE) {
        // Live mode: shown at once as "sending", then delivered to the other people in the chat.
        if (!activeChat) return;
        live.send(activeChat.id, { kind: C, text: m, ...T });
        (setDraft(""), setShowAttach(false), setShowEmoji(false));
        return;
      }
      let F = {
        id: Date.now(),
        from: "me",
        text: m,
        kind: C,
        ...T,
        at: Date.now(),
      };
      (setChats((R) =>
        R.map((ne) =>
          ne.id === activeChatId
            ? {
                ...ne,
                messages: [...ne.messages, F],
                last: m || T.poll?.q || "New message",
                at: F.at,
                time: undefined,
              }
            : ne,
        ),
      ),
        setDraft(""),
        setShowAttach(false),
        setShowEmoji(false),
        setIsTyping(true),
        setTimeout(() => {
          setIsTyping(false);
          const chatName = activeChat.name;
          let R = {
            id: Date.now() + 1,
            from: "them",
            text: AUTO_REPLIES[Math.floor(Math.random() * AUTO_REPLIES.length)],
            at: Date.now(),
          };
          setChats((ne) =>
            ne.map((ie) =>
              ie.id === activeChatId
                ? {
                    ...ie,
                    messages: [...ie.messages, R],
                    last: R.text,
                    at: R.at,
                    time: undefined,
                  }
                : ie,
            ),
          );
          // BB-18: a reply that arrives while BBchat is in the background shows a notification.
          if (notificationsOn && document.hidden)
            showNotice(chatName, R.text, `chat-${activeChatId}`);
        }, 1400));
    },
    // Live mode: send a photo picked from the device (or taken with the camera on a phone).
    sendPhotoFile = (file) => {
      if (!file) return;
      if (!file.type.startsWith("image/") || !mediaTypeAllowed(file.type))
        return showToast("Send a JPEG, PNG or WebP photo");
      if (file.size > MEDIA_MAX_BYTES)
        return showToast("Photos can be up to 10 MB");
      sendMessage("📷 Photo", "image", {
        file,
        localUrl: URL.createObjectURL(file),
      });
    },
    // Live mode: tap the mic to start a voice note, tap again to send it.
    toggleVoiceNote = async () => {
      if (recording) {
        const rec = recording;
        setRecording(null);
        const { blob, durationMs } = await rec.stop();
        if (durationMs < 700 || !blob.size)
          return showToast(
            "Too short. Tap the mic, talk, then tap again to send.",
          );
        if (blob.size > MEDIA_MAX_BYTES)
          return showToast("Voice notes can be up to 10 MB");
        const secs = Math.max(1, Math.round(durationMs / 1000));
        sendMessage(`🎤 Voice message · ${secs}s`, "voice", {
          file: blob,
          localUrl: URL.createObjectURL(blob),
          durationMs,
        });
        return;
      }
      if (!recordingSupported())
        return showToast("This browser can't record voice notes");
      try {
        setRecording(await startRecording());
      } catch {
        showToast("Allow the microphone to record a voice note");
      }
    },
    cancelVoiceNote = () => {
      recording?.cancel();
      setRecording(null);
    },
    votePoll = (m, C) => {
      if (LIVE) return live.vote(m, C);
      (setChats((T) =>
        T.map((F) => ({
          ...F,
          messages: F.messages.map((R) =>
            R.id === m && R.poll
              ? {
                  ...R,
                  poll: {
                    ...R.poll,
                    opts: R.poll.opts.map((ne, ie) =>
                      ie === C
                        ? {
                            ...ne,
                            votes: ne.votes + 1,
                          }
                        : ne,
                    ),
                  },
                }
              : R,
          ),
        })),
      ),
        showToast("Vote counted"));
    },
    visibleChats = allChats.filter(
      (m) =>
        (filter === "All" ||
          (filter === "Unread" && m.unread > 0) ||
          (filter === "Favourites" && m.fav) ||
          (filter === "Groups" && m.group)) &&
        m.name.toLowerCase().includes(search.toLowerCase()),
    ),
    playMove = (m) => {
      if (board[m] || gameResult) return;
      let C = [...board];
      C[m] = "X";
      let T = (R) => {
          let ne = [
            [0, 1, 2],
            [3, 4, 5],
            [6, 7, 8],
            [0, 3, 6],
            [1, 4, 7],
            [2, 5, 8],
            [0, 4, 8],
            [2, 4, 6],
          ];
          for (let ie of ne)
            if (R[ie[0]] && R[ie[0]] === R[ie[1]] && R[ie[1]] === R[ie[2]])
              return R[ie[0]];
          return R.every(Boolean) ? "Draw" : "";
        },
        F = T(C);
      if (!F) {
        let R = C.map((ne, ie) => (ne ? null : ie)).filter((ne) => ne !== null);
        if (R.length)
          ((C[R[Math.floor(Math.random() * R.length)]] = "O"), (F = T(C)));
      }
      (setBoard(C), setGameResult(F));
    },
    openChat = (m) => {
      track("chat_open", {
        chat_type: allChats.find((c) => c.id === m)?.group ? "group" : "direct",
      });
      if (LIVE) {
        (setActiveChatId(m), setTab("chats"), live.openChat(m));
        return;
      }
      (setActiveChatId(m),
        setTab("chats"),
        setChats((C) =>
          C.map((T) =>
            T.id === m
              ? {
                  ...T,
                  unread: 0,
                }
              : T,
          ),
        ));
    },
    // BB-18: the Notifications switch asks the browser for permission when it is turned on.
    toggleNotifications = async () => {
      if (notificationsOn) {
        setNotifications(false);
        disablePush().catch(() => {});
        return showToast("Notifications off");
      }
      const perm = await requestNotify();
      setNotifPerm(perm);
      if (perm === "granted") {
        setNotifications(true);
        showToast("Notifications on");
      } else {
        setNotifications(false);
        showToast(
          perm === "unsupported"
            ? "This browser can’t show notifications"
            : "Notifications are blocked. Allow them in your browser’s site settings.",
        );
      }
    },
    chooseConsent = (v) => {
      (setConsent(v), setConsentState(v));
      showToast(
        v === "granted"
          ? "Thanks — usage counting is on"
          : "Usage counting is off",
      );
    },
    // Live mode: the "New chat" sheet.
    openNewChat = () => {
      (setNewChatPhone(""), setNewGroupTitle(""), setNewGroupPhones(""));
      (setFormError(""), setNewChatMode("person"), setSheet("newchat"));
    },
    startChat = async () => {
      const n = normalisePhone(country.c, newChatPhone);
      if (!n.ok) return setFormError(n.error);
      (setBusy(true), setFormError(""));
      try {
        const chatId = await live.startDirect(n.e164);
        setSheet("");
        openChat(chatId);
      } catch (e) {
        setFormError(friendlyError(e));
      } finally {
        setBusy(false);
      }
    },
    startGroup = async () => {
      if (!newGroupTitle.trim()) return setFormError("Give the group a name.");
      const lines = newGroupPhones
        .split(/[\n,;]+/)
        .map((x) => x.trim())
        .filter(Boolean);
      const parsed = lines.map((x) => normalisePhone(country.c, x));
      const bad = lines.filter((_, i) => !parsed[i].ok);
      if (bad.length)
        return setFormError(`Check these numbers: ${bad.join(", ")}`);
      (setBusy(true), setFormError(""));
      try {
        const { chatId, missing } = await live.createGroup(
          newGroupTitle.trim(),
          parsed.map((x) => x.e164),
        );
        setSheet("");
        openChat(chatId);
        if (missing.length)
          showToast(`Not on BBchat yet: ${missing.join(", ")}`);
      } catch (e) {
        setFormError(friendlyError(e));
      } finally {
        setBusy(false);
      }
    },
    openLockSheet = () => {
      (setPinInput(""), setPinInput2(""), setPinError(""), setSheet("lock"));
    },
    turnOnLock = async () => {
      if (!lockSupported())
        return setPinError("Chat lock needs a secure (https) connection.");
      if (!isPin(pinInput)) return setPinError("Choose 4 digits.");
      if (pinInput !== pinInput2)
        return setPinError("The two PINs don’t match.");
      setLock(await makeLock(pinInput));
      (setChatLock(true), setSheet(""), showToast("Chat lock on"));
    },
    turnOffLock = async () => {
      if (!(await checkPin(pinInput, lock))) return setPinError("Wrong PIN.");
      (setChatLock(false),
        setLock(null),
        setSheet(""),
        showToast("Chat lock off"));
    },
    unlock = async () => {
      if (Date.now() < pinWaitUntil) return;
      if (await checkPin(pinInput, lock)) {
        (setLocked(false), setPinInput(""), setPinError(""), setPinTries(0));
        return;
      }
      const tries = pinTries + 1;
      (setPinTries(tries), setPinInput(""));
      if (tries >= MAX_TRIES) {
        (setPinWaitUntil(Date.now() + WAIT_MS), setPinTries(0));
        setPinError(
          `Too many wrong PINs. Try again in ${WAIT_MS / 1000} seconds.`,
        );
      } else
        setPinError(
          `Wrong PIN. ${MAX_TRIES - tries} ${MAX_TRIES - tries === 1 ? "try" : "tries"} left.`,
        );
    },
    themeClass = darkMode ? "dark" : "";
  // Live mode: while Notifications is on, keep this browser registered with the server so new
  // messages arrive even when BBchat is closed (push.js, public/sw.js).
  const wantPush =
    LIVE && live.status === "signedIn" && notificationsOn && pushAvailable();
  React.useEffect(() => {
    let alive = true;
    if (wantPush)
      enablePush()
        .then((ok) => alive && setPushOn(ok))
        .catch(() => alive && setPushOn(false));
    else setPushOn(false);
    return () => {
      alive = false;
    };
  }, [wantPush, live.me]);
  // A tapped notification opens its chat.
  React.useEffect(() => {
    if (new URLSearchParams(window.location.search).has("chat"))
      window.history.replaceState(null, "", window.location.pathname);
    const onMessage = (e) => {
      if (e.data?.type === "open-chat" && e.data.chat)
        setChatToOpen(String(e.data.chat));
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () =>
      navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);
  React.useEffect(() => {
    if (!chatToOpen || screen !== "app") return;
    const chat = allChats.find((c) => String(c.id) === chatToOpen);
    if (!chat) return; // the chat list is still loading
    setChatToOpen(null);
    openChat(chat.id);
    // openChat is a new function every render; the chat id and the list are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatToOpen, screen, allChats]);
  if (screen === "splash")
    return (
      <div className="relative min-h-[100dvh] bg-[#0a1931] text-white grid place-items-center p-6 overflow-x-clip safe-pad">
        <div className="relative text-center">
          <div className="mx-auto w-fit">
            <Logo size={96} />
          </div>
          <p
            className="text-white/70 mt-2 font-bold"
            style={{
              fontSize: 11,
            }}
          >
            Original BENBAX Logo
          </p>
          <h1
            className="font-display font-extrabold mt-3 tracking-tight leading-none"
            style={{
              fontSize: 42,
            }}
          >
            BBchat
          </h1>
          <p className="text-white/80 mt-3 font-bold">
            Chat • Call • Connect • Ghana 🇬🇭
          </p>
          <span className="inline-flex items-center gap-1.5 mt-4 bg-[#f2b705] text-[#0a1931] text-[11px] font-extrabold tracking-widest px-3.5 py-1.5 rounded-full shadow-lg">
            <span className="w-2 h-2 rounded-full bg-[#075E54]" />
            BENBAX ORIGINAL LOGO
          </span>
          <p className="text-white/60 mt-3 text-sm">
            by BENBAX • Katamanso • Apolonia • Tema
          </p>
          <div className="flex items-center gap-3 w-64 max-w-full mx-auto mt-8">
            <span className="grid shrink-0">
              <Logo size={24} spin={true} header={true} />
            </span>
            <div className="flex-1 h-2 bg-white/15 rounded-full overflow-hidden">
              <div className="h-full bg-[#25D366] loadbar rounded-full" />
            </div>
          </div>
          <p className="text-xs text-white/50 mt-4">Loading BBchat demo…</p>
        </div>
      </div>
    );
  if (screen === "welcome")
    return PageShell({
      children: (
        <div className="min-h-[100dvh] grid lg:grid-cols-2 bg-[#0a1931] text-white overflow-x-clip">
          <div className="p-6 sm:p-10 flex flex-col justify-between">
            <div className="flex justify-between items-start">
              <span className="text-xs bg-white/10 px-3 py-1.5 rounded-full">
                Ghana • Tema
              </span>
              <span className="text-xs bg-[#f2b705] text-[#0a1931] px-3 py-1.5 rounded-full font-extrabold">
                BENBAX ORIGINAL
              </span>
            </div>
            <div className="py-8 text-center sm:text-left">
              <div className="relative mx-auto sm:mx-0 w-fit">
                <Logo size={96} />
              </div>
              <p
                className="text-white/70 font-bold mt-2"
                style={{
                  fontSize: 11,
                }}
              >
                Original BENBAX Logo
              </p>
              <p className="text-[#25D366] font-bold tracking-widest text-xs mt-6">
                WELCOME TO BBCHAT
              </p>
              <h2 className="font-display text-2xl font-extrabold mt-2">
                Welcome to BBchat
              </h2>
              <p className="text-white/70 text-sm mt-1">
                Powered by BENBAX • Original Logo
              </p>
              <h1 className="font-display text-5xl sm:text-6xl font-extrabold leading-[0.95] mt-4">
                Chat closer.
                <br />
                <span className="text-[#25D366]">Build bigger.</span>
              </h1>
              <p className="text-white/70 mt-5 max-w-md leading-relaxed mx-auto sm:mx-0">
                Messaging, payments, business catalogues and community — made
                for BENBAX in Katamanso, Apolonia and Tema.
              </p>
              <div className="flex flex-wrap justify-center sm:justify-start gap-2 mt-6">
                {[
                  "Payments (demo)",
                  "Polls",
                  "Games",
                  "Translate",
                  "Stickers",
                ].map((m) => (
                  <span
                    className="bg-white/10 border border-white/10 px-3 py-1.5 rounded-full text-xs"
                    key={m}
                  >
                    {m}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <button
                onClick={() => setScreen("phone")}
                className="w-full bg-[#25D366] text-[#0a1931] font-extrabold py-4 rounded-2xl hover:bg-white transition"
              >
                Agree and Continue →
              </button>
              <p className="text-[11px] text-white/60 text-center mt-3">
                {LIVE
                  ? "By continuing you agree to BBchat’s "
                  : "This is a local preview. By continuing you agree to BBchat’s "}
                <a
                  href="/terms"
                  target="_blank"
                  rel="noopener"
                  className="underline"
                >
                  Terms of use
                </a>{" "}
                and{" "}
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noopener"
                  className="underline"
                >
                  Privacy policy
                </a>
                .
              </p>
            </div>
          </div>
          <div className="hidden lg:block relative bg-[#075E54] overflow-hidden">
            <div className="absolute inset-0 opacity-20 doodle" />
            <div className="relative p-10 h-full flex flex-col justify-end">
              <div className="bg-white text-[#0a1931] rounded-3xl rounded-bl-md p-4 max-w-sm shadow-2xl">
                <b>BENBAX Ventures</b>
                <p className="text-sm text-slate-600 mt-1">
                  Welcome to BBchat. Your Tema community is already here.
                </p>
              </div>
              <div className="bg-[#d9fdd3] text-[#0a1931] rounded-3xl rounded-br-md p-4 max-w-sm ml-auto mt-3 shadow-xl">
                <b>You</b>
                <p className="text-sm">Ready to build 🚀</p>
              </div>
              <p className="text-white/70 text-sm mt-8">
                benbaxco.com • benbaxventures.com
              </p>
            </div>
          </div>
        </div>
      ),
    });
  if (screen === "phone")
    return PageShell({
      children: (
        <div className="min-h-[100dvh] bg-[var(--surface)] p-5 sm:p-8 max-w-xl mx-auto">
          <button
            onClick={() => setScreen("welcome")}
            className="text-sm font-bold text-[#128C7E]"
          >
            ← Back
          </button>
          <div className="mt-6 flex flex-col items-center text-center">
            <Logo size={32} />
            <p
              className="font-bold text-[var(--muted)] mt-2"
              style={{
                fontSize: 10,
              }}
            >
              Original BENBAX Logo
            </p>
            <p className="font-display text-2xl font-extrabold mt-3 leading-none">
              BBchat
            </p>
            <p className="text-xs font-bold text-[var(--muted)] tracking-widest mt-1">
              by BENBAX
            </p>
            <h1 className="font-display text-3xl font-extrabold mt-4">
              Enter your number
            </h1>
            <p className="text-sm text-[var(--muted)]">
              {LIVE
                ? "We’ll text you a 6-digit code."
                : "BBchat will send a 6-digit demo code."}
            </p>
          </div>
          <div className="mt-8 bg-[var(--card)] border border-[var(--line)] rounded-3xl p-5 shadow-sm">
            <label className="text-xs font-bold text-[var(--muted)]">
              COUNTRY
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-2">
              {COUNTRIES.map((m) => (
                <button
                  onClick={() => setCountry(m)}
                  className={`p-3 rounded-2xl border text-left ${country.c === m.c ? "bg-[#075E54] text-white border-[#075E54]" : "bg-[var(--surface)] border-[var(--line)]"}`}
                  key={m.c}
                >
                  <div className="text-xl">{m.f}</div>
                  <div className="text-xs font-bold">{m.n}</div>
                  <div className="text-xs opacity-70">{m.c}</div>
                </button>
              ))}
            </div>
            <label
              htmlFor="phone-number"
              className="block text-xs font-bold text-[var(--muted)] mt-6"
            >
              PHONE NUMBER
            </label>
            <div className="flex mt-2 border border-[var(--line)] rounded-2xl overflow-hidden bg-[var(--surface)]">
              <span className="px-4 grid place-items-center font-bold bg-[#0a1931] text-white">
                {country.c}
              </span>
              <input
                id="phone-number"
                type="tel"
                autoComplete="tel-national"
                value={phone}
                onChange={(m) => {
                  setPhone(m.target.value.replace(/[^0-9]/g, ""));
                  setPhoneError("");
                }}
                inputMode="numeric"
                placeholder={PHONE_RULES[country.c]?.example ?? "24 123 4567"}
                className="flex-1 min-w-0 px-4 py-4 bg-transparent outline-none font-bold"
              />
            </div>
            {phoneError ? (
              <p role="alert" className="text-red-500 text-sm mt-2">
                {phoneError}
              </p>
            ) : (
              phoneInfo.ok && (
                <p className="text-xs text-[var(--muted)] mt-2">
                  {"We’ll verify "}
                  <b>{phoneInfo.display}</b>
                </p>
              )
            )}
            <button
              disabled={busy}
              onClick={async () => {
                if (!phoneInfo.ok) {
                  setPhoneError(phoneInfo.error);
                  return;
                }
                if (LIVE) {
                  // Live mode: the server texts a real code to this number.
                  setBusy(true);
                  try {
                    await live.sendCode(phoneInfo.e164);
                  } catch (e) {
                    setPhoneError(friendlyError(e));
                    return;
                  } finally {
                    setBusy(false);
                  }
                }
                (setOtp(["", "", "", "", "", ""]), setFormError(""));
                (setResendSeconds(30), setCanResend(false), setScreen("otp"));
              }}
              className="w-full mt-5 bg-[#25D366] text-[#0a1931] font-extrabold py-4 rounded-2xl disabled:opacity-60"
            >
              {busy ? "Sending code…" : "Next →"}
            </button>
            {!LIVE && (
              <button
                onClick={() => setShowQr(!showQr)}
                className="w-full mt-3 border border-[var(--line)] py-3 rounded-2xl font-bold flex items-center justify-center gap-2"
              >
                <QrCodeIcon size={18} /> {showQr ? "Hide QR" : "Use QR instead"}
              </button>
            )}
            {showQr && (
              <div className="mt-4 bg-white p-4 rounded-2xl text-center border">
                <div className="mx-auto w-40 h-40 grid grid-cols-5 gap-1">
                  {Array.from({
                    length: 25,
                  }).map((m, C) => (
                    <span
                      className={
                        C % 3 === 0 || C === 12
                          ? "bg-[#0a1931]"
                          : "bg-[#e5e7eb]"
                      }
                      key={C}
                    />
                  ))}
                </div>
                <p className="text-xs text-slate-500 mt-3 font-bold">
                  BBchat Web • Scan in the app preview
                </p>
                <p className="text-[11px] text-slate-400">
                  QR placeholder for this demo
                </p>
              </div>
            )}
          </div>
          {!LIVE && (
            <p className="text-center text-xs text-[var(--muted)] mt-4">
              {"Demo OTP is "}
              <b>123456</b>
            </p>
          )}
        </div>
      ),
    });
  if (screen === "otp")
    return PageShell({
      children: (
        <div className="min-h-[100dvh] bg-[var(--surface)] p-5 max-w-xl mx-auto">
          <button
            onClick={() => setScreen("phone")}
            className="text-sm font-bold text-[#128C7E]"
          >
            ← Change number
          </button>
          <div className="mt-8">
            <LogoSmall size={24} />
            <p
              className="font-bold text-[var(--muted)] mt-2"
              style={{
                fontSize: 10,
              }}
            >
              Original BENBAX Logo
            </p>
            <h1 className="font-display text-3xl font-extrabold mt-5">
              {"Verify "}
              {phoneInfo.display}
            </h1>
            <p className="text-sm text-[var(--muted)] mt-1">
              {LIVE
                ? "Enter the 6-digit code we sent by SMS."
                : "Enter the 6-digit code sent in this demo."}
            </p>
            <div
              role="group"
              aria-label="6-digit code"
              className={`flex gap-2 sm:gap-3 mt-8 ${otpError ? "shake" : ""}`}
            >
              {otp.map((m, C) => (
                <input
                  ref={(T) => {
                    otpRefs.current[C] = T;
                  }}
                  value={m}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  // BB-17: the first box accepts the phone's SMS code suggestion (iOS and Android).
                  autoComplete={C === 0 ? "one-time-code" : "off"}
                  aria-label={`Digit ${C + 1} of 6`}
                  onPaste={(T) => {
                    // BB-17: pasting "123456" (or "Your code is 123 456") fills all six boxes.
                    const digits = otpDigits(T.clipboardData.getData("text"));
                    if (!digits.length) return;
                    T.preventDefault();
                    fillOtp(digits.length === 6 ? 0 : C, digits);
                  }}
                  onChange={(T) => {
                    const F = T.target.value.replace(/[^0-9]/g, "");
                    setFormError("");
                    if (F.length > 1) {
                      // Typed over a filled box: keep the new digit. Autofill: spread the code.
                      if (F.length === 2 && otp[C]) {
                        const R = [...otp];
                        R[C] = F[0] === otp[C] ? F[1] : F[0];
                        setOtp(R);
                        if (C < 5) otpRefs.current[C + 1]?.focus();
                      } else fillOtp(F.length >= 6 ? 0 : C, otpDigits(F));
                      return;
                    }
                    const R = [...otp];
                    R[C] = F;
                    setOtp(R);
                    if (F && C < 5) otpRefs.current[C + 1]?.focus();
                  }}
                  onKeyDown={(T) => {
                    if (T.key === "Backspace" && !otp[C] && C > 0)
                      otpRefs.current[C - 1]?.focus();
                    if (T.key === "Enter") verifyOtp();
                  }}
                  className={`w-full h-14 sm:h-16 text-center text-2xl font-extrabold rounded-2xl border-2 bg-[var(--card)] outline-none ${otpError ? "border-red-500" : "border-[var(--line)] focus:border-[#25D366]"}`}
                  key={C}
                />
              ))}
            </div>
            {LIVE
              ? formError && (
                  <p
                    role="alert"
                    className="text-red-500 text-sm mt-3 font-bold"
                  >
                    {formError}
                  </p>
                )
              : otpError && (
                  <p className="text-red-500 text-sm mt-3 font-bold">
                    That code didn’t match. Try 123456.
                  </p>
                )}
            <button
              onClick={verifyOtp}
              disabled={busy}
              className="w-full mt-6 bg-[#25D366] text-[#0a1931] font-extrabold py-4 rounded-2xl disabled:opacity-60"
            >
              {busy ? "Checking…" : "Verify"}
            </button>
            <button
              disabled={!canResend}
              onClick={() => {
                (setResendSeconds(30), setCanResend(false));
                if (LIVE)
                  live
                    .sendCode(phoneInfo.e164)
                    .then(() => setFormError("A new code is on its way."))
                    .catch((e) => setFormError(friendlyError(e)));
                else showToast("Demo code resent: 123456");
              }}
              className="w-full mt-3 font-bold py-3 disabled:opacity-50"
            >
              {canResend
                ? "Resend code"
                : "Resend in 00:" + String(resendSeconds).padStart(2, "0")}
            </button>
            {!LIVE && (
              <div className="bg-[#d9fdd3] text-[#0a1931] p-4 rounded-2xl mt-6 text-sm">
                <b>Demo hint:</b>
                {" Use "}
                <b>123456</b>
                {" to continue."}
              </div>
            )}
          </div>
        </div>
      ),
    });
  if (screen === "profile")
    return PageShell({
      children: (
        <div className="min-h-[100dvh] bg-[var(--surface)] p-5 max-w-xl mx-auto">
          <div className="mt-6">
            <h1 className="font-display text-3xl font-extrabold">
              Profile setup
            </h1>
            <p className="text-sm text-[var(--muted)]">
              How should Tema see you on BBchat?
            </p>
            <div className="flex items-center gap-4 mt-7">
              <div
                className="w-24 h-24 rounded-full grid place-items-center text-white text-3xl font-display font-bold"
                style={{
                  background: profile.color,
                }}
              >
                {profile.name ? profile.name.slice(0, 2).toUpperCase() : "BB"}
              </div>
              <div>
                <p className="font-bold">Choose avatar colour</p>
                <div className="flex gap-2 mt-2">
                  {[
                    "#075E54",
                    "#0a1931",
                    "#d97706",
                    "#db2777",
                    "#7c3aed",
                    "#0891b2",
                  ].map((m) => (
                    <button
                      onClick={() =>
                        setProfile({
                          ...profile,
                          color: m,
                        })
                      }
                      className="w-9 h-9 rounded-full border-4"
                      style={{
                        background: m,
                        borderColor:
                          profile.color === m ? "#25D366" : "transparent",
                      }}
                      aria-label={`Avatar colour ${m}`}
                      key={m}
                    />
                  ))}
                </div>
              </div>
            </div>
            <label className="block text-xs font-bold text-[var(--muted)] mt-7">
              YOUR NAME
            </label>
            <input
              value={profile.name}
              onChange={(m) =>
                setProfile({
                  ...profile,
                  name: m.target.value,
                })
              }
              placeholder="e.g. BENBAX"
              className="w-full mt-2 px-4 py-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] outline-none font-bold"
            />
            <label className="block text-xs font-bold text-[var(--muted)] mt-5">
              ABOUT
            </label>
            <input
              value={profile.about}
              onChange={(m) =>
                setProfile({
                  ...profile,
                  about: m.target.value,
                })
              }
              className="w-full mt-2 px-4 py-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] outline-none"
            />
            {formError && (
              <p role="alert" className="text-red-500 text-sm mt-3 font-bold">
                {formError}
              </p>
            )}
            <button
              disabled={!profile.name.trim() || busy}
              onClick={async () => {
                const isNew = LIVE
                  ? !live.profile?.name
                  : !savedState?.signedIn;
                if (LIVE) {
                  // Live mode: save the name, about and colour on the server.
                  (setBusy(true), setFormError(""));
                  try {
                    await live.saveProfile(profile);
                  } catch (e) {
                    setFormError(friendlyError(e));
                    return;
                  } finally {
                    setBusy(false);
                  }
                }
                if (isNew && !newUserTracked.current) {
                  newUserTracked.current = true;
                  track("new_user");
                }
                setScreen("app");
              }}
              className="w-full mt-6 bg-[#25D366] text-[#0a1931] font-extrabold py-4 rounded-2xl disabled:opacity-40"
            >
              {busy ? "Saving…" : "Done → Enter BBchat"}
            </button>
          </div>
        </div>
      ),
    });
  // BB-18: chat lock screen. Nothing of the chats is rendered until the right PIN is entered.
  if (chatLock && lock && locked)
    return PageShell({
      children: (
        <div className="min-h-[100dvh] bg-[#0a1931] text-white grid place-items-center p-6">
          <form
            className="w-full max-w-xs text-center"
            onSubmit={(e) => {
              e.preventDefault();
              unlock();
            }}
          >
            <div className="mx-auto w-fit">
              <Logo size={64} />
            </div>
            <h1 className="font-display text-2xl font-extrabold mt-5">
              BBchat is locked
            </h1>
            <p className="text-white/70 text-sm mt-1">
              Enter your 4-digit PIN.
            </p>
            <input
              value={pinInput}
              onChange={(e) => {
                (setPinInput(e.target.value.replace(/[^0-9]/g, "").slice(0, 4)),
                  setPinError(""));
              }}
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              aria-label="PIN"
              placeholder="••••"
              className={`w-full mt-6 p-4 rounded-2xl text-center tracking-[1em] text-2xl font-extrabold text-[#0a1931] outline-none ${pinError ? "shake" : ""}`}
            />
            {pinError && (
              <p role="alert" className="text-[#f2b705] text-sm font-bold mt-3">
                {pinError}
              </p>
            )}
            <button
              type="submit"
              disabled={pinInput.length !== 4 || Date.now() < pinWaitUntil}
              className="w-full mt-5 bg-[#25D366] text-[#0a1931] font-extrabold py-4 rounded-2xl disabled:opacity-40"
            >
              Unlock
            </button>
            <button
              type="button"
              onClick={logOut}
              className="w-full mt-3 text-sm text-white/70 font-bold py-2"
            >
              Forgot PIN? Log out (clears this device)
            </button>
          </form>
        </div>
      ),
    });
  return (
    <div className={themeClass}>
      {PageShell({
        children: (
          <div className="min-h-[100dvh] bg-[#0a1931] lg:p-3">
            <div className="max-w-[1480px] mx-auto bg-[var(--surface)] lg:rounded-[24px] overflow-hidden shadow-2xl flex flex-col h-[100dvh] lg:h-[calc(100dvh-24px)]">
              <div className="bg-[#075E54] text-white px-3 sm:px-4 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full live-dot ${!LIVE || live.connection === "online" ? "bg-[#25D366]" : "bg-[#f2b705]"}`}
                  />
                  <b>
                    {!LIVE
                      ? "Demo mode • local only"
                      : live.connection === "online"
                        ? "Connected"
                        : live.connection === "offline"
                          ? "Offline • will catch up"
                          : "Connecting…"}
                  </b>
                  <span className="hidden sm:inline opacity-70">
                    • Katamanso • Apolonia • Tema
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setShowPlugins(true)}
                    className="bg-white/15 px-2.5 py-1.5 rounded-full font-bold flex items-center gap-1"
                  >
                    <SparklesIcon size={13} />
                    {" Plugins"}
                  </button>
                  <button
                    onClick={logOut}
                    className="flex items-center gap-1 font-bold"
                  >
                    <LogOutIcon size={14} />
                    {" Logout"}
                  </button>
                </div>
              </div>
              <div className="flex flex-1 min-h-0">
                <aside
                  className={`w-full lg:w-[32%] xl:w-[30%] shrink-0 border-r border-[var(--line)] bg-[var(--card)] flex-col min-h-0 ${tab === "chats" && activeChatId ? "hidden lg:flex" : "flex"} ${tab !== "chats" ? "hidden lg:flex" : ""}`}
                >
                  <div className="relative overflow-hidden px-3 py-2.5 flex items-center justify-between bg-[#0a1931] text-white">
                    <div className="relative flex items-center gap-2">
                      <Logo size={24} header={true} />
                      <div>
                        <p className="font-display font-extrabold leading-none text-lg">
                          BBchat
                        </p>
                        <p className="text-[10px] text-white/60">by BENBAX</p>
                      </div>
                    </div>
                    <div className="relative flex gap-1">
                      <button
                        onClick={() => setSheet("addstatus")}
                        className="p-2 rounded-full hover:bg-white/10"
                        aria-label="Add status"
                      >
                        <PlusIcon />
                      </button>
                      <button
                        onClick={() => setShowPlugins(true)}
                        className="p-2 rounded-full hover:bg-white/10"
                        aria-label="Plugins"
                      >
                        <SparklesIcon />
                      </button>
                      <button
                        onClick={() => setMenuOpen(!menuOpen)}
                        className="p-2 rounded-full hover:bg-white/10"
                        aria-label="Menu"
                      >
                        <EllipsisVerticalIcon />
                      </button>
                    </div>
                  </div>
                  {menuOpen && (
                    <div className="mx-3 mt-2 bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-2 text-sm pop">
                      <button
                        onClick={() => {
                          (setSheet("profile"), setMenuOpen(false));
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--card)]"
                      >
                        My profile
                      </button>
                      <button
                        onClick={() => {
                          (setTab("settings"), setMenuOpen(false));
                        }}
                        className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--card)]"
                      >
                        Settings
                      </button>
                      <button
                        onClick={logOut}
                        className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[var(--card)] text-red-500"
                      >
                        Log out
                      </button>
                    </div>
                  )}
                  <div className="p-3">
                    <div className="flex gap-2">
                      <div className="flex-1 min-w-0 flex items-center gap-2 bg-[var(--surface)] rounded-2xl px-3 py-2.5">
                        <SearchIcon size={18} className="text-[var(--muted)]" />
                        <input
                          value={search}
                          onChange={(m) => setSearch(m.target.value)}
                          placeholder={
                            LIVE ? "Search chats" : "Search or start new chat"
                          }
                          aria-label="Search chats"
                          className="bg-transparent outline-none w-full text-sm"
                        />
                      </div>
                      {LIVE && (
                        <button
                          onClick={openNewChat}
                          className="shrink-0 px-3 rounded-2xl bg-[#25D366] text-[#0a1931] font-extrabold text-sm flex items-center gap-1"
                        >
                          <PlusIcon size={18} /> New chat
                        </button>
                      )}
                    </div>
                    <div className="flex gap-2 mt-3 overflow-x-auto no-scrollbar">
                      {["All", "Unread", "Favourites", "Groups"].map((m) => (
                        <button
                          onClick={() => setFilter(m)}
                          className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap ${filter === m ? "bg-[#25D366] text-[#0a1931]" : "bg-[var(--surface)]"}`}
                          key={m}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto px-2 pb-4">
                    {visibleChats.map((m) => (
                      <button
                        onClick={() => openChat(m.id)}
                        className={`w-full flex items-center gap-3 p-3 rounded-2xl text-left ${activeChatId === m.id ? "bg-[#e8f6ee] dark:bg-[#16241f]" : ""}`}
                        key={m.id}
                      >
                        <Avatar chat={m} />
                        <span className="flex-1 min-w-0">
                          <span className="flex justify-between gap-2">
                            <b className="truncate text-sm">{m.name}</b>
                            <small
                              className={
                                m.unread
                                  ? "text-[#128C7E] font-bold"
                                  : "text-[var(--muted)]"
                              }
                            >
                              {m.at ? formatChatTime(m.at) : m.time}
                            </small>
                          </span>
                          <span className="flex justify-between gap-2 mt-0.5">
                            <span className="text-xs text-[var(--muted)] truncate">
                              {m.last}
                            </span>
                            {m.unread > 0 && (
                              <span className="bg-[#25D366] text-[#0a1931] text-[10px] font-extrabold min-w-[20px] h-5 grid place-items-center rounded-full px-1">
                                {m.unread}
                              </span>
                            )}
                          </span>
                        </span>
                      </button>
                    ))}
                    {visibleChats.length === 0 && (
                      <p className="text-center text-sm text-[var(--muted)] py-10 px-4">
                        {LIVE && allChats.length === 0
                          ? "No chats yet. Tap New chat and enter a friend’s phone number."
                          : "No chats in this view."}
                      </p>
                    )}
                  </div>
                  <div className="hidden lg:block px-4 py-3 border-t border-[var(--line)] text-xs text-[var(--muted)]">
                    benbaxco.com • benbaxventures.com • Tema, Ghana
                  </div>
                </aside>
                <main className="flex-1 min-w-0 flex-col min-h-0 hidden lg:flex">
                  {tab === "chats"
                    ? ChatPane({})
                    : tab === "settings"
                      ? SettingsTab({})
                      : tab === "status"
                        ? StatusTab({})
                        : tab === "calls"
                          ? CallsTab({})
                          : tab === "channels"
                            ? ChannelsTab({})
                            : CommunitiesTab({})}
                </main>
                <div className="flex-1 lg:hidden min-w-0 flex flex-col min-h-0">
                  {tab === "chats"
                    ? activeChatId
                      ? ChatPane({
                          mobile: true,
                        })
                      : null
                    : tab === "settings"
                      ? SettingsTab({})
                      : tab === "status"
                        ? StatusTab({})
                        : tab === "calls"
                          ? CallsTab({})
                          : tab === "channels"
                            ? ChannelsTab({})
                            : CommunitiesTab({})}
                </div>
              </div>
              <nav className="lg:hidden bg-[var(--card)] border-t border-[var(--line)] grid grid-cols-5 pt-2 px-1 text-[10px] font-bold safe-bottom-nav">
                {[
                  ["chats", "Chats", MessageSquareIcon],
                  ["status", "Status", UsersIcon],
                  ["calls", "Calls", PhoneCallIcon],
                  ["channels", "Channels", MegaphoneIcon],
                  ["settings", "Settings", SettingsIcon],
                ].map(([m, C, T]) => (
                  <button
                    onClick={() => setTab(m)}
                    className={`flex flex-col items-center gap-1 py-1 ${tab === m ? "text-[#128C7E]" : "text-[var(--muted)]"}`}
                    key={m}
                  >
                    <T size={22} />
                    {C}
                  </button>
                ))}
              </nav>
            </div>
          </div>
        ),
      })}
      {showPlugins && (
        <div
          className="fixed inset-0 z-50 bg-black/50"
          onClick={() => setShowPlugins(false)}
        >
          <div
            className="absolute right-0 top-0 h-full w-full max-w-md bg-[var(--card)] p-5 overflow-y-auto safe-drawer pop"
            onClick={(m) => m.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <div>
                <h2 className="font-display text-2xl font-extrabold">
                  Plugins
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Turn BBchat features on or off.
                </p>
              </div>
              <button
                onClick={() => setShowPlugins(false)}
                className="p-2 rounded-full bg-[var(--surface)]"
              >
                <XIcon />
              </button>
            </div>
            <div className="mt-5 space-y-2">
              {Object.entries(plugins).map(([m, C]) => (
                <div
                  className="flex items-center justify-between p-3 border border-[var(--line)] rounded-2xl"
                  key={m}
                >
                  <span className="font-bold text-sm">{m}</span>
                  <button
                    onClick={() => {
                      (setPlugins({
                        ...plugins,
                        [m]: !C,
                      }),
                        showToast(`${m} ${!C ? "enabled" : "disabled"}`));
                    }}
                    className={`w-12 h-7 rounded-full p-1 transition ${C ? "bg-[#25D366]" : "bg-slate-300"}`}
                  >
                    <span
                      className={`block w-5 h-5 bg-white rounded-full transition ${C ? "translate-x-5" : ""}`}
                    />
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => {
                (setSheet("schedule"), setShowPlugins(false));
              }}
              className="w-full mt-4 bg-[#0a1931] text-white py-3 rounded-2xl font-bold"
            >
              Open Scheduler →
            </button>
          </div>
        </div>
      )}
      {sheet && (
        <div
          className="fixed inset-0 z-50 bg-black/55 grid place-items-end sm:place-items-center p-0 sm:p-4"
          onClick={() => setSheet("")}
        >
          <div
            className="bg-[var(--card)] w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] p-5 safe-bottom-sheet pop"
            onClick={(m) => m.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <h3 className="font-display text-xl font-extrabold">
                {sheet === "poll"
                  ? "Create poll"
                  : sheet === "pay"
                    ? "Send payment — DEMO"
                    : sheet === "location"
                      ? "Share location"
                      : sheet === "gif"
                        ? "GIFs"
                        : sheet === "sticker"
                          ? "Stickers"
                          : sheet === "schedule"
                            ? "Scheduler"
                            : sheet === "game"
                              ? "Tic Tac Toe"
                              : sheet === "translate"
                                ? "Translate"
                                : sheet === "addstatus"
                                  ? "Add status"
                                  : sheet === "call"
                                    ? "Start a call"
                                    : sheet === "lock"
                                      ? "Chat lock"
                                      : sheet === "newchat"
                                        ? "New chat"
                                        : sheet === "deleteaccount"
                                          ? "Delete my account"
                                          : sheet === "chatinfo"
                                            ? reportFor
                                              ? `Report ${reportFor.name}`
                                              : activeChat?.group
                                                ? "Group info"
                                                : "Contact info"
                                            : "My profile"}
              </h3>
              <button
                onClick={() => setSheet("")}
                className="p-2 bg-[var(--surface)] rounded-full"
              >
                <XIcon />
              </button>
            </div>
            {sheet === "chatinfo" && LIVE && activeChat && ChatInfo()}
            {sheet === "deleteaccount" && LIVE && (
              <div className="mt-4">
                <p className="text-sm">
                  This deletes your BBchat account for good: your profile, your
                  messages, your photos and voice notes, your group memberships
                  and your notification settings. People you chatted with keep
                  their own messages. It can’t be undone.
                </p>
                <label
                  htmlFor="delete-confirm"
                  className="block text-xs font-bold text-[var(--muted)] mt-5"
                >
                  TYPE DELETE TO CONFIRM
                </label>
                <input
                  id="delete-confirm"
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="characters"
                  className="w-full mt-1 p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none font-bold"
                />
                {formError && (
                  <p role="alert" className="text-sm text-red-600 mt-2">
                    {formError}
                  </p>
                )}
                <button
                  onClick={deleteAccount}
                  disabled={
                    busy || deleteConfirm.trim().toUpperCase() !== "DELETE"
                  }
                  className="w-full mt-4 bg-red-600 text-white font-bold py-3.5 rounded-2xl disabled:opacity-50"
                >
                  {busy ? "Deleting…" : "Yes, delete my account"}
                </button>
              </div>
            )}
            {sheet === "poll" && (
              <div className="mt-4">
                <label className="text-xs font-bold text-[var(--muted)]">
                  QUESTION
                </label>
                <input
                  aria-label="Poll question"
                  value={pollQuestion}
                  onChange={(m) => setPollQuestion(m.target.value)}
                  className="w-full mt-1 p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none font-bold"
                />
                {pollOptions.map((m, C) => (
                  <input
                    aria-label={`Option ${C + 1}`}
                    value={m}
                    onChange={(T) => {
                      let F = [...pollOptions];
                      ((F[C] = T.target.value), setPollOptions(F));
                    }}
                    className="w-full mt-2 p-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none"
                    key={C}
                  />
                ))}
                <button
                  onClick={() => {
                    (sendMessage(pollQuestion, "poll", {
                      poll: {
                        q: pollQuestion,
                        opts: pollOptions.map((m) => ({
                          label: m,
                          votes: 0,
                        })),
                      },
                    }),
                      setSheet(""));
                  }}
                  className="w-full mt-4 bg-[#25D366] text-[#0a1931] font-extrabold py-3.5 rounded-2xl"
                >
                  {"Send poll to "}
                  {activeChat?.name}
                </button>
              </div>
            )}
            {sheet === "pay" && (
              <div className="mt-4">
                {payStep === "form" ? (
                  <Fragment>
                    <p
                      role="note"
                      style={{
                        background: "#f2b705",
                        color: "#0a1931",
                        fontWeight: 800,
                        fontSize: 12,
                        borderRadius: 16,
                        padding: "8px 12px",
                        marginBottom: 12,
                        textAlign: "center",
                      }}
                    >
                      DEMO ONLY — no money is moved. Never enter your real PIN.
                    </p>
                    <label className="text-xs font-bold text-[var(--muted)]">
                      AMOUNT (GH₵)
                    </label>
                    <input
                      value={payAmount}
                      onChange={(m) =>
                        setPayAmount(m.target.value.replace(/[^0-9.]/g, ""))
                      }
                      inputMode="decimal"
                      className="w-full mt-1 p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-2xl font-extrabold outline-none"
                    />
                    <div className="grid grid-cols-3 gap-2 mt-3">
                      {[
                        "MTN MoMo",
                        "Vodafone Cash",
                        "AirtelTigo",
                        "Binance Pay",
                      ].map((m) => (
                        <button
                          onClick={() => setPayMethod(m)}
                          className={`p-3 rounded-2xl border text-xs font-bold ${payMethod === m ? "bg-[#075E54] text-white" : "bg-[var(--surface)]"}`}
                          key={m}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <label className="block text-xs font-bold text-[var(--muted)] mt-4">
                      DEMO PIN: 1234 (never your real PIN)
                    </label>
                    <input
                      value={payPin}
                      onChange={(m) =>
                        setPayPin(
                          m.target.value.replace(/[^0-9]/g, "").slice(0, 4),
                        )
                      }
                      inputMode="numeric"
                      placeholder="••••"
                      className="w-full mt-1 p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-center tracking-[1em] font-extrabold outline-none"
                    />
                    <button
                      onClick={() => {
                        if (payPin !== "1234") {
                          showToast("PIN is 1234 in this demo");
                          return;
                        }
                        setPayStep("done");
                        track("payment_simulated", { method: payMethod });
                      }}
                      className="w-full mt-4 bg-[#25D366] text-[#0a1931] font-extrabold py-4 rounded-2xl"
                    >
                      {"Demo pay GH₵ "}
                      {payAmount || "0"}
                    </button>
                  </Fragment>
                ) : (
                  <div className="text-center py-4">
                    <div className="w-16 h-16 bg-[#25D366] rounded-full grid place-items-center mx-auto text-2xl">
                      ✓
                    </div>
                    <h4 className="font-display text-2xl font-extrabold mt-3">
                      Demo payment — no money moved
                    </h4>
                    <p className="text-sm text-[var(--muted)]">
                      {"GH₵ "}
                      {payAmount}
                      {" • "}
                      {payMethod}
                      {" • To "}
                      {activeChat?.name}
                    </p>
                    <button
                      onClick={() => {
                        (sendMessage(
                          `DEMO payment (no money moved): GH₵ ${payAmount} via ${payMethod}`,
                          "payment",
                          {
                            amount: payAmount,
                            method: payMethod,
                          },
                        ),
                          setSheet(""),
                          setPayStep("form"),
                          setPayPin(""));
                      }}
                      className="w-full mt-5 bg-[#0a1931] text-white py-3.5 rounded-2xl font-bold"
                    >
                      Share demo receipt in chat
                    </button>
                  </div>
                )}
              </div>
            )}
            {sheet === "location" && (
              <div className="mt-4">
                <div className="h-56 rounded-3xl bg-[#d7ead9] relative overflow-hidden border">
                  <div
                    className="absolute inset-0 opacity-40"
                    style={{
                      backgroundImage:
                        "linear-gradient(#9cc7a2 1px,transparent 1px),linear-gradient(90deg,#9cc7a2 1px,transparent 1px)",
                      backgroundSize: "28px 28px",
                    }}
                  />
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center">
                    <div className="w-12 h-12 bg-red-500 text-white rounded-full rounded-bl-none grid place-items-center text-xl shadow-xl mx-auto">
                      📍
                    </div>
                    <b className="bg-white px-2 py-1 rounded-full text-xs shadow">
                      Katamanso • Apolonia
                    </b>
                  </div>
                  <span className="absolute left-4 top-4 bg-white px-2 py-1 rounded-full text-xs font-bold">
                    Tema, Ghana
                  </span>
                </div>
                <p className="text-sm mt-3">
                  <b>Katamanso — Apolonia, Tema</b>
                  <br />
                  <span className="text-[var(--muted)]">
                    BENBAX location • Live sharing preview
                  </span>
                </p>
                <div className="grid grid-cols-2 gap-2 mt-4">
                  <button
                    onClick={() => {
                      (sendMessage(
                        "\uD83D\uDCCD Location: Katamanso — Apolonia, Tema",
                        "location",
                      ),
                        setSheet(""));
                    }}
                    className="bg-[#25D366] text-[#0a1931] font-extrabold py-3 rounded-2xl"
                  >
                    Share location
                  </button>
                  <button
                    onClick={() => {
                      (sendMessage(
                        "\uD83D\uDCCD Live location shared — Katamanso, Tema (1 hour)",
                        "location",
                      ),
                        setSheet(""));
                    }}
                    className="bg-[#0a1931] text-white font-bold py-3 rounded-2xl"
                  >
                    Share Live • 1 hr
                  </button>
                </div>
              </div>
            )}
            {(sheet === "gif" || sheet === "sticker") && (
              <div className="grid grid-cols-4 gap-3 mt-4">
                {(sheet === "gif" ? EMOJIS : STICKERS).map((m, C) => (
                  <button
                    onClick={() => {
                      (sendMessage(m, sheet), setSheet(""));
                    }}
                    className="aspect-square text-4xl bg-[var(--surface)] rounded-2xl hover:scale-105 transition"
                    key={C}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
            {sheet === "schedule" && (
              <div className="mt-4">
                <label className="text-xs font-bold text-[var(--muted)]">
                  MESSAGE
                </label>
                <input
                  value={scheduleText}
                  onChange={(m) => setScheduleText(m.target.value)}
                  className="w-full mt-1 p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none"
                />
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <input
                    type="date"
                    aria-label="Date"
                    value={scheduleDate}
                    min={toDateInput(Date.now())}
                    onChange={(m) => setScheduleDate(m.target.value)}
                    className="p-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)]"
                  />
                  <input
                    type="time"
                    aria-label="Time"
                    value={scheduleTime}
                    onChange={(m) => setScheduleTime(m.target.value)}
                    className="p-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)]"
                  />
                </div>
                <p className="text-xs text-[var(--muted)] mt-2">
                  {"Sends to "}
                  <b>{activeChat?.name ?? "the open chat"}</b>
                  {" while BBchat is open on this device."}
                </p>
                <button
                  onClick={() => {
                    const at = fromInputs(scheduleDate, scheduleTime);
                    if (!activeChat) return showToast("Open a chat first");
                    if (!scheduleText.trim())
                      return showToast("Type a message first");
                    if (!(at > Date.now()))
                      return showToast("Pick a time in the future");
                    (setScheduled([
                      ...scheduled,
                      {
                        id: Date.now(),
                        at,
                        text: scheduleText,
                        chatId: activeChat.id,
                        chatName: activeChat.name,
                        sent: false,
                      },
                    ]),
                      showToast("Message scheduled"),
                      setSheet(""));
                  }}
                  className="w-full mt-4 bg-[#25D366] text-[#0a1931] font-extrabold py-3.5 rounded-2xl"
                >
                  Schedule message
                </button>
                <div className="mt-4 space-y-2">
                  {[...scheduled]
                    .sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
                    .map((m, C) => (
                      <div
                        className="flex justify-between gap-2 p-3 bg-[var(--surface)] rounded-2xl text-sm"
                        key={m.id ?? C}
                      >
                        <span>
                          <b>{m.text}</b>
                          <br />
                          <small className="text-[var(--muted)]">
                            {m.chatName ? `To ${m.chatName} • ` : ""}
                            {m.at
                              ? `${dayLabel(m.at)} • ${clock(m.at)}`
                              : `${m.d} • ${m.t}`}
                          </small>
                        </span>
                        <span
                          className={`text-xs h-fit px-2 py-1 rounded-full font-bold whitespace-nowrap ${m.sent ? "bg-[var(--card)] text-[var(--muted)]" : "bg-[#e8f6ee] text-[#075E54]"}`}
                        >
                          {m.sent ? "Sent ✓" : "Scheduled"}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
            {sheet === "game" && (
              <div className="mt-4">
                <div className="grid grid-cols-3 gap-2 max-w-[300px] mx-auto">
                  {board.map((m, C) => (
                    <button
                      onClick={() => playMove(C)}
                      className="aspect-square bg-[var(--surface)] rounded-2xl text-3xl font-display font-extrabold"
                      key={C}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <p className="text-center font-bold mt-4">
                  {gameResult
                    ? gameResult === "Draw"
                      ? "It’s a draw!"
                      : `${gameResult} wins!`
                    : "You are X • Tap a square"}
                </p>
                <button
                  onClick={() => {
                    (setBoard(Array(9).fill("")), setGameResult(""));
                  }}
                  className="w-full mt-3 bg-[#0a1931] text-white py-3 rounded-2xl font-bold"
                >
                  Play again
                </button>
                <button
                  onClick={() => {
                    (sendMessage(
                      "\uD83C\uDFAE I just played Tic Tac Toe on BBchat!",
                      "game",
                    ),
                      setSheet(""));
                  }}
                  className="w-full mt-2 border border-[var(--line)] py-3 rounded-2xl font-bold"
                >
                  Send game result to chat
                </button>
              </div>
            )}
            {sheet === "translate" && (
              <div className="mt-4">
                <label className="text-xs font-bold text-[var(--muted)]">
                  ENGLISH
                </label>
                <input
                  value={translatePhrase}
                  onChange={(m) => setTranslatePhrase(m.target.value)}
                  className="w-full mt-1 p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none font-bold"
                />
                <div className="flex gap-2 mt-3">
                  {["Twi", "Ga", "French"].map((m) => (
                    <button
                      onClick={() => setTranslateLang(m)}
                      className={`px-4 py-2 rounded-full font-bold text-sm ${translateLang === m ? "bg-[#075E54] text-white" : "bg-[var(--surface)]"}`}
                      key={m}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <div className="bg-[#e8f6ee] text-[#0a1931] p-4 rounded-2xl mt-4">
                  <small className="font-bold text-[#075E54]">
                    {translateLang}
                  </small>
                  <p className="font-display text-xl font-bold">
                    {TRANSLATIONS[translateLang]?.[translatePhrase] ||
                      `“${translatePhrase}” in ${translateLang} — ask in chat for the local phrasing.`}
                  </p>
                </div>
                <button
                  onClick={() => {
                    (sendMessage(
                      `\uD83C\uDF0D ${translatePhrase} → ${TRANSLATIONS[translateLang]?.[translatePhrase] || translateLang}`,
                      "translate",
                    ),
                      setSheet(""));
                  }}
                  className="w-full mt-4 bg-[#25D366] text-[#0a1931] font-extrabold py-3.5 rounded-2xl"
                >
                  Send translation
                </button>
              </div>
            )}
            {sheet === "addstatus" && (
              <div className="mt-4">
                <textarea
                  value={myStatus}
                  onChange={(m) => setMyStatus(m.target.value)}
                  rows={4}
                  className="w-full p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none font-bold"
                />
                <button
                  onClick={() => {
                    (showToast("Status added"), setSheet(""), setTab("status"));
                  }}
                  className="w-full mt-3 bg-[#25D366] text-[#0a1931] font-extrabold py-3.5 rounded-2xl"
                >
                  Post status
                </button>
              </div>
            )}
            {sheet === "profile" && (
              <div className="mt-4 text-center">
                <div
                  className="w-20 h-20 rounded-full grid place-items-center text-white text-2xl font-bold mx-auto"
                  style={{
                    background: profile.color,
                  }}
                >
                  {profile.name.slice(0, 2).toUpperCase()}
                </div>
                <h4 className="font-display text-xl font-extrabold mt-3">
                  {profile.name}
                </h4>
                <p className="text-sm text-[var(--muted)]">{profile.about}</p>
                <p className="text-sm mt-2 font-bold">
                  {profile.phone ? `${profile.phone} • ` : ""}
                  {"Tema, Ghana"}
                </p>
              </div>
            )}
            {sheet === "newchat" && (
              // Live mode: start a one-to-one chat by phone number, or make a group.
              <form
                className="mt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  newChatMode === "person" ? startChat() : startGroup();
                }}
              >
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ["person", "One person"],
                    ["group", "Group"],
                  ].map(([k, label]) => (
                    <button
                      type="button"
                      key={k}
                      onClick={() => (setNewChatMode(k), setFormError(""))}
                      className={`py-2.5 rounded-2xl font-bold text-sm ${newChatMode === k ? "bg-[#075E54] text-white" : "bg-[var(--surface)]"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {newChatMode === "person" ? (
                  <>
                    <label
                      htmlFor="new-chat-phone"
                      className="block text-xs font-bold text-[var(--muted)] mt-4"
                    >
                      {`THEIR PHONE NUMBER (${country.c})`}
                    </label>
                    <input
                      id="new-chat-phone"
                      type="tel"
                      inputMode="tel"
                      value={newChatPhone}
                      onChange={(e) => (
                        setNewChatPhone(e.target.value),
                        setFormError("")
                      )}
                      placeholder={
                        PHONE_RULES[country.c]?.example ?? "24 123 4567"
                      }
                      className="w-full mt-1 p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none font-bold"
                    />
                  </>
                ) : (
                  <>
                    <label
                      htmlFor="new-group-title"
                      className="block text-xs font-bold text-[var(--muted)] mt-4"
                    >
                      GROUP NAME
                    </label>
                    <input
                      id="new-group-title"
                      value={newGroupTitle}
                      maxLength={80}
                      onChange={(e) => (
                        setNewGroupTitle(e.target.value),
                        setFormError("")
                      )}
                      placeholder="e.g. Tema Traders"
                      className="w-full mt-1 p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none font-bold"
                    />
                    <label
                      htmlFor="new-group-phones"
                      className="block text-xs font-bold text-[var(--muted)] mt-3"
                    >
                      {`MEMBERS' PHONE NUMBERS (${country.c}), ONE PER LINE`}
                    </label>
                    <textarea
                      id="new-group-phones"
                      rows={4}
                      value={newGroupPhones}
                      onChange={(e) => (
                        setNewGroupPhones(e.target.value),
                        setFormError("")
                      )}
                      placeholder={"024 123 4567\n054 765 4321"}
                      className="w-full mt-1 p-3.5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] outline-none"
                    />
                  </>
                )}
                {formError && (
                  <p
                    role="alert"
                    className="text-red-500 text-sm font-bold mt-2"
                  >
                    {formError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full mt-4 bg-[#25D366] text-[#0a1931] font-extrabold py-3.5 rounded-2xl disabled:opacity-60"
                >
                  {busy
                    ? "Please wait…"
                    : newChatMode === "person"
                      ? "Start chat"
                      : "Create group"}
                </button>
              </form>
            )}
            {sheet === "lock" && (
              <form
                className="mt-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  chatLock ? turnOffLock() : turnOnLock();
                }}
              >
                <p className="text-sm text-[var(--muted)]">
                  {chatLock
                    ? "Chat lock is on. BBchat asks for your PIN when it opens and after a minute in the background."
                    : "Choose a 4-digit PIN. BBchat will ask for it when it opens and after a minute in the background. If you forget it, log out (this clears the chats on this device)."}
                </p>
                <input
                  value={pinInput}
                  onChange={(e) => {
                    (setPinInput(
                      e.target.value.replace(/[^0-9]/g, "").slice(0, 4),
                    ),
                      setPinError(""));
                  }}
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={chatLock ? "Current PIN" : "New PIN"}
                  placeholder={chatLock ? "Current PIN" : "New PIN"}
                  className="w-full mt-4 p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-center tracking-[0.5em] font-extrabold outline-none"
                />
                {!chatLock && (
                  <input
                    value={pinInput2}
                    onChange={(e) => {
                      (setPinInput2(
                        e.target.value.replace(/[^0-9]/g, "").slice(0, 4),
                      ),
                        setPinError(""));
                    }}
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label="Repeat PIN"
                    placeholder="Repeat PIN"
                    className="w-full mt-2 p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-center tracking-[0.5em] font-extrabold outline-none"
                  />
                )}
                {pinError && (
                  <p
                    role="alert"
                    className="text-red-500 text-sm font-bold mt-2"
                  >
                    {pinError}
                  </p>
                )}
                <button
                  type="submit"
                  className="w-full mt-4 bg-[#25D366] text-[#0a1931] font-extrabold py-3.5 rounded-2xl"
                >
                  {chatLock ? "Turn off chat lock" : "Turn on chat lock"}
                </button>
                {chatLock && (
                  <button
                    type="button"
                    onClick={() => {
                      (setSheet(""), setPinInput(""), setLocked(true));
                    }}
                    className="w-full mt-2 bg-[#0a1931] text-white py-3.5 rounded-2xl font-bold"
                  >
                    Lock now
                  </button>
                )}
              </form>
            )}
            {sheet === "call" && activeChat && (
              <div className="mt-4 text-center">
                <Avatar chat={activeChat} size={72} />
                <h4 className="font-display text-xl font-extrabold mt-3">
                  {activeChat.name}
                </h4>
                <p className="text-sm text-[var(--muted)]">
                  Voice call preview • BBchat
                </p>
                <button
                  onClick={() => {
                    (setActiveCall(activeChat.name),
                      setSheet(""),
                      showToast(`Calling ${activeChat.name}…`));
                  }}
                  className="w-full mt-5 bg-[#25D366] text-[#0a1931] font-extrabold py-3.5 rounded-2xl"
                >
                  Start call
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {activeCall && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#0a1931] text-white pl-3 pr-2 py-2 rounded-full flex items-center gap-3 shadow-2xl">
          <span className="w-2 h-2 bg-[#25D366] rounded-full live-dot" />{" "}
          <span className="text-sm font-bold">
            {"On call • "}
            {activeCall}
          </span>
          <button
            onClick={() => {
              (setActiveCall(""), showToast("Call ended"));
            }}
            className="bg-red-500 px-3 py-1.5 rounded-full text-xs font-bold"
          >
            End
          </button>
        </div>
      )}
      {toast && (
        <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] bg-[#0a1931] text-white px-4 py-3 rounded-full text-sm font-bold shadow-2xl pop max-w-[92vw] text-center">
          {toast}
        </div>
      )}
    </div>
  );
  function PageShell({ children: children }) {
    return (
      <div className="min-h-[100dvh] bg-[var(--surface)] overflow-x-clip safe-top">
        {children}
        {analyticsAvailable() && consent === null && (
          // BB-15: ask before any analytics is loaded.
          <div
            role="dialog"
            aria-label="Usage statistics"
            className="fixed inset-x-0 bottom-0 z-[70] p-3 safe-bottom-nav"
          >
            <div className="max-w-xl mx-auto bg-[#0a1931] text-white rounded-3xl p-4 shadow-2xl pop">
              <p className="text-sm">
                <b>Help us improve BBchat?</b>
                {
                  " With your OK, Google Analytics counts which screens and features are used. It never sees your messages, name or phone number. You can change this any time in Settings."
                }
              </p>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button
                  onClick={() => chooseConsent("denied")}
                  className="py-2.5 rounded-2xl font-bold bg-white/10"
                >
                  No thanks
                </button>
                <button
                  onClick={() => chooseConsent("granted")}
                  className="py-2.5 rounded-2xl font-extrabold bg-[#25D366] text-[#0a1931]"
                >
                  Allow
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
  function ChatInfo() {
    const chat = activeChat;
    if (reportFor)
      return (
        <div className="mt-4">
          <p className="text-sm text-[var(--muted)]">
            BENBAX reviews every report. {reportFor.name} isn’t told who sent
            it.
          </p>
          <fieldset className="mt-4 space-y-2">
            <legend className="text-xs font-bold text-[var(--muted)]">
              WHAT IS WRONG?
            </legend>
            {REPORT_REASONS.map((r) => (
              <label
                key={r}
                className="flex items-center gap-3 p-3 border border-[var(--line)] rounded-2xl text-sm"
              >
                <input
                  type="radio"
                  name="report-reason"
                  checked={reportReason === r}
                  onChange={() => setReportReason(r)}
                />
                {r}
              </label>
            ))}
          </fieldset>
          <label className="block text-xs font-bold text-[var(--muted)] mt-4">
            MORE DETAIL (OPTIONAL)
            <textarea
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              maxLength={400}
              rows={3}
              className="mt-1 w-full bg-[var(--surface)] rounded-2xl p-3 text-sm font-normal text-[var(--ink)] outline-none"
            />
          </label>
          {!live.blocked.includes(reportFor.id) && (
            <label className="flex items-center gap-3 mt-3 text-sm">
              <input
                type="checkbox"
                checked={reportBlock}
                onChange={(e) => setReportBlock(e.target.checked)}
              />
              Also block {reportFor.name}
            </label>
          )}
          {formError && (
            <p role="alert" className="text-sm text-red-700 mt-3">
              {formError}
            </p>
          )}
          <div className="flex gap-2 mt-5">
            <button
              onClick={() => setReportFor(null)}
              className="flex-1 py-3 rounded-2xl bg-[var(--surface)] font-bold"
            >
              Back
            </button>
            <button
              onClick={sendReport}
              disabled={busy}
              className="flex-1 py-3 rounded-2xl bg-red-700 text-white font-bold disabled:opacity-60"
            >
              {busy ? "Sending…" : "Send report"}
            </button>
          </div>
        </div>
      );
    if (!chat.group)
      return (
        <div className="mt-4">
          <p className="font-bold">{chat.name}</p>
          <p className="text-sm text-[var(--muted)]">
            {displayPhone(chat.otherPhone)}
          </p>
          <div className="mt-5 space-y-2">
            <button
              onClick={() => toggleBlock(chat.otherId, chat.name)}
              disabled={busy}
              className="w-full p-3 rounded-2xl border border-[var(--line)] text-left text-sm font-bold text-red-700"
            >
              {iBlocked(chat) ? `Unblock ${chat.name}` : `Block ${chat.name}`}
            </button>
            <button
              onClick={() => startReport(chat.otherId, chat.name)}
              className="w-full p-3 rounded-2xl border border-[var(--line)] text-left text-sm font-bold text-red-700"
            >
              Report {chat.name}
            </button>
          </div>
          <p className="text-xs text-[var(--muted)] mt-3">
            Blocked people can’t message you or add you to groups. They aren’t
            told.
          </p>
        </div>
      );
    const members = Object.entries(live.membersOf(chat.id));
    return (
      <div className="mt-4">
        <p className="font-bold">{chat.name}</p>
        <p className="text-sm text-[var(--muted)]">
          {members.length} member{members.length === 1 ? "" : "s"}
        </p>
        <ul className="mt-4 space-y-2">
          {members.map(([id, m]) => (
            <li
              key={id}
              className="flex items-center gap-3 p-3 border border-[var(--line)] rounded-2xl"
            >
              <span className="flex-1 min-w-0">
                <b className="block text-sm truncate">
                  {id === live.me ? "You" : m.name || displayPhone(m.phone)}
                  {m.role === "admin" ? " • admin" : ""}
                </b>
                <small className="text-[var(--muted)]">
                  {displayPhone(m.phone)}
                </small>
              </span>
              {id !== live.me && (
                <button
                  onClick={() =>
                    startReport(id, m.name || displayPhone(m.phone))
                  }
                  className="text-xs font-bold text-red-700 px-3 py-2 rounded-full bg-[var(--surface)]"
                  aria-label={`Report ${m.name || displayPhone(m.phone)}`}
                >
                  Report
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  function ChatPane({ mobile = false }) {
    if (!activeChat)
      return (
        <section className="flex-1 grid place-items-center p-6 text-center text-[var(--muted)]">
          <div>
            <div className="mx-auto w-fit">
              <Logo size={64} />
            </div>
            <p className="font-display text-xl font-extrabold text-[var(--ink)] mt-4">
              BBchat
            </p>
            <p className="text-sm mt-1">
              {LIVE
                ? "Choose a chat, or tap New chat to start one."
                : "Choose a chat."}
            </p>
          </div>
        </section>
      );
    const comingLater = () =>
      showToast("Voice and video calls are coming in a later version.");
    return (
      <section className="flex-1 flex flex-col min-h-0 min-w-0">
        <header className="bg-[var(--card)] border-b border-[var(--line)] px-3 py-2.5 flex items-center gap-2">
          {mobile && (
            <button
              onClick={() => setActiveChatId(0)}
              className="lg:hidden p-2"
              aria-label="Back to chats"
            >
              <ArrowLeftIcon />
            </button>
          )}
          <Avatar chat={activeChat} />
          <button
            className="flex-1 min-w-0 text-left"
            onClick={() => (LIVE ? openChatInfo() : setSheet("profile"))}
            aria-label={
              LIVE
                ? `${activeChat.group ? "Group" : "Contact"} info: ${activeChat.name}`
                : undefined
            }
          >
            <b className="block truncate text-sm sm:text-base">
              {activeChat.name}
            </b>
            <span className="text-xs text-[#128C7E]">
              {LIVE
                ? activeChat.group
                  ? "Group chat"
                  : displayPhone(activeChat.otherPhone)
                : activeChat.online
                  ? "Online"
                  : `Last seen ${activeChat.at ? formatChatTime(activeChat.at) : activeChat.time} • Tap for profile`}
            </span>
          </button>
          <div className="flex gap-0.5">
            <button
              onClick={() => {
                LIVE ? comingLater() : setSheet("call");
              }}
              className="p-2.5 rounded-full hover:bg-[var(--surface)]"
              aria-label="Video call"
            >
              <VideoIcon size={20} />
            </button>
            <button
              onClick={() => (LIVE ? comingLater() : setSheet("call"))}
              className="p-2.5 rounded-full hover:bg-[var(--surface)]"
              aria-label="Voice call"
            >
              <PhoneIcon size={20} />
            </button>
            <button
              onClick={() => setShowPlugins(true)}
              className="p-2.5 rounded-full hover:bg-[var(--surface)]"
              aria-label="More"
            >
              <EllipsisVerticalIcon size={20} />
            </button>
          </div>
        </header>
        <div className="bg-[#e7dfc9] dark:bg-[#16241f] text-center text-[11px] py-1.5 px-3 text-[#0a1931] dark:text-white">
          {LIVE
            ? "🔒 Sent over an encrypted connection and kept on the BBchat server. Not end-to-end encrypted."
            : "🔒 Demo mode — messages stay on this device and are not sent or encrypted"}
        </div>
        <div
          ref={mobile ? phoneMessagesRef : messagesRef}
          className="flex-1 overflow-y-auto p-3 sm:p-5 relative"
          style={{
            backgroundColor:
              wallpaper === "Dark"
                ? "#111b21"
                : wallpaper === "Green"
                  ? "#d9ead9"
                  : "var(--chatbg)", // Classic: #efeae2 in light theme, dark in dark theme (BB-04)
          }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage: `url(${logoUrl})`,
              backgroundSize: "120px",
              backgroundRepeat: "repeat",
              opacity: 0.06,
              zIndex: 0,
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
            style={{
              zIndex: 0,
            }}
          >
            <img
              src={logoUrl}
              alt=""
              width={280}
              height={280}
              style={{
                width: 280,
                height: 280,
                objectFit: "contain",
                opacity: 0.05,
                borderRadius: "9999px",
                display: "block",
              }}
            />
          </div>
          <div
            className="relative"
            style={{
              zIndex: 1,
            }}
          >
            {activeChat.messages.map((C, i, all) => {
              // BB-19: a divider each time the day changes ("Today", "Yesterday", "Monday", …).
              const label = C.at ? dayLabel(C.at) : "Today";
              const prev =
                i > 0
                  ? all[i - 1].at
                    ? dayLabel(all[i - 1].at)
                    : "Today"
                  : null;
              return (
                <Fragment key={C.id}>
                  {label !== prev && (
                    <div className="text-center my-2">
                      <span className="bg-[var(--card)] shadow text-[11px] px-3 py-1 rounded-full font-bold uppercase">
                        {label}
                      </span>
                    </div>
                  )}
                  <div
                    className={`flex mb-2 ${C.from === "me" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[84%] sm:max-w-[68%] px-3.5 py-2.5 rounded-2xl shadow-sm text-sm leading-relaxed ${C.from === "me" ? "bg-[#d9fdd3] dark:bg-[#005c4b] rounded-tr-sm" : "bg-white dark:bg-[#202c33] rounded-tl-sm"}`}
                    >
                      {LIVE && activeChat.group && C.from === "them" && (
                        <b className="block text-xs text-[#128C7E]">
                          {C.senderName}
                        </b>
                      )}
                      {C.replyTo && (
                        <span className="block text-xs border-l-4 border-[#25D366] bg-black/5 rounded px-2 py-1 mb-1 text-[var(--muted)]">
                          {C.replyTo}
                        </span>
                      )}
                      {C.kind === "image" && (C.mediaPath || C.localUrl) ? (
                        <MediaImage
                          path={C.mediaPath}
                          localUrl={C.localUrl}
                          caption={C.text === "📷 Photo" ? "" : C.text}
                        />
                      ) : C.kind === "voice" && (C.mediaPath || C.localUrl) ? (
                        <VoiceNote
                          path={C.mediaPath}
                          localUrl={C.localUrl}
                          durationMs={C.durationMs}
                        />
                      ) : C.kind === "location" && C.url ? (
                        <a
                          href={C.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline font-bold"
                        >
                          {C.text}
                        </a>
                      ) : C.kind === "poll" && C.poll ? (
                        <div>
                          <b>
                            {"\uD83D\uDCCA "}
                            {C.poll.q}
                          </b>
                          {C.poll.opts.map((T, F) => {
                            let R =
                              C.poll.opts.reduce(
                                (ne, ie) => ne + ie.votes,
                                0,
                              ) || 1;
                            return (
                              <button
                                onClick={() => votePoll(C.id, F)}
                                className="block w-full text-left mt-2"
                                key={F}
                              >
                                <span className="flex justify-between text-xs font-bold">
                                  <span>
                                    {T.label}
                                    {C.poll.mine === F ? " ✓" : ""}
                                  </span>
                                  <span>
                                    {Math.round((T.votes / R) * 100)}%
                                  </span>
                                </span>
                                <span className="block h-2 bg-black/10 rounded-full mt-1 overflow-hidden">
                                  <span
                                    className="block h-full bg-[#25D366]"
                                    style={{
                                      width: `${(T.votes / R) * 100}%`,
                                    }}
                                  />
                                </span>
                              </button>
                            );
                          })}
                          <small className="text-[var(--muted)]">
                            Tap an option to vote
                          </small>
                        </div>
                      ) : C.kind === "payment" ? (
                        <div className="flex gap-3 items-center">
                          <span className="w-10 h-10 bg-[#25D366] rounded-full grid place-items-center">
                            💸
                          </span>
                          <span>
                            <b>
                              {"DEMO • GH₵ "}
                              {C.amount}
                              {" (not real)"}
                            </b>
                            <br />
                            <small>
                              {C.method}
                              {" • demo receipt, no money moved"}
                            </small>
                          </span>
                        </div>
                      ) : (
                        <span
                          className={
                            C.kind === "gif" || C.kind === "sticker"
                              ? "text-4xl"
                              : ""
                          }
                        >
                          {C.text}
                        </span>
                      )}
                      <span className="flex justify-end items-center gap-1 mt-1 text-[10px] text-[var(--muted)]">
                        {C.at ? clock(C.at) : C.time}{" "}
                        {C.from === "me" &&
                          (C.failed ? (
                            <button
                              onClick={() => live.retry(activeChat.id, C)}
                              className="text-red-600 font-bold"
                            >
                              Not sent • Tap to retry
                            </button>
                          ) : C.pending ? (
                            <span>Sending…</span>
                          ) : (
                            <CheckCheckIcon
                              size={14}
                              className="text-[#53bdeb]"
                            />
                          ))}
                      </span>
                    </div>
                  </div>
                </Fragment>
              );
            })}
            {isTyping && (
              <div className="flex">
                <div className="bg-white dark:bg-[#202c33] px-3 py-2 rounded-2xl rounded-tl-sm typing flex gap-1">
                  <span className="w-1.5 h-1.5 bg-slate-500 rounded-full inline-block" />
                  <span className="w-1.5 h-1.5 bg-slate-500 rounded-full inline-block" />
                  <span className="w-1.5 h-1.5 bg-slate-500 rounded-full inline-block" />
                </div>
              </div>
            )}
          </div>
        </div>
        {LIVE && !activeChat.group && iBlocked(activeChat) ? (
          <div className="bg-[var(--card)] p-4 text-center text-sm">
            You blocked {activeChat.name}. They can’t message you.{" "}
            <button
              onClick={() => toggleBlock(activeChat.otherId, activeChat.name)}
              className="font-bold text-[#128C7E] underline"
            >
              Unblock
            </button>
          </div>
        ) : (
          <div className="bg-[var(--card)] p-2 sm:p-3">
            {showEmoji && (
              <div className="flex gap-1 flex-wrap p-2">
                {[
                  "\uD83D\uDE00",
                  "\uD83D\uDE02",
                  "❤️",
                  "\uD83D\uDE4F",
                  "\uD83D\uDD25",
                  "\uD83D\uDC4F",
                  "\uD83D\uDE0D",
                  "\uD83C\uDDEC\uD83C\uDDED",
                  "\uD83C\uDF89",
                  "\uD83D\uDCBC",
                  "\uD83D\uDE80",
                  "\uD83C\uDF0D",
                  "\uD83D\uDC51",
                  "\uD83D\uDC8E",
                ].map((C) => (
                  <button
                    onClick={() => setDraft(draft + C)}
                    className="text-2xl p-1.5 hover:scale-110"
                    key={C}
                  >
                    {C}
                  </button>
                ))}
              </div>
            )}
            {showAttach && (
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 p-2 pop">
                {[
                  ["Document", FileTextIcon, "doc"],
                  ["Photos", ImageIcon, "photo"],
                  ["Camera", CameraIcon, "camera"],
                  ["Poll", ChartColumnIcon, "poll"],
                  ["Location", MapPinIcon, "location"],
                  ["Sticker", StickerIcon, "sticker"],
                  ["GIF", GiftIcon, "gif"],
                  ["Payment", CreditCardIcon, "pay"],
                ]
                  .filter(([, , F]) => !(LIVE && F === "doc"))
                  .map(([C, T, F]) => (
                    <button
                      onClick={() => {
                        if (LIVE && F === "photo") photoInput.current?.click();
                        else if (LIVE && F === "camera")
                          cameraInput.current?.click();
                        else if (F === "poll") setSheet("poll");
                        else if (F === "location") setSheet("location");
                        else if (F === "sticker") setSheet("sticker");
                        else if (F === "gif") setSheet("gif");
                        else if (F === "pay") setSheet("pay");
                        else
                          (sendMessage(`\uD83D\uDCCE ${C} shared`),
                            showToast(`${C} shared in chat`));
                        setShowAttach(false);
                      }}
                      className="flex flex-col items-center gap-1 text-[11px] font-bold py-2"
                      key={C}
                    >
                      <span className="w-10 h-10 rounded-full bg-[#e8f6ee] text-[#075E54] grid place-items-center">
                        <T size={18} />
                      </span>
                      {C}
                    </button>
                  ))}
              </div>
            )}
            {LIVE && (
              <>
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  aria-label="Choose a photo to send"
                  onChange={(e) => {
                    sendPhotoFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={cameraInput}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  aria-label="Take a photo to send"
                  onChange={(e) => {
                    sendPhotoFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </>
            )}
            {recording && (
              <div
                className="flex items-center gap-3 px-3 py-2 mb-2 rounded-full bg-red-50 dark:bg-red-950 text-sm"
                role="status"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
                <b>
                  Recording{" "}
                  {Math.floor((Date.now() - recording.started) / 1000)}s
                </b>
                <span className="text-[var(--muted)] flex-1">
                  Tap the mic again to send
                </span>
                <button
                  onClick={cancelVoiceNote}
                  className="font-bold text-red-700"
                >
                  Cancel
                </button>
              </div>
            )}
            <div className="flex items-end gap-1.5 sm:gap-2">
              <button
                onClick={() => setShowEmoji(!showEmoji)}
                className="p-3 rounded-full hover:bg-[var(--surface)]"
                aria-label="Emoji"
              >
                <SmileIcon />
              </button>
              <button
                onClick={() => setShowAttach(!showAttach)}
                className="p-3 rounded-full hover:bg-[var(--surface)]"
                aria-label="Attach"
              >
                <PaperclipIcon />
              </button>
              <input
                value={draft}
                onChange={(C) => setDraft(C.target.value)}
                onKeyDown={(C) => {
                  if (C.key === "Enter") sendMessage(draft);
                }}
                placeholder="Type a message"
                className="flex-1 min-w-0 bg-[var(--surface)] rounded-full px-4 py-3 outline-none text-sm"
              />
              <button
                onClick={() => setSheet("game")}
                className="hidden sm:grid p-3 rounded-full hover:bg-[var(--surface)]"
                aria-label="Games"
              >
                <Gamepad2Icon />
              </button>
              <button
                onClick={() => setSheet("translate")}
                className="hidden sm:grid p-3 rounded-full hover:bg-[var(--surface)]"
                aria-label="Translate"
              >
                <LanguagesIcon />
              </button>
              {draft.trim() ? (
                <button
                  onClick={() => sendMessage(draft)}
                  className="bg-[#25D366] text-[#0a1931] p-3.5 rounded-full shadow"
                  aria-label="Send"
                >
                  <SendIcon size={20} />
                </button>
              ) : (
                <button
                  onClick={() =>
                    LIVE
                      ? toggleVoiceNote()
                      : showToast(
                          "Voice note preview — hold to record in the full app",
                        )
                  }
                  className={`${recording ? "bg-red-600 text-white" : "bg-[#25D366] text-[#0a1931]"} p-3.5 rounded-full shadow`}
                  aria-label={
                    LIVE
                      ? recording
                        ? "Stop and send voice note"
                        : "Record voice note"
                      : "Voice"
                  }
                >
                  <MicIcon size={20} />
                </button>
              )}
            </div>
            <div className="flex gap-2 mt-2 overflow-x-auto no-scrollbar">
              {[
                ["Poll", () => setSheet("poll")],
                ["Payment", () => setSheet("pay")],
                ["Location", () => setSheet("location")],
                ["GIF", () => setSheet("gif")],
                ["Schedule", () => setSheet("schedule")],
                [
                  "AI",
                  () => {
                    sendMessage("Hi BB AI — help me draft a BENBAX update");
                  },
                ],
              ].map(([C, T]) => (
                <button
                  onClick={T}
                  className="px-3 py-1.5 rounded-full bg-[var(--surface)] text-xs font-bold whitespace-nowrap"
                  key={C}
                >
                  {C}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }
  function StatusTab() {
    return (
      <section className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="flex justify-between items-center">
          <div>
            <h2 className="font-display text-3xl font-extrabold">Status</h2>
            <p className="text-sm text-[var(--muted)]">
              {LIVE ? "Preview: status updates are not shared yet. " : ""}
              Updates disappear after 24 hours.
            </p>
          </div>
          <button
            onClick={() => setSheet("addstatus")}
            className="bg-[#25D366] text-[#0a1931] px-4 py-2.5 rounded-full font-bold"
          >
            + Add
          </button>
        </div>
        <div className="flex gap-4 mt-6 overflow-x-auto no-scrollbar pb-2">
          {[
            {
              n: "My Status",
              c: "#0a1931",
              t: "Tap to add",
            },
            {
              n: "Ama",
              c: "#d97706",
              t: "12 min ago",
            },
            {
              n: "Akosua",
              c: "#db2777",
              t: "1 hr ago",
            },
            {
              n: "BENBAX",
              c: "#075E54",
              t: "2 hrs ago",
            },
            {
              n: "Kwame",
              c: "#128C7E",
              t: "4 hrs ago",
            },
          ].map((m, C) => (
            <button
              onClick={() => {
                (setSheet("status"), showToast(`Viewing ${m.n} status`));
              }}
              className="shrink-0 text-center"
              key={m.n}
            >
              <span className="block w-[72px] h-[72px] rounded-full p-[3px] bg-[#25D366]">
                <span
                  className="w-full h-full rounded-full grid place-items-center bg-[var(--card)] font-bold"
                  style={{
                    color: m.c,
                  }}
                >
                  {m.n.slice(0, 2)}
                </span>
              </span>
              <span className="block text-xs font-bold mt-2">{m.n}</span>
              <span className="text-[10px] text-[var(--muted)]">{m.t}</span>
            </button>
          ))}
        </div>
        <div className="bg-[#0a1931] text-white rounded-3xl p-5 mt-4">
          <p className="text-xs text-[#25D366] font-bold">MY STATUS PREVIEW</p>
          <p className="font-display text-xl font-bold mt-2 leading-snug">
            {myStatus}
          </p>
          <p className="text-white/60 text-sm mt-2">
            Katamanso • Apolonia • Tema
          </p>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          {[
            "BENBAX Official: New week, new listings",
            "Ama: Market day in Tema",
            "Akosua: Photos are ready",
          ].map((m, C) => (
            <div
              className="bg-[var(--card)] border border-[var(--line)] p-4 rounded-3xl"
              key={C}
            >
              <EyeIcon size={18} className="text-[#128C7E]" />
              <p className="font-bold mt-2">{m}</p>
              <p className="text-xs text-[var(--muted)]">
                Viewed in this preview
              </p>
            </div>
          ))}
        </div>
      </section>
    );
  }
  function CallsTab() {
    return (
      <section className="flex-1 overflow-y-auto p-4 sm:p-6">
        <h2 className="font-display text-3xl font-extrabold">Calls</h2>
        {LIVE ? (
          <p className="text-sm text-[var(--muted)] mt-2">
            Voice and video calls are coming in a later version of BBchat.
          </p>
        ) : (
          <p className="text-sm text-[var(--muted)]">Recent BBchat calls.</p>
        )}
        {!LIVE && (
          <>
            <div className="mt-5 space-y-2">
              {makeSeedCalls().map((C, T) => (
                <div
                  className="bg-[var(--card)] border border-[var(--line)] rounded-3xl p-4 flex items-center gap-3"
                  key={T}
                >
                  <div className="w-11 h-11 rounded-full bg-[#075E54] text-white grid place-items-center font-bold">
                    {C.n.slice(0, 2)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <b className="block truncate">{C.n}</b>
                    <small
                      className={
                        C.miss
                          ? "text-red-500 font-bold"
                          : "text-[var(--muted)]"
                      }
                    >
                      {C.kind}
                      {" • "}
                      {formatChatTime(C.at)}
                    </small>
                  </div>
                  <button
                    onClick={() => {
                      (setActiveCall(C.n), showToast(`Calling ${C.n}…`));
                    }}
                    className="bg-[#25D366] text-[#0a1931] px-3 py-2 rounded-full text-xs font-bold"
                  >
                    Call back
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() => setSheet("call")}
              className="w-full mt-4 bg-[#0a1931] text-white py-3.5 rounded-2xl font-bold"
            >
              Start new call
            </button>
          </>
        )}
      </section>
    );
  }
  function ChannelsTab() {
    return (
      <section className="flex-1 overflow-y-auto p-4 sm:p-6">
        <h2 className="font-display text-3xl font-extrabold">Channels</h2>
        <p className="text-sm text-[var(--muted)]">
          Follow updates without joining a group.
        </p>
        {LIVE && (
          <p className="mt-3 text-xs font-bold bg-[#f2b705] text-[#0a1931] rounded-2xl px-3 py-2">
            Preview: not shared with other people yet. Chats are live.
          </p>
        )}
        <div className="grid sm:grid-cols-2 gap-3 mt-5">
          {[
            {
              id: 1,
              n: "BENBAX Official",
              d: "Ventures, property & community updates",
              f: "42.1k",
            },
            {
              id: 2,
              n: "Ventures News",
              d: "New listings and Tema business news",
              f: "18.4k",
            },
            {
              id: 3,
              n: "Crypto Basics",
              d: "Crypto education and market updates",
              f: "96.2k",
            },
          ].map((C) => (
            <div
              className="bg-[var(--card)] border border-[var(--line)] rounded-3xl p-4"
              key={C.id}
            >
              <div className="w-12 h-12 rounded-2xl bg-[#0a1931] text-white grid place-items-center font-display font-bold">
                {C.n.slice(0, 2)}
              </div>
              <b className="block mt-3">{C.n}</b>
              <p className="text-sm text-[var(--muted)]">{C.d}</p>
              <p className="text-xs font-bold mt-1">
                {C.f}
                {" followers"}
              </p>
              <button
                onClick={() =>
                  setFollowedChannels((T) =>
                    T.includes(C.id)
                      ? T.filter((F) => F !== C.id)
                      : [...T, C.id],
                  )
                }
                className={`w-full mt-3 py-2.5 rounded-full font-bold text-sm ${followedChannels.includes(C.id) ? "bg-[var(--surface)]" : "bg-[#25D366] text-[#0a1931]"}`}
              >
                {followedChannels.includes(C.id) ? "Following ✓" : "Follow"}
              </button>
            </div>
          ))}
        </div>
      </section>
    );
  }
  function CommunitiesTab() {
    return (
      <section className="flex-1 overflow-y-auto p-4 sm:p-6">
        <h2 className="font-display text-3xl font-extrabold">Communities</h2>
        <p className="text-sm text-[var(--muted)]">
          Bring related groups together.
        </p>
        {LIVE && (
          <p className="mt-3 text-xs font-bold bg-[#f2b705] text-[#0a1931] rounded-2xl px-3 py-2">
            Preview: not shared with other people yet. Chats are live.
          </p>
        )}
        <div className="mt-5 space-y-3">
          {[
            {
              n: "BENBAX Tema Community",
              d: "Family • Ventures • Traders",
              m: "1,240 members",
            },
            {
              n: "Katamanso Neighbours",
              d: "Local updates & support",
              m: "860 members",
            },
          ].map((m, C) => (
            <div
              className="bg-[var(--card)] border border-[var(--line)] rounded-3xl p-5 flex gap-4 items-center"
              key={C}
            >
              <div className="w-14 h-14 rounded-2xl bg-[#075E54] text-white grid place-items-center font-bold text-xl">
                {m.n.slice(0, 2)}
              </div>
              <div className="flex-1">
                <b>{m.n}</b>
                <p className="text-sm text-[var(--muted)]">
                  {m.d}
                  {" • "}
                  {m.m}
                </p>
              </div>
              <ChevronRightIcon />
            </div>
          ))}
        </div>
      </section>
    );
  }
  function SettingsTab() {
    return (
      <section className="flex-1 overflow-y-auto p-4 sm:p-6">
        <h2 className="font-display text-3xl font-extrabold">Settings</h2>
        <div className="bg-[var(--card)] border border-[var(--line)] rounded-3xl p-4 mt-5 flex items-center gap-3">
          <div
            className="w-14 h-14 rounded-full grid place-items-center text-white font-bold text-lg"
            style={{
              background: profile.color,
            }}
          >
            {profile.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <b className="block truncate">{profile.name}</b>
            <span className="text-sm text-[var(--muted)] truncate block">
              {profile.about}
            </span>
          </div>
          <button
            onClick={() => setScreen("profile")}
            className="font-bold text-[#128C7E] text-sm"
          >
            Edit
          </button>
        </div>
        <div className="mt-4 space-y-2">
          {[
            {
              icon: BellIcon,
              label: "Notifications",
              desc:
                notifPerm === "unsupported"
                  ? "Not supported in this browser"
                  : notifPerm === "denied"
                    ? "Blocked • allow them in your browser’s site settings"
                    : notificationsOn
                      ? pushOn
                        ? "On • new messages, even when BBchat is closed"
                        : "On • new messages while BBchat is in the background"
                      : "Off",
              fn: toggleNotifications,
            },
            {
              icon: ShieldIcon,
              label: "Privacy • Chat lock",
              desc: chatLock ? "On • PIN needed to open BBchat" : "Off",
              fn: openLockSheet,
            },
            ...(analyticsAvailable()
              ? [
                  {
                    icon: ChartColumnIcon,
                    label: "Privacy • Usage statistics",
                    desc:
                      consent === "granted"
                        ? "On • Google Analytics counts screens and features, never messages"
                        : "Off",
                    fn: () =>
                      chooseConsent(
                        consent === "granted" ? "denied" : "granted",
                      ),
                  },
                ]
              : []),
            {
              icon: SparklesIcon,
              label: "Theme",
              desc: darkMode ? "Dark" : "Light",
              fn: () => {
                (setDarkMode(!darkMode),
                  showToast(darkMode ? "Light theme" : "Dark theme"));
              },
            },
            {
              icon: FileTextIcon,
              label: "Privacy policy and terms",
              desc: "What BBchat stores, who sees it, and the rules",
              fn: () => window.open("/privacy", "_blank", "noopener"),
            },
            {
              icon: CircleHelpIcon,
              label: "Help • BENBAX Support",
              desc: "benbaxco.com",
              fn: () => showToast("BENBAX support: benbaxco.com"),
            },
          ].map((m, C) => (
            <button
              onClick={m.fn}
              className="w-full bg-[var(--card)] border border-[var(--line)] rounded-3xl p-4 flex items-center gap-3 text-left"
              key={C}
            >
              <m.icon className="text-[#128C7E]" />
              <span className="flex-1">
                <b className="block text-sm">{m.label}</b>
                <small className="text-[var(--muted)]">{m.desc}</small>
              </span>
              <ChevronRightIcon size={18} />
            </button>
          ))}
        </div>
        <p className="font-bold mt-5 mb-2 text-sm">Wallpaper</p>
        <div className="grid grid-cols-3 gap-2">
          {["Classic", "Green", "Dark"].map((m) => (
            <button
              onClick={() => {
                (setWallpaper(m), showToast(`${m} wallpaper selected`));
              }}
              className={`py-4 rounded-2xl border-2 font-bold text-sm ${wallpaper === m ? "border-[#25D366]" : "border-[var(--line)]"} ${m === "Green" ? "bg-[#d9ead9] text-[#0a1931]" : m === "Dark" ? "bg-[#111b21] text-white" : "bg-[#efeae2] text-[#0a1931]"}`}
              key={m}
            >
              {m}
            </button>
          ))}
        </div>
        <button
          onClick={logOut}
          className="w-full mt-6 bg-red-50 text-red-600 font-bold py-3.5 rounded-2xl"
        >
          Log out
        </button>
        {LIVE && (
          <button
            onClick={() => {
              (setDeleteConfirm(""),
                setFormError(""),
                setSheet("deleteaccount"));
            }}
            className="w-full mt-3 border border-red-200 text-red-600 font-bold py-3.5 rounded-2xl"
          >
            Delete my account
          </button>
        )}
        <p className="text-center text-xs text-[var(--muted)] mt-4">
          BBchat by BENBAX • Katamanso Apolonia Tema • benbaxventures.com
        </p>
      </section>
    );
  }
}
