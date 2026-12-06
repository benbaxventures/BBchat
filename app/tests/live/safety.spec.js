// Live mode: blocking and reporting a person, through the local backend.
// Uses test numbers +233 20 000 0010 (Nana) and 0011 (Abena), code 123456.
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

/** Reports are write-only for people: read them back as the admin (BENBAX's dashboard). */
async function reportsMentioning(text) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/reports?select=reason&reason=ilike.*${encodeURIComponent(text)}*`,
    {
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` },
    },
  );
  expect(res.status).toBe(200);
  return (await res.json()).map((r) => r.reason);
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

async function openChat(page, name) {
  const back = page.getByRole("button", { name: "Back to chats" });
  if (await back.isVisible()) await back.click();
  await page
    .getByRole("complementary")
    .getByRole("button", { name })
    .first()
    .click();
}

async function send(page, text) {
  const box = visible(page.getByPlaceholder("Type a message"));
  await box.fill(text);
  await box.press("Enter");
}

test("block someone, unblock them, and report them to BENBAX", async ({
  browser,
}) => {
  const nana = await (await browser.newContext()).newPage();
  const abena = await (await browser.newContext()).newPage();
  await signIn(nana, "020 000 0010", "Nana");
  await signIn(abena, "020 000 0011", "Abena");

  // Nana starts a chat with Abena
  await nana.getByRole("button", { name: "New chat" }).click();
  await nana.getByLabel(/THEIR PHONE NUMBER/).fill("020 000 0011");
  await nana.getByRole("button", { name: "Start chat" }).click();
  const hello = `Hello Abena (${run})`;
  await send(nana, hello);
  await openChat(abena, /Nana/);
  await expect(visible(abena.locator("section").getByText(hello))).toBeVisible({
    timeout: 15_000,
  });

  // Abena blocks Nana from the contact info: her message box is replaced by a notice.
  await visible(
    abena.getByRole("button", { name: "Contact info: Nana" }),
  ).click();
  await expect(
    abena.getByRole("heading", { name: "Contact info" }),
  ).toBeVisible();
  await abena.getByRole("button", { name: "Block Nana" }).click();
  await expect(
    abena.getByText(
      /You blocked Nana\. They can’t message you or add you to groups\./,
    ),
  ).toBeVisible();
  await abena.getByRole("button", { name: "Unblock Nana" }).waitFor();
  await abena
    .locator(".fixed.inset-0.z-50")
    .click({ position: { x: 5, y: 5 } }); // close the sheet
  await expect(
    visible(abena.getByText("You blocked Nana. They can’t message you.")),
  ).toBeVisible();
  await expect(
    abena.getByPlaceholder("Type a message").filter({ visible: true }),
  ).toHaveCount(0);

  // The server refuses Nana's next message.
  await send(nana, `Are you there? (${run})`);
  await expect(
    nana.getByText("You can’t message this person.").first(),
  ).toBeVisible({ timeout: 15_000 });

  // Abena unblocks; Nana's messages arrive again.
  await visible(abena.getByRole("button", { name: "Unblock" })).click();
  await expect(abena.getByText("You unblocked Nana.")).toBeVisible();
  const again = `Sorry about that (${run})`;
  await send(nana, again);
  await expect(visible(abena.locator("section").getByText(again))).toBeVisible({
    timeout: 15_000,
  });

  // Abena reports Nana, and blocks her at the same time.
  await visible(
    abena.getByRole("button", { name: "Contact info: Nana" }),
  ).click();
  await abena.getByRole("button", { name: "Report Nana" }).click();
  await expect(
    abena.getByRole("heading", { name: "Report Nana" }),
  ).toBeVisible();
  await abena.getByRole("button", { name: "Send report" }).click();
  await expect(abena.getByRole("alert")).toHaveText("Choose what is wrong.");
  await abena.getByLabel("Spam or adverts").check();
  await abena
    .getByLabel("MORE DETAIL (OPTIONAL)")
    .fill(`Keeps sending adverts (${run})`);
  await abena.getByLabel("Also block Nana").check();
  await abena.getByRole("button", { name: "Send report" }).click();
  await expect(
    abena.getByText("Report sent and Nana blocked. BENBAX will review it."),
  ).toBeVisible();
  await expect(
    visible(abena.getByText("You blocked Nana. They can’t message you.")),
  ).toBeVisible();
  expect(await reportsMentioning(run)).toEqual([
    `Spam or adverts: Keeps sending adverts (${run})`,
  ]);
  await visible(abena.getByRole("button", { name: "Unblock" })).click();

  // In a group, anyone can be reported from the group info.
  const title = `Safety ${run}`;
  const back = nana.getByRole("button", { name: "Back to chats" });
  if (await back.isVisible()) await back.click();
  await nana.getByRole("button", { name: "New chat" }).click();
  await nana.getByRole("button", { name: "Group", exact: true }).click();
  await nana.getByLabel("GROUP NAME").fill(title);
  await nana.getByLabel(/PHONE NUMBERS/).fill("020 000 0011");
  await nana.getByRole("button", { name: "Create group" }).click();
  await send(nana, `Welcome to the group (${run})`);
  await openChat(abena, new RegExp(title));
  await visible(
    abena.getByRole("button", { name: `Group info: ${title}` }),
  ).click();
  await expect(
    abena.getByRole("heading", { name: "Group info" }),
  ).toBeVisible();
  await expect(abena.getByText("2 members")).toBeVisible();
  await abena.getByRole("button", { name: "Report Nana" }).click();
  await abena.getByLabel("Scam or fraud").check();
  await abena
    .getByLabel("MORE DETAIL (OPTIONAL)")
    .fill(`Asked for my MoMo PIN (${run})`);
  await abena.getByRole("button", { name: "Send report" }).click();
  await expect(
    abena.getByText("Report sent. BENBAX will review it."),
  ).toBeVisible();
  expect((await reportsMentioning(run)).sort()).toEqual(
    [
      `Scam or fraud: Asked for my MoMo PIN (${run})`,
      `Spam or adverts: Keeps sending adverts (${run})`,
    ].sort(),
  );
});
