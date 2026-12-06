export function configureNotifications() {}

export async function getNotificationPermission() {
  return false;
}

export async function requestNotificationPermission() {
  return false;
}

export async function sendTestNotification() {
  throw new Error("On-device notifications are only available in native builds.");
}

export async function showMessageNotification(_title: string, _body: string, _chatId: string) {
  // The web build has no notifications; the unread badge shows new messages.
}

export async function getPushToken(): Promise<string | null> {
  return null; // the web build gets no push notifications
}

export function onNotificationTap(_open: (chatId: string) => void): () => void {
  return () => {};
}
