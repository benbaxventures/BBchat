// Live mode: muting a chat on the phone app is saved on the server, so the chat stays quiet when
// BBchat is closed (no push) and on every device.
// Uses test numbers +233 20 000 0018 (Kojo, phone) and 0019 (Akosua, web), code 123456.
import { devices, expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const MOBILE = "http://127.0.0.1:4186";
const WEB = "http://localhost:4174";
const SUPABASE_URL = process.env.BBCHAT_SUPABASE_URL ?? "http://localhost:54321";
const envFile = resolve(process.cwd(), "../supabase/local/.env");
const SERVICE_KEY =
  process.env.BBCHAT_SERVICE_ROLE_KEY ?? (existsSync(envFile) ? readFileSync(envFile, "utf8").match(/^SERVICE_ROLE_KEY=(.*)$/m)?.[1] ?? "" : "");

async function admin<T>(path: string): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
  expect(res.status).toBe(200);
  return (await res.json()) as T;
}

/** Kojo's chats and whether he muted them, as stored on the server. */
async function kojoMuted(): Promise<boolean[]> {
  const [kojo] = await admin<{ id: string }[]>(`profiles?select=id&phone=eq.${encodeURIComponent("+233200000018")}`);
  return (await admin<{ muted: boolean }[]>(`chat_members?select=muted&user_id=eq.${kojo.id}`)).map((m) => m.muted);
}

async function signInMobile(page: Page, localNumber: string, name: string) {
  await page.goto(MOBILE);
  await expect(page.getByText("Welcome to BBchat")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Phone number", { exact: true }).fill(localNumber);
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill("123456");
  const nameBox = page.getByLabel("Your name");
  const connected = page.getByText("Connected", { exact: true });
  await expect(nameBox.or(connected)).toBeVisible({ timeout: 20_000 });
  if (await nameBox.isVisible()) {
    await nameBox.fill(name);
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await expect(connected).toBeVisible({ timeout: 20_000 });
}

async function signInWeb(page: Page, localNumber: string, name: string) {
  await page.goto(WEB);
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

test("muting a chat on the phone is saved on the server", async ({ browser }) => {
  const where = { timezoneId: "Africa/Accra", locale: "en-GB" };
  const akosua = await (await browser.newContext(where)).newPage();
  const kojo = await (await browser.newContext({ ...devices["Pixel 7"], ...where })).newPage();
  await signInWeb(akosua, "020 000 0019", "Akosua");
  await signInMobile(kojo, "020 000 0018", "Kojo");

  await kojo.getByRole("button", { name: "New chat" }).click();
  await kojo.getByLabel("Phone number to chat with").fill("020 000 0019");
  await kojo.getByRole("button", { name: "Chat", exact: true }).click();
  await expect.poll(kojoMuted).toEqual([false]);

  await kojo.getByRole("button", { name: "Chat options" }).click();
  await kojo.getByRole("button", { name: "Mute notifications" }).click();
  await expect(kojo.getByText("Akosua muted. No notifications from this chat.")).toBeVisible();
  await expect.poll(kojoMuted).toEqual([true]);

  // Still muted after the app restarts: the setting comes from the server
  await kojo.reload();
  await expect(kojo.getByText("Connected", { exact: true })).toBeVisible({ timeout: 20_000 });
  await kojo.getByRole("button", { name: /^Akosua\./ }).click();
  await kojo.getByRole("button", { name: "Chat options" }).click();
  await kojo.getByRole("button", { name: "Unmute notifications" }).click();
  await expect(kojo.getByText("Akosua: notifications on.")).toBeVisible();
  await expect.poll(kojoMuted).toEqual([false]);
});
