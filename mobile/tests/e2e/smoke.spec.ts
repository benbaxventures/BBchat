import { expect, test, type Page } from "@playwright/test";

/** Put data in this browser's storage before the app's first load only (not on reloads). */
async function seedStorageOnce(page: Page, entries: Record<string, string>) {
  await page.addInitScript((data) => {
    if (sessionStorage.getItem("seeded")) return;
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
    sessionStorage.setItem("seeded", "1");
  }, entries);
}

async function openApp(page: Page) {
  await page.goto("/");
  await expect(page.getByText("RECENT CHATS")).toBeVisible();
}

const row = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`^${name}`) }).first();

async function openChat(page: Page, name: string) {
  await row(page, name).click();
  await expect(page.getByRole("button", { name: "Back to chats" })).toBeVisible();
}

async function send(page: Page, text: string) {
  await page.getByPlaceholder("Message").fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

test("Ghanaian sample chats, latest first, no made-up signals (BB-22, BB-26, BB-27, BB-30)", async ({ page }) => {
  await openApp(page);
  const order = ["Ama Mensah", "Tema Traders", "Kwame Asante", "BENBAX Family", "Akosua Frimpong"];
  const tops = [];
  for (const name of order) tops.push((await row(page, name).boundingBox())!.y);
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  await expect(page.getByText("Yesterday").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Meta AI/ })).toHaveCount(0);
  await expect(page.getByText("Maya Chen")).toHaveCount(0);

  await openChat(page, "Tema Traders");
  await expect(page.getByText("Yaw", { exact: true })).toBeVisible();
  await expect(page.getByText("Demo: messages stay on this phone and are not sent.")).toBeVisible();
  await expect(page.getByText(/✓✓/)).toHaveCount(0);
});

test("a sent message shows at the bottom, moves the chat to the top and survives a reload (BB-25, BB-27, BB-28)", async ({ page }) => {
  await openApp(page);
  await openChat(page, "Akosua Frimpong");
  await send(page, "Hello from Tema");
  await expect(page.getByText("Hello from Tema", { exact: true })).toBeInViewport();
  await send(page, "Photo");
  await expect(page.getByText("Photo", { exact: true })).toBeInViewport();
  await expect(page.getByText("Today", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Back to chats" }).click();
  const first = page.getByRole("button", { name: /^(Ama Mensah|Tema Traders|Kwame Asante|BENBAX Family|Akosua Frimpong)/ }).first();
  await expect(first).toHaveAccessibleName(/^Akosua Frimpong/);
  await expect(row(page, "Akosua Frimpong")).toContainText("You: Photo");

  await page.reload();
  await openChat(page, "Akosua Frimpong");
  await expect(page.getByText("Hello from Tema", { exact: true })).toBeVisible();
});

test("a long chat opens at its newest message (BB-25)", async ({ page }) => {
  const now = Date.now();
  const messages = Array.from({ length: 60 }, (_, i) => ({
    id: `m${i}`,
    text: `Message number ${i}`,
    at: now - (60 - i) * 60_000,
    fromMe: i % 2 === 0,
  }));
  const chat = { id: "long", name: "Long chat", initials: "LC", color: "#ccc", preview: "x", at: now, unread: 0, messages };
  await seedStorageOnce(page, {
    "bbchat.local.v2": JSON.stringify({ version: 2, chats: [chat], statuses: [], connectionEvents: [], contacts: [], profileName: "" }),
  });
  await openApp(page);
  await openChat(page, "Long chat");
  await expect(page.getByText("Message number 59", { exact: true })).toBeInViewport();
  await expect(page.getByText("Message number 0", { exact: true })).not.toBeInViewport();
});

test("one tap does not react; the long-press menu does (BB-28)", async ({ page }) => {
  await openApp(page);
  await openChat(page, "Ama Mensah");
  const bubble = page.getByText("Bring me two loaves of tea bread 🍞");
  await bubble.click();
  await expect(page.getByText("❤️")).toHaveCount(0);
  await bubble.click({ delay: 900 });
  await expect(page.getByText("Message options")).toBeVisible();
  await page.getByRole("button", { name: "React with 👍" }).click();
  await expect(page.getByText("Message options")).toBeHidden();
  await expect(page.getByText("👍")).toHaveCount(1);
  await expect(page.getByText("👍")).toBeVisible();
});

test("saved data that can't be read is kept, not overwritten (BB-21)", async ({ page }) => {
  const broken = JSON.stringify({ version: 2, chats: [{ id: "x", name: "My real chat" }] });
  await seedStorageOnce(page, { "bbchat.local.v2": broken });
  await openApp(page);
  await expect(page.getByText(/A copy of the saved data was kept/)).toBeVisible();
  const backups = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("bbchat.local.backup."))
      .map((k) => localStorage.getItem(k)),
  );
  expect(backups).toEqual([broken]);
});

test("chats saved by the first version are converted (BB-27)", async ({ page }) => {
  const v1 = {
    chats: [
      {
        id: "maya", name: "Maya Chen", initials: "MC", color: "#EBC4B5", preview: "See you", time: "Yesterday", unread: 0, online: true,
        messages: [{ id: "1", text: "See you tomorrow", time: "Yesterday", fromMe: false }],
      },
    ],
    statuses: [],
    connectionEvents: [],
  };
  await seedStorageOnce(page, { "bbchat.local.v1": JSON.stringify(v1) });
  await openApp(page);
  await expect(row(page, "Maya Chen")).toContainText("Yesterday");
  await openChat(page, "Maya Chen");
  await expect(page.getByText("See you tomorrow")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("bbchat.local.v1"))).not.toBeNull();
});

test("the dashboard has no Bitcoin card (BB-23)", async ({ page }) => {
  await openApp(page);
  await page.getByRole("tab", { name: "Dashboard" }).click();
  await page.getByPlaceholder("Create password (8+ characters)").fill("tema-2026");
  await page.getByPlaceholder("Confirm password").fill("tema-2026");
  await page.getByRole("button", { name: "Set password" }).click();
  await expect(page.getByText("Chat activity on this phone.")).toBeVisible();
  await expect(page.getByText(/Bitcoin|BTC/)).toHaveCount(0);
});

test("the profile links to the privacy policy and terms", async ({ page, context }) => {
  // the website isn't live in tests: answer for it
  await context.route("https://bbchat.benbaxco.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Privacy policy</h1>" }));
  await openApp(page);
  await page.getByRole("button", { name: "Open your profile" }).click();
  const link = page.getByRole("link", { name: /Privacy policy and terms/ });
  await expect(link).toBeVisible();
  const [popup] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  expect(popup.url()).toBe("https://bbchat.benbaxco.com/privacy");
});
