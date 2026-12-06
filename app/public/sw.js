// BBchat service worker (BB-08): lets the app open without signal and be installed on phones.
// - Pages: network first, so users always get the latest version when online; cached copy when offline.
// - Built files in /assets/ (JS, CSS, fonts, images) have content hashes in their names, so they are cached.
// Bump CACHE when this file's logic changes; old caches are deleted on activate.

const CACHE = "bbchat-v5";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icons/icon-192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL);
      // Also cache the JS/CSS the current page needs (their hashed names are in index.html).
      const html = await (await fetch("/", { cache: "no-store" })).text();
      const assets = [
        ...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),
      ].map((m) => m[1]);
      await cache.addAll(assets);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // only the app itself is the offline copy, not /privacy or /terms
          if (res.ok && url.pathname === "/") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(async () => (await caches.match("/")) || Response.error()),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => cached);
      // hashed assets never change: cache first; everything else: cached copy now, refresh in background
      return cached || network;
    })(),
  );
});

// Push (live mode, src/push.js): the BBchat server sends {title, body, chat} for each new
// message, encrypted for this browser. Shown unless BBchat itself is open on screen (then the
// person sees the message in the app).
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // not JSON: show the generic text below
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const appOnScreen = windows.some(
        (w) =>
          w.visibilityState === "visible" && new URL(w.url).pathname === "/",
      );
      if (appOnScreen) return;
      const chat = typeof data.chat === "string" ? data.chat : null;
      await self.registration.showNotification(String(data.title || "BBchat"), {
        body: String(data.body || "New message"),
        tag: chat ? `chat-${chat}` : "bbchat",
        renotify: true,
        icon: "/icons/icon-192.png",
        badge: "/icons/favicon-32.png",
        data: { chat },
      });
    })(),
  );
});

// BB-18: tapping a BBchat notification brings the app to the front (or opens it) on that chat.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const tag = event.notification.tag || "";
  const chat =
    event.notification.data?.chat ??
    (tag.startsWith("chat-") ? tag.slice(5) : null);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const open = windows.find(
        (w) =>
          new URL(w.url).origin === self.location.origin &&
          new URL(w.url).pathname === "/",
      );
      if (open) {
        await open.focus();
        if (chat) open.postMessage({ type: "open-chat", chat });
        return;
      }
      return self.clients.openWindow(
        chat ? `/?chat=${encodeURIComponent(chat)}` : "/",
      );
    })(),
  );
});
