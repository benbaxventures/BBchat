import Constants from "expo-constants";
import * as Notifications from "expo-notifications";

const MESSAGES_CHANNEL = "messages";

async function createMessagesChannel() {
  if (process.env.EXPO_OS !== "android") return;
  await Notifications.setNotificationChannelAsync(MESSAGES_CHANNEL, {
    name: "Messages",
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 180, 120, 180],
    lightColor: "#2EBC3B",
  });
}

export function configureNotifications() {
  Notifications.setNotificationHandler({
    // While BBchat is open it shows its own notices (App.tsx, onIncoming); a push from the server
    // about the same message is not shown again.
    handleNotification: async (notification) => {
      const trigger = notification.request.trigger;
      const fromServer = Boolean(trigger && "type" in trigger && trigger.type === "push");
      return {
        shouldShowBanner: !fromServer,
        shouldShowList: !fromServer,
        shouldPlaySound: false,
        shouldSetBadge: false,
      };
    },
  });
  // Push messages from the server use this Android channel (supabase/functions/push).
  void createMessagesChannel().catch(() => {});
}

export async function getNotificationPermission() {
  const permission = await Notifications.getPermissionsAsync();
  return permission.granted;
}

export async function requestNotificationPermission() {
  await createMessagesChannel();
  const permission = await Notifications.requestPermissionsAsync();
  return permission.granted;
}

export function sendTestNotification() {
  return Notifications.scheduleNotificationAsync({
    content: {
      title: "BBchat is ready",
      body: "On-device notifications are enabled.",
      data: { type: "test" },
    },
    trigger: null,
  });
}

/** A new message while BBchat is in the background or showing another chat. */
export function showMessageNotification(title: string, body: string, chatId: string) {
  return Notifications.scheduleNotificationAsync({
    content: { title, body, data: { type: "message", chatId } },
    trigger: null,
  });
}

/**
 * This phone's Expo push token, which the server sends new messages to when BBchat is closed.
 * null without permission, or when the build has no EAS project id yet (`eas init` adds it).
 */
export async function getPushToken(): Promise<string | null> {
  if (!(await Notifications.getPermissionsAsync()).granted) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null; // e.g. a simulator, or no Google Play services
  }
}

/** Calls `open` with the chat of a notification the person taps (also the one that opened the app). */
export function onNotificationTap(open: (chatId: string) => void): () => void {
  const handle = (response: Notifications.NotificationResponse | null) => {
    const data = response?.notification.request.content.data as { chat?: unknown; chatId?: unknown } | undefined;
    const chatId = data?.chat ?? data?.chatId; // server push: chat; on-device notice: chatId
    if (typeof chatId === "string") open(chatId);
  };
  handle(Notifications.getLastNotificationResponse());
  const subscription = Notifications.addNotificationResponseReceivedListener(handle);
  return () => subscription.remove();
}
