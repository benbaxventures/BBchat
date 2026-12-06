// Live mode: blocking and reporting from the phone app, with the other person on the web app.
// Uses test numbers +233 20 000 0012 (Kwesi, phone) and 0013 (Adjoa, web), code 123456.
import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const MOBILE = "http://127.0.0.1:4186";
const WEB = "http://localhost:4174";
const SUPABASE_URL = process.env.BBCHAT_SUPABASE_URL ?? "http://localhost:54321";
const envFile = resolve(process.cwd(), "../supabase/local/.env");
const SERVICE_KEY =
  process.env.BBCHAT_SERVICE_ROLE_KEY ?? (existsSync(envFile) ? readFileSync(envFile, "utf8").match(/^SERVICE_ROLE_KEY=(.*)$/m)?.[1] ?? "" : "");
const run = Date.now().toString(36);

/** Reports are write-only for people: read them back as the admin (BENBAX's dashboard). */
async function reportsMentioning(text: string): Promise<string[]> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/reports?select=reason&reason=ilike.*${encodeURIComponent(text)}*`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { reason: string }[]).map((r) => r.reason);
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

const visible = (locator: Locator) => locator.filter({ visible: true }).first();

async function sendWeb(page: Page, text: string) {
  const box = visible(page.getByPlaceholder("Type a message"));
  await box.fill(text);
  await box.press("Enter");
}

async function sendMobile(page: Page, text: string) {
  await page.getByPlaceholder("Message").fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

test("block and report from the phone app", async ({ browser }) => {
  const where = { timezoneId: "Africa/Accra", locale: "en-GB" };
  const adjoa = await (await browser.newContext(where)).newPage();
  const kwesi = await (await browser.newContext({ ...devices["Pixel 7"], ...where })).newPage();
  await signInWeb(adjoa, "020 000 0013", "Adjoa");
  await signInMobile(kwesi, "020 000 0012", "Kwesi");

  // Kwesi starts a chat with Adjoa
  await kwesi.getByRole("button", { name: "New chat" }).click();
  await kwesi.getByLabel("Phone number to chat with").fill("020 000 0013");
  await kwesi.getByRole("button", { name: "Chat", exact: true }).click();
  await sendMobile(kwesi, `Hi Adjoa (${run})`);
  await adjoa.getByRole("complementary").getByRole("button", { name: /Kwesi/ }).first().click();

  // Kwesi blocks Adjoa from the chat's options: the message box gives way to a notice.
  await kwesi.getByRole("button", { name: "Chat options" }).click();
  await kwesi.getByRole("button", { name: "Block Adjoa" }).click();
  await expect(kwesi.getByText("You blocked Adjoa. They can’t message you or add you to groups.")).toBeVisible();
  await expect(kwesi.getByText("You blocked Adjoa. They can’t message you.", { exact: true })).toBeVisible();
  await expect(kwesi.getByPlaceholder("Message")).toHaveCount(0);

  // The server refuses Adjoa's message.
  await sendWeb(adjoa, `Why? (${run})`);
  await expect(adjoa.getByText("You can’t message this person.").first()).toBeVisible({ timeout: 15_000 });

  // Unblock from the notice; messages flow again.
  await kwesi.getByRole("button", { name: "Unblock" }).click();
  await expect(kwesi.getByText("You unblocked Adjoa.")).toBeVisible();
  const again = `Okay, we can talk (${run})`;
  await sendWeb(adjoa, again);
  await expect(kwesi.getByText(again)).toBeVisible({ timeout: 15_000 });

  // Kwesi reports Adjoa and blocks her in one go.
  await kwesi.getByRole("button", { name: "Chat options" }).click();
  await kwesi.getByRole("button", { name: "Report Adjoa" }).click();
  await kwesi.getByRole("button", { name: "Send report" }).click();
  await expect(kwesi.getByRole("alert").filter({ hasText: "Choose what is wrong." })).toBeVisible();
  await kwesi.getByRole("radio", { name: "Harassment or threats" }).click();
  await kwesi.getByLabel("More detail (optional)").fill(`Rude messages (${run})`);
  await kwesi.getByRole("checkbox", { name: "Also block Adjoa" }).click();
  await kwesi.getByRole("button", { name: "Send report" }).click();
  await expect(kwesi.getByText("Report sent and Adjoa blocked. BENBAX will review it.")).toBeVisible();
  await expect(kwesi.getByText("You blocked Adjoa. They can’t message you.", { exact: true })).toBeVisible();
  expect(await reportsMentioning(run)).toEqual([`Harassment or threats: Rude messages (${run})`]);
  await kwesi.getByRole("button", { name: "Unblock" }).click();

  // In a group: Chat options → Report a member.
  await kwesi.getByRole("button", { name: "Back to chats" }).click();
  await kwesi.getByRole("button", { name: "New chat" }).click();
  await kwesi.getByRole("button", { name: "Create a group" }).click();
  const title = `Safety ${run}`;
  await kwesi.getByLabel("Group name").fill(title);
  await kwesi.getByLabel("Phone numbers of the people to add").fill("020 000 0013");
  await kwesi.getByRole("button", { name: "Create group" }).click();
  await expect(kwesi.getByText("2 members")).toBeVisible({ timeout: 15_000 });
  await kwesi.getByRole("button", { name: "Chat options" }).click();
  await kwesi.getByRole("button", { name: "Report a member" }).click();
  await kwesi.getByRole("button", { name: "Report Adjoa" }).click();
  await kwesi.getByRole("radio", { name: "Spam or adverts" }).click();
  await kwesi.getByLabel("More detail (optional)").fill(`Adverts in the group (${run})`);
  await kwesi.getByRole("button", { name: "Send report" }).click();
  await expect(kwesi.getByText("Report sent. BENBAX will review it.")).toBeVisible();
  expect((await reportsMentioning(run)).sort()).toEqual(
    [`Harassment or threats: Rude messages (${run})`, `Spam or adverts: Adverts in the group (${run})`].sort(),
  );
});
