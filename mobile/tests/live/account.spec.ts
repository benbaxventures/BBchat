// Live mode: "Delete my account" in the phone app removes the account and its messages from the
// server, and signs out.
// Uses test numbers +233 20 000 0022 (Kwaku, phone) and 0023 (Akua, web), code 123456.
import { devices, expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const MOBILE = "http://127.0.0.1:4186";
const WEB = "http://localhost:4174";
const SUPABASE_URL = process.env.BBCHAT_SUPABASE_URL ?? "http://localhost:54321";
const envFile = resolve(process.cwd(), "../supabase/local/.env");
const SERVICE_KEY =
  process.env.BBCHAT_SERVICE_ROLE_KEY ?? (existsSync(envFile) ? readFileSync(envFile, "utf8").match(/^SERVICE_ROLE_KEY=(.*)$/m)?.[1] ?? "" : "");
const run = Date.now().toString(36);

async function admin<T>(path: string): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
  expect(res.status).toBe(200);
  return (await res.json()) as T;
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

test("delete my account from the phone app", async ({ browser }) => {
  const where = { timezoneId: "Africa/Accra", locale: "en-GB" };
  const akua = await (await browser.newContext(where)).newPage();
  const kwaku = await (await browser.newContext({ ...devices["Pixel 7"], ...where })).newPage();
  await signInWeb(akua, "020 000 0023", "Akua");
  await signInMobile(kwaku, "020 000 0022", "Kwaku");

  await kwaku.getByRole("button", { name: "New chat" }).click();
  await kwaku.getByLabel("Phone number to chat with").fill("020 000 0023");
  await kwaku.getByRole("button", { name: "Chat", exact: true }).click();
  const text = `Leaving BBchat today (${run})`;
  await kwaku.getByPlaceholder("Message").fill(text);
  await kwaku.getByRole("button", { name: "Send message" }).click();
  await expect(akua.getByRole("complementary").getByText(text)).toBeVisible({ timeout: 15_000 });
  const [{ id }] = await admin<{ id: string }[]>(`profiles?select=id&phone=eq.${encodeURIComponent("+233200000022")}`);

  await kwaku.getByRole("button", { name: "Back to chats" }).click();
  await kwaku.getByRole("button", { name: "Open your profile" }).click();
  await kwaku.getByRole("button", { name: "Delete my account" }).click();
  const confirm = kwaku.getByRole("button", { name: "Yes, delete my account" });
  await expect(confirm).toBeDisabled();
  await kwaku.getByLabel("Type DELETE to confirm").fill("DELETE");
  await confirm.click();

  await expect(kwaku.getByText("Welcome to BBchat")).toBeVisible({ timeout: 20_000 });
  expect(await admin(`profiles?select=id&id=eq.${id}`)).toEqual([]);
  expect(await admin(`messages?select=id&sender_id=eq.${id}`)).toEqual([]);
});
