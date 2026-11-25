// Live mode: photos and voice notes go through the backend's private storage and reach the
// other person. Uses test numbers +233 20 000 0007 (Efua) and 0008 (Kojo), code 123456.
import { test, expect } from "@playwright/test";

const run = Date.now().toString(36);
// A real 1×1 PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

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

test("a photo and a voice note reach the other person", async ({ browser }) => {
  const efua = await (
    await browser.newContext({ permissions: ["microphone"] })
  ).newPage();
  const kojo = await (await browser.newContext()).newPage();
  await signIn(efua, "020 000 0007", "Efua");
  await signIn(kojo, "020 000 0008", "Kojo");

  await efua.getByRole("button", { name: "New chat" }).click();
  await efua.getByLabel(/THEIR PHONE NUMBER/).fill("020 000 0008");
  await efua.getByRole("button", { name: "Start chat" }).click();
  const hello = `Photo coming (${run})`;
  const box = visible(efua.getByPlaceholder("Type a message"));
  await box.fill(hello);
  await box.press("Enter");

  // Efua sends a photo; it shows at once on her side and is stored.
  await efua
    .getByLabel("Choose a photo to send")
    .first()
    .setInputFiles({ name: "harbour.png", mimeType: "image/png", buffer: PNG });
  await expect(
    visible(efua.locator("section").getByAltText("Photo")),
  ).toBeVisible();
  await expect(efua.getByText("Sending…")).toHaveCount(0, { timeout: 15_000 });

  // Kojo opens the chat: the photo loads through a signed link from storage.
  await visible(
    kojo.getByRole("complementary").getByRole("button", { name: /Efua/ }),
  ).click();
  await expect(visible(kojo.locator("section").getByText(hello))).toBeVisible({
    timeout: 15_000,
  });
  const photo = visible(kojo.locator("section").getByAltText("Photo"));
  await expect(photo).toBeVisible({ timeout: 15_000 });
  await expect
    .poll(() => photo.evaluate((img) => img.naturalWidth), { timeout: 15_000 })
    .toBeGreaterThan(0);
  expect(await photo.getAttribute("src")).toContain(
    "/storage/v1/object/sign/chat-media/",
  );

  // Efua records a voice note (tap the mic, talk, tap again) and Kojo gets it live.
  await visible(
    efua.getByRole("button", { name: "Record voice note" }),
  ).click();
  await expect(
    efua.getByRole("status").filter({ hasText: "Recording" }),
  ).toBeVisible();
  await efua.waitForTimeout(1600);
  await visible(
    efua.getByRole("button", { name: "Stop and send voice note" }),
  ).click();
  await expect(efua.getByText("Sending…")).toHaveCount(0, { timeout: 15_000 });
  const note = visible(kojo.locator("section").getByLabel(/^Voice message/));
  await expect(note).toBeAttached({ timeout: 15_000 });
  const src = await note.getAttribute("src");
  expect(src).toContain("/storage/v1/object/sign/chat-media/");
  const fetched = await kojo.evaluate(async (url) => {
    const r = await fetch(url);
    return {
      status: r.status,
      type: r.headers.get("content-type"),
      size: (await r.arrayBuffer()).byteLength,
    };
  }, src);
  expect(fetched.status).toBe(200);
  expect(fetched.type).toMatch(/^audio\//);
  expect(fetched.size).toBeGreaterThan(500);
});
