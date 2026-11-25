// Sample people, chats and status updates for the on-device version (BB-30: Ghanaian names,
// matching the web app). Times are relative to the first launch, so they read naturally.
import type { Chat, Contact, StatusUpdate } from "./model.ts";
import { atClock, MINUTE } from "./time.ts";

export const SAMPLE_CONTACTS: Contact[] = [
  { id: "ama", name: "Ama Mensah", initials: "AM", color: "#EBC4B5" },
  { id: "kwame", name: "Kwame Asante", initials: "KA", color: "#B7D9D0" },
  { id: "akosua", name: "Akosua Frimpong", initials: "AF", color: "#E8BBD0" },
  { id: "yaw", name: "Yaw Boateng", initials: "YB", color: "#C3D0EE" },
  { id: "efua", name: "Efua Owusu", initials: "EO", color: "#E9D1A8" },
];

/** The sample group that the Communities tab links to. */
export const SAMPLE_COMMUNITY_ID = "tema-traders";

export function makeSeedChats(now = Date.now()): Chat[] {
  const ago = (minutes: number) => now - minutes * MINUTE;
  const chats: Chat[] = [
    {
      id: "ama",
      name: "Ama Mensah",
      initials: "AM",
      color: "#EBC4B5",
      preview: "",
      at: 0,
      unread: 2,
      messages: [
        { id: "ama-1", text: "Are you coming to the Katamanso market tomorrow?", at: ago(52), fromMe: false },
        { id: "ama-2", text: "Yes! Around 10. Do you need anything?", at: ago(47), fromMe: true },
        { id: "ama-3", text: "Bring me two loaves of tea bread 🍞", at: ago(41), fromMe: false },
        { id: "ama-4", text: "And the kenkey for Mum, please", at: ago(40), fromMe: false },
      ],
    },
    {
      id: SAMPLE_COMMUNITY_ID,
      name: "Tema Traders",
      initials: "TT",
      color: "#D8C8EE",
      preview: "",
      at: 0,
      unread: 3,
      isGroup: true,
      members: ["kwame", "akosua", "yaw"],
      messages: [
        { id: "tt-1", text: "Welcome to the group! Share prices and deliveries here.", at: atClock(1, 8, 5, now), fromMe: false, senderName: "Kwame" },
        { id: "tt-2", text: "Fresh tilapia arriving at the harbour at 6 🐟", at: ago(95), fromMe: false, senderName: "Yaw" },
        { id: "tt-3", text: "I'll take 10 kg", at: ago(90), fromMe: false, senderName: "Akosua" },
      ],
    },
    {
      id: "kwame",
      name: "Kwame Asante",
      initials: "KA",
      color: "#B7D9D0",
      preview: "",
      at: 0,
      unread: 0,
      messages: [
        { id: "kw-1", text: "Chale, the match starts at 4 ⚽", at: atClock(1, 15, 10, now), fromMe: false },
        { id: "kw-2", text: "I'm coming, save me a seat", at: atClock(1, 15, 14, now), fromMe: true },
      ],
    },
    {
      id: "benbax-family",
      name: "BENBAX Family",
      initials: "BF",
      color: "#F1D99C",
      preview: "",
      at: 0,
      unread: 0,
      isGroup: true,
      members: ["ama", "kwame", "akosua"],
      messages: [
        { id: "bf-1", text: "Sunday lunch at Apolonia, 1 pm 🌿", at: atClock(1, 12, 40, now), fromMe: false, senderName: "Akosua" },
        { id: "bf-2", text: "I'll bring the jollof 🍛", at: atClock(1, 13, 5, now), fromMe: true },
      ],
    },
    {
      id: "akosua",
      name: "Akosua Frimpong",
      initials: "AF",
      color: "#E8BBD0",
      preview: "",
      at: 0,
      unread: 0,
      messages: [{ id: "ak-1", text: "See you at church on Sunday 🙏", at: atClock(3, 19, 30, now), fromMe: false }],
    },
  ];
  return chats.map((chat) => {
    const last = chat.messages[chat.messages.length - 1];
    const preview = last.fromMe ? `You: ${last.text}` : chat.isGroup && last.senderName ? `${last.senderName}: ${last.text}` : last.text;
    return { ...chat, preview, at: last.at };
  });
}

export function makeSeedStatuses(now = Date.now()): StatusUpdate[] {
  return [
    { id: "ama-status", name: "Ama Mensah", initials: "AM", color: "#EBC4B5", text: "Fresh waakye this morning 😋", at: now - 130 * MINUTE },
    { id: "kwame-status", name: "Kwame Asante", initials: "KA", color: "#B7D9D0", text: "Tema harbour at sunset 🌅", at: atClock(1, 18, 45, now) },
  ];
}
