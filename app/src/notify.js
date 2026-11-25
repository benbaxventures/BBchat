// BB-18: real notifications through the browser's Notification API.
// The Settings switch asks the browser for permission; a message that arrives while BBchat
// is in the background then shows a system notification. Nothing is sent to a server.

/** "unsupported" | "default" (not asked yet) | "granted" | "denied" (blocked by the person) */
export function notifyPermission() {
  if (typeof window === "undefined" || !("Notification" in window))
    return "unsupported";
  return Notification.permission;
}

/** Ask the browser for permission. Resolves to the new permission. */
export async function requestNotify() {
  if (notifyPermission() === "unsupported") return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return notifyPermission();
  }
}

/**
 * Show a notification. Uses the service worker when there is one (required on Android Chrome
 * and for the installed app), otherwise the page's own Notification. Silently does nothing
 * without permission.
 */
export async function showNotice(title, body, tag = "bbchat") {
  if (notifyPermission() !== "granted") return false;
  const options = {
    body,
    tag,
    icon: "/icons/icon-192.png",
    badge: "/icons/favicon-32.png",
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration?.();
    if (reg) {
      await reg.showNotification(title, options);
      return true;
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
