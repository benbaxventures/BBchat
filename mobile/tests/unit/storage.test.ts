import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKUP_KEY, LEGACY_KEY, PHOTO_KEY, STORAGE_KEY, loadSaved, saveState, type KeyValueStore } from "../../src/storage.ts";
import { makeSeedChats } from "../../src/seed.ts";
import { atClock } from "../../src/time.ts";

process.env.TZ = "Africa/Accra"; // same dates on every machine

const NOW = new Date(2026, 10, 25, 10, 30).getTime();

function memoryStore(initial: Record<string, string> = {}, failReads = false) {
  const data = new Map(Object.entries(initial));
  const store: KeyValueStore = {
    async getItem(k) {
      if (failReads) throw new Error("disk error");
      return data.has(k) ? data.get(k)! : null;
    },
    async setItem(k, v) {
      data.set(k, v);
    },
    async removeItem(k) {
      data.delete(k);
    },
  };
  return { store, data };
}

const v2 = (chats = makeSeedChats(NOW)) =>
  JSON.stringify({ version: 2, chats, statuses: [], connectionEvents: [], contacts: [], profileName: "Ama" });

test("a first launch starts from the samples and may save", async () => {
  const { store } = memoryStore();
  const r = await loadSaved(store, NOW);
  assert.equal(r.state, null);
  assert.equal(r.canSave, true);
  assert.equal(r.problem, null);
});

test("saved data is read back as saved", async () => {
  const { store } = memoryStore({ [STORAGE_KEY]: v2(), [PHOTO_KEY]: "data:image/png;base64,AAA" });
  const r = await loadSaved(store, NOW);
  assert.equal(r.state?.profileName, "Ama");
  assert.equal(r.state?.chats.length, 5);
  assert.equal(r.profilePhoto, "data:image/png;base64,AAA");
});

test("BB-21: data that can't be read is backed up before anything is saved over it", async () => {
  const broken = JSON.stringify({ version: 2, chats: [{ id: "x", name: "My real chat" }] });
  const { store, data } = memoryStore({ [STORAGE_KEY]: broken });
  const r = await loadSaved(store, NOW);
  assert.equal(r.state, null);
  assert.equal(r.canSave, true);
  assert.match(r.problem ?? "", /copy of the saved data was kept/);
  assert.equal(data.get(`${BACKUP_KEY}.${NOW}`), broken);
});

test("BB-21: if the phone's storage fails, saving stays off", async () => {
  const { store } = memoryStore({}, true);
  const r = await loadSaved(store, NOW);
  assert.equal(r.canSave, false);
  assert.match(r.problem ?? "", /nothing will be saved/);
});

test("data from the first version is converted and the old entry is left alone", async () => {
  const old = JSON.stringify({
    chats: [
      {
        id: "maya", name: "Maya Chen", initials: "MC", color: "#EBC4B5", preview: "See you", time: "9:42", unread: 1, online: true,
        messages: [
          { id: "1", text: "Hi", time: "Yesterday", fromMe: false },
          { id: "2", text: "See you", time: "9:42", fromMe: true, reactions: ["❤️"] },
        ],
      },
    ],
    statuses: [{ id: "s", name: "You", initials: "B", color: "#fff", text: "Hello", time: "Just now" }],
    connectionEvents: [],
    profilePhoto: "data:image/jpeg;base64,BBB",
  });
  const { store, data } = memoryStore({ [LEGACY_KEY]: old });
  const r = await loadSaved(store, NOW);
  const chat = r.state!.chats[0];
  assert.equal(chat.messages[0].at, atClock(1, 12, 0, NOW));
  assert.equal(chat.messages[1].at, atClock(0, 9, 42, NOW));
  assert.equal(chat.at, atClock(0, 9, 42, NOW));
  assert.equal("online" in chat, false, "BB-22: no made-up online state");
  assert.deepEqual(chat.messages[1].reactions, ["❤️"]);
  assert.equal(r.state!.statuses[0].at, NOW);
  assert.equal(r.profilePhoto, "data:image/jpeg;base64,BBB");
  assert.equal(data.get(LEGACY_KEY), old);
});

test("what is saved can be read back, without live-only fields", async () => {
  const { store, data } = memoryStore();
  const chats = makeSeedChats(NOW);
  chats[0].loaded = true;
  chats[0].messages[0].pending = true;
  await saveState(store, { version: 2, chats, statuses: [], connectionEvents: [], contacts: [], profileName: "" });
  assert.doesNotMatch(data.get(STORAGE_KEY)!, /"pending"|"loaded"/);
  const r = await loadSaved(store, NOW);
  assert.equal(r.state?.chats[0].messages[0].text, chats[0].messages[0].text);
});
