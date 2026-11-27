// Live mode, end to end: real sign-in codes, real chats, messages arriving live.
// Uses the local backend's test numbers +233 20 000 0001…0009 (code 123456, no SMS sent).
import { test, expect } from "@playwright/test";

const run = Date.now().toString(36); // unique text per run (the local database keeps old runs)

async function signIn(page, localNumber, name) {
  await page.goto("/");
  await page.getByRole("button", { name: /Agree and Continue/ }).click();
  await expect(page.getByText("We’ll text you a 6-digit code.")).toBeVisible();
  await expect(page.getByText("Demo OTP is")).toHaveCount(0);
  await page.getByLabel("PHONE NUMBER").fill(localNumber);
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(
    page.getByRole("heading", { name: /^Verify \+233/ }),
  ).toBeVisible();
  await page.getByLabel("Digit 1 of 6").pressSequentially("123456");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  // First time: profile setup. Later runs: straight to the chats.
  const nameBox = page.getByPlaceholder("e.g. BENBAX");
  const connected = page.getByText("Connected", { exact: true });
  await expect(nameBox.or(connected)).toBeVisible({ timeout: 15_000 });
  if (await nameBox.isVisible()) {
    await nameBox.fill(name);
    await page.getByRole("button", { name: /Enter BBchat/ }).click();
  }
  await expect(connected).toBeVisible({ timeout: 15_000 });
}

const chatList = (page) => page.getByRole("complementary");
const visible = (locator) => locator.filter({ visible: true }).first();

async function openChat(page, name) {
  const back = page.getByRole("button", { name: "Back to chats" });
  if (await back.isVisible()) await back.click();
  await chatList(page).getByRole("button", { name }).first().click();
}

async function send(page, text) {
  const box = visible(page.getByPlaceholder("Type a message"));
  await box.fill(text);
  await box.press("Enter");
}

test("two people chat live; outsiders see nothing", async ({ browser }) => {
  const ama = await (await browser.newContext()).newPage();
  const kofi = await (await browser.newContext()).newPage();
  const esi = await (await browser.newContext()).newPage();
  await signIn(ama, "020 000 0001", "Ama");
  await signIn(kofi, "0200000002", "Kofi");
  await signIn(esi, "+233 20 000 0003", "Esi");

  // A number that is not on BBchat
  await ama.getByRole("button", { name: "New chat" }).click();
  await ama.getByLabel(/THEIR PHONE NUMBER/).fill("020 999 9999");
  await ama.getByRole("button", { name: "Start chat" }).click();
  await expect(ama.getByRole("alert")).toContainText("isn’t on BBchat yet");

  // Ama starts a chat with Kofi by phone number and says hello
  await ama.getByLabel(/THEIR PHONE NUMBER/).fill("020 000 0002");
  await ama.getByRole("button", { name: "Start chat" }).click();
  await expect(visible(ama.getByText("+233 20 000 0002"))).toBeVisible();
  const hello = `Hello Kofi, from Ama (${run})`;
  await send(ama, hello);
  await expect(visible(ama.locator("section").getByText(hello))).toBeVisible();
  await expect(ama.getByText("Sending…")).toHaveCount(0, { timeout: 10_000 });

  // Kofi sees it arrive in his chat list without reloading, then replies
  await expect(
    chatList(kofi).getByRole("button", { name: /Ama/ }).first(),
  ).toContainText(hello, {
    timeout: 15_000,
  });
  await openChat(kofi, /Ama/);
  await expect(visible(kofi.locator("section").getByText(hello))).toBeVisible();
  const reply = `Hi Ama! (${run})`;
  await send(kofi, reply);

  // Ama sees the reply live in the open chat
  await expect(visible(ama.locator("section").getByText(reply))).toBeVisible({
    timeout: 15_000,
  });

  // A poll: Kofi's vote shows on Ama's screen
  await visible(ama.getByRole("button", { name: "Poll", exact: true })).click();
  const question = `Meetup day? (${run})`;
  await ama.getByLabel("Poll question").fill(question);
  await ama.getByRole("button", { name: /Send poll to/ }).click();
  await expect(
    visible(kofi.locator("section").getByText(question)),
  ).toBeVisible({ timeout: 15_000 });
  const pollOnKofi = visible(
    kofi.locator("section div").filter({ hasText: question }).last(),
  );
  await pollOnKofi.getByRole("button", { name: /Saturday 2pm/ }).click();
  const pollOnAma = visible(
    ama.locator("section div").filter({ hasText: question }).last(),
  );
  await expect(
    pollOnAma.getByRole("button", { name: /Saturday 2pm/ }),
  ).toContainText("100%", {
    timeout: 15_000,
  });

  // Esi is not in the chat: she sees none of it
  await expect(chatList(esi).getByText(hello)).toHaveCount(0);
  await expect(
    chatList(esi).getByRole("button", { name: /Ama|Kofi/ }),
  ).toHaveCount(0);

  // After a reload Kofi is still signed in and the chat comes back from the server
  await kofi.reload();
  await expect(kofi.getByText("Connected", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(
    chatList(kofi).getByRole("button", { name: /Ama/ }).first(),
  ).toBeVisible();

  // Ama makes a group with Kofi and Esi; Esi sees it live
  await ama.getByRole("button", { name: "Back to chats" }).click();
  await ama.getByRole("button", { name: "New chat" }).click();
  await ama.getByRole("button", { name: "Group", exact: true }).click();
  const group = `Tema Traders ${run}`;
  await ama.getByLabel("GROUP NAME").fill(group);
  await ama
    .getByLabel(/MEMBERS' PHONE NUMBERS/)
    .fill("020 000 0002\n020 000 0003");
  await ama.getByRole("button", { name: "Create group" }).click();
  const groupHello = `Welcome to the group (${run})`;
  await send(ama, groupHello);
  await expect(
    chatList(esi).getByRole("button", { name: new RegExp(group) }),
  ).toBeVisible({
    timeout: 15_000,
  });
  await openChat(esi, new RegExp(group));
  await expect(
    visible(esi.locator("section").getByText(groupHello)),
  ).toBeVisible();
  await expect(
    visible(esi.locator("section").getByText("Ama", { exact: true })),
  ).toBeVisible();

  // Log out: back to the start, and the session is gone from this device
  await ama.getByRole("button", { name: "Back to chats" }).click();
  await ama.getByRole("button", { name: "Logout" }).click();
  await expect(
    ama.getByRole("button", { name: /Agree and Continue/ }),
  ).toBeVisible({ timeout: 10_000 });
  expect(
    await ama.evaluate(() => localStorage.getItem("bbchat:auth")),
  ).toBeNull();
});
