// Live mode: "Delete my account" removes the account, its messages and its photos from the
// server, and the number can sign up again as a new person.
// Uses test numbers +233 20 000 0020 (Efua, deletes her account) and 0021 (Fiifi), code 123456.
import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";

const run = Date.now().toString(36);
const SUPABASE_URL =
  process.env.BBCHAT_SUPABASE_URL ?? "http://localhost:54321";
const envFile = new URL("../../../supabase/local/.env", import.meta.url);
const SERVICE_KEY =
  process.env.BBCHAT_SERVICE_ROLE_KEY ??
  (existsSync(envFile)
    ? readFileSync(envFile, "utf8").match(/^SERVICE_ROLE_KEY=(.*)$/m)?.[1]
    : "");
const adminHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
};
// A real 1×1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function admin(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: adminHeaders,
  });
  expect(res.status).toBe(200);
  return res.json();
}

/** The files stored in a chat's folder (Storage API, as BENBAX's dashboard sees them). */
async function filesIn(chatId) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/list/chat-media`, {
    method: "POST",
    headers: { ...adminHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: `${chatId}/`, limit: 100 }),
  });
  expect(res.status).toBe(200);
  return (await res.json()).map((f) => f.name);
}

async function signIn(page, localNumber, name) {
  await page.goto("/");
  await page.getByRole("button", { name: /Agree and Continue/ }).click();
  await page.getByLabel("PHONE NUMBER").fill(localNumber);
  await page.getByRole("button", { name: /Next/ }).click();
  await page.getByLabel("Digit 1 of 6").pressSequentially("123456");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  const nameBox = page.getByPlaceholder("e.g. BENBAX");
  const connected = page.getByText("Connected", { exact: true });
  await expect(nameBox.or(connected)).toBeVisible({ timeout: 15_000 });
  if (await nameBox.isVisible()) {
    await nameBox.fill(name);
    await page.getByRole("button", { name: /Enter BBchat/ }).click();
  }
  await expect(connected).toBeVisible({ timeout: 15_000 });
}

const visible = (locator) => locator.filter({ visible: true }).first();

test("delete my account: everything goes, and the number can start again", async ({
  browser,
}) => {
  const efua = await (await browser.newContext()).newPage();
  const fiifi = await (await browser.newContext()).newPage();
  await signIn(efua, "020 000 0020", "Efua");
  await signIn(fiifi, "020 000 0021", "Fiifi");

  // Efua writes to Fiifi and sends a photo
  await efua.getByRole("button", { name: "New chat" }).click();
  await efua.getByLabel(/THEIR PHONE NUMBER/).fill("020 000 0021");
  await efua.getByRole("button", { name: "Start chat" }).click();
  const hello = `Bye for now (${run})`;
  const box = visible(efua.getByPlaceholder("Type a message"));
  await box.fill(hello);
  await box.press("Enter");
  await efua
    .getByLabel("Choose a photo to send")
    .first()
    .setInputFiles({ name: "goodbye.png", mimeType: "image/png", buffer: PNG });
  await expect(efua.getByText("Sending…")).toHaveCount(0, { timeout: 15_000 });
  await visible(
    fiifi.getByRole("complementary").getByRole("button", { name: /Efua/ }),
  ).click();
  await expect(visible(fiifi.locator("section").getByText(hello))).toBeVisible({
    timeout: 15_000,
  });

  const [{ id: efuaId }] = await admin(
    `profiles?select=id&phone=eq.${encodeURIComponent("+233200000020")}`,
  );
  const chats = await admin(`chat_members?select=chat_id&user_id=eq.${efuaId}`);
  const chatId = chats.map((c) => c.chat_id).at(-1);
  await expect.poll(() => filesIn(chatId)).toHaveLength(1);

  // Settings → Delete my account → type DELETE
  await efua.getByRole("button", { name: "Back to chats" }).click();
  await efua
    .getByRole("navigation")
    .getByRole("button", { name: "Settings" })
    .click();
  await efua.getByRole("button", { name: "Delete my account" }).click();
  await expect(
    efua.getByRole("heading", { name: "Delete my account" }),
  ).toBeVisible();
  const confirm = efua.getByRole("button", { name: "Yes, delete my account" });
  await expect(confirm).toBeDisabled();
  await efua.getByLabel("TYPE DELETE TO CONFIRM").fill("delete");
  await confirm.click();

  // Back to the start, signed out
  await expect(
    efua.getByRole("button", { name: /Agree and Continue/ }),
  ).toBeVisible({ timeout: 20_000 });

  // Gone from the server: profile, messages, photo
  expect(
    await admin(
      `profiles?select=id&phone=eq.${encodeURIComponent("+233200000020")}`,
    ),
  ).toEqual([]);
  expect(await admin(`messages?select=id&sender_id=eq.${efuaId}`)).toEqual([]);
  expect(await filesIn(chatId)).toEqual([]);

  // Fiifi keeps the chat, without Efua's messages
  await fiifi.reload();
  await expect(fiifi.getByText("Connected", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(fiifi.getByText(hello)).toHaveCount(0);

  // The same number can sign up again, as a new person
  await efua.getByRole("button", { name: /Agree and Continue/ }).click();
  await efua.getByLabel("PHONE NUMBER").fill("020 000 0020");
  await efua.getByRole("button", { name: /Next/ }).click();
  await efua.getByLabel("Digit 1 of 6").pressSequentially("123456");
  await efua.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(efua.getByPlaceholder("e.g. BENBAX")).toBeVisible({
    timeout: 15_000,
  });
});
