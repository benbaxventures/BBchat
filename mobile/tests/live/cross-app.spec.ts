// Live mode, end to end, across both apps: Yaw on the mobile app, Akosua on the web app.
// Uses the local backend's test numbers +233 20 000 0004…0006 (code 123456, no SMS is sent);
// the web app's own live test uses 0001…0003.
import { devices, expect, test, type Locator, type Page } from "@playwright/test";

const MOBILE = "http://127.0.0.1:4186";
const WEB = "http://localhost:4174";
const run = Date.now().toString(36); // unique text per run (the local database keeps old runs)
// A real 1×1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const SIGNED = "/storage/v1/object/sign/chat-media/";

// ---------------------------------------------------------------- the mobile app
async function signInMobile(page: Page, localNumber: string, name: string) {
  await page.goto(MOBILE);
  await expect(page.getByText("Welcome to BBchat")).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Phone number", { exact: true }).fill(localNumber);
  await expect(page.getByText(/We’ll text \+233 20 000/)).toBeVisible();
  await page.getByRole("button", { name: "Send code" }).click();
  await page.getByLabel("6-digit code").fill("123456"); // verifies by itself at 6 digits
  const nameBox = page.getByLabel("Your name");
  const connected = page.getByText("Connected", { exact: true });
  await expect(nameBox.or(connected)).toBeVisible({ timeout: 20_000 });
  if (await nameBox.isVisible()) {
    await nameBox.fill(name);
    await page.getByRole("button", { name: "Continue" }).click();
  }
  await expect(connected).toBeVisible({ timeout: 20_000 });
}

async function sendMobile(page: Page, text: string) {
  await page.getByPlaceholder("Message").fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
}

const mobileRow = (page: Page, name: RegExp) => page.getByRole("button", { name }).first();

// ---------------------------------------------------------------- the web app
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
const webList = (page: Page) => page.getByRole("complementary");

async function openWebChat(page: Page, name: RegExp) {
  const back = page.getByRole("button", { name: "Back to chats" });
  if (await back.isVisible()) await back.click();
  await webList(page).getByRole("button", { name }).first().click();
}

async function sendWeb(page: Page, text: string) {
  const box = visible(page.getByPlaceholder("Type a message"));
  await box.fill(text);
  await box.press("Enter");
}

test("a phone and the web chat live, one-to-one and in a group", async ({ browser }) => {
  const where = { timezoneId: "Africa/Accra", locale: "en-GB" };
  // Akosua on a laptop (the web app's desktop layout), Yaw on an Android phone near Tema.
  const akosua = await (await browser.newContext({ ...where, permissions: ["microphone"] })).newPage();
  const yaw = await (
    await browser.newContext({
      ...devices["Pixel 7"],
      ...where,
      permissions: ["geolocation", "microphone"],
      geolocation: { latitude: 5.6698, longitude: -0.0166 },
    })
  ).newPage();
  await signInWeb(akosua, "020 000 0005", "Akosua");
  await signInMobile(yaw, "020 000 0004", "Yaw");

  // The phone app refuses a number that isn't on BBchat, with a clear message.
  await yaw.getByRole("button", { name: "New chat" }).click();
  await yaw.getByLabel("Phone number to chat with").fill("020 999 9999");
  await yaw.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(yaw.getByRole("alert")).toContainText("isn’t on BBchat yet");

  // Yaw starts a chat with Akosua by number and says hello from the phone.
  await yaw.getByLabel("Phone number to chat with").fill("020 000 0005");
  await yaw.getByRole("button", { name: "Chat", exact: true }).click();
  await expect(yaw.getByText("+233 20 000 0005")).toBeVisible();
  await expect(yaw.getByText(/not end-to-end encrypted/)).toBeVisible();
  const hello = `Hello Akosua, from the phone (${run})`;
  await sendMobile(yaw, hello);
  await expect(yaw.getByText(hello)).toBeVisible();
  await expect(yaw.getByText(/Sending…/)).toHaveCount(0, { timeout: 10_000 });
  await expect(yaw.getByText(/✓/).last()).toBeVisible();

  // Akosua sees it arrive on the web without reloading, and replies.
  await expect(webList(akosua).getByRole("button", { name: /Yaw/ }).first()).toContainText(hello, { timeout: 15_000 });
  await openWebChat(akosua, /Yaw/);
  await expect(visible(akosua.locator("section").getByText(hello))).toBeVisible();
  const reply = `Hi Yaw, from the web (${run})`;
  await sendWeb(akosua, reply);

  // Yaw sees the reply live in the open chat, with no reload.
  await expect(yaw.getByText(reply)).toBeVisible({ timeout: 15_000 });

  // Yaw shares his location; it reaches the web app as a message.
  await yaw.getByRole("button", { name: "Attach a photo, file or location" }).click();
  await yaw.getByRole("button", { name: "Share current location" }).click();
  await expect(visible(akosua.locator("section").getByText(/My current location/))).toBeVisible({ timeout: 15_000 });

  // Yaw sends a photo from his phone; it reaches the web through storage.
  await yaw.getByRole("button", { name: "Attach a photo, file or location" }).click();
  const [chooser] = await Promise.all([
    yaw.waitForEvent("filechooser"),
    yaw.getByRole("button", { name: "Choose from library" }).click(),
  ]);
  await chooser.setFiles({ name: "harbour.png", mimeType: "image/png", buffer: PNG });
  await expect(yaw.getByText(/Sending…/)).toHaveCount(0, { timeout: 15_000 });
  const photoOnWeb = visible(akosua.locator("section").getByAltText("Photo"));
  await expect(photoOnWeb).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => photoOnWeb.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  expect(await photoOnWeb.getAttribute("src")).toContain(SIGNED);

  // Akosua sends a photo from the web; the phone shows it.
  await akosua.getByLabel("Choose a photo to send").first().setInputFiles({ name: "fish.png", mimeType: "image/png", buffer: PNG });
  const photoOnPhone = yaw.locator(`img[src*="${SIGNED}"]`).last();
  await expect(photoOnPhone).toBeAttached({ timeout: 15_000 });
  await expect.poll(() => photoOnPhone.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);

  // Voice notes both ways: recorded on the web, played on the phone, and the other way round.
  await visible(akosua.getByRole("button", { name: "Record voice note" })).click();
  await akosua.waitForTimeout(1600);
  await visible(akosua.getByRole("button", { name: "Stop and send voice note" })).click();
  await expect(yaw.getByRole("button", { name: "Play voice message" }).last()).toBeVisible({ timeout: 15_000 });
  // Its length comes from the message: a browser recording (WebM) can't tell the phone's player how long it is.
  await expect(yaw.getByText(/^0:0[1-3]$/).last()).toBeVisible();
  await expect(yaw.getByText(/Infinity|NaN/)).toHaveCount(0);
  await yaw.getByRole("button", { name: "Record voice message" }).click();
  await yaw.waitForTimeout(1600);
  await yaw.getByRole("button", { name: "Stop recording voice message" }).click();
  await expect(yaw.getByText(/Sending…/)).toHaveCount(0, { timeout: 15_000 });
  // (Akosua's own note plays from her local copy; the phone's comes from storage.)
  const noteOnWeb = akosua.locator(`section audio[src*="${SIGNED}"]`).first();
  await expect(noteOnWeb).toBeAttached({ timeout: 15_000 });
  const fetched = await akosua.evaluate(async (url) => {
    const r = await fetch(url);
    return { status: r.status, type: r.headers.get("content-type"), size: (await r.arrayBuffer()).byteLength };
  }, (await noteOnWeb.getAttribute("src"))!);
  expect(fetched).toMatchObject({ status: 200 });
  expect(fetched.type).toMatch(/^audio\//);
  expect(fetched.size).toBeGreaterThan(500);

  // While Yaw is on his chat list, a new message shows as unread there.
  await yaw.getByRole("button", { name: "Back to chats" }).click();
  const later = `Are you at the harbour? (${run})`;
  await sendWeb(akosua, later);
  const row = mobileRow(yaw, /^Akosua/);
  await expect(row).toContainText(later, { timeout: 15_000 });
  await expect(row).toHaveAccessibleName(/1 unread/);

  // Yaw makes a group from numbers; the one not on BBchat is reported, not added.
  await yaw.getByRole("button", { name: "New chat" }).click();
  await yaw.getByRole("button", { name: "Create a group" }).click();
  const title = `Harbour ${run}`;
  await yaw.getByLabel("Group name").fill(title);
  await yaw.getByLabel("Phone numbers of the people to add").fill("020 000 0005, 020 000 0006");
  await yaw.getByRole("button", { name: "Create group" }).click();
  await expect(yaw.getByText(/Not on BBchat yet, so not added: \+233 20 000 0006/)).toBeVisible({ timeout: 15_000 });
  await expect(yaw.getByText("2 members")).toBeVisible();
  const groupHello = `Fresh tilapia at 6 (${run})`;
  await sendMobile(yaw, groupHello);

  // Akosua gets the group and the message, with Yaw's name on it.
  await openWebChat(akosua, new RegExp(title));
  await expect(visible(akosua.locator("section").getByText(groupHello))).toBeVisible({ timeout: 15_000 });
  const groupReply = `I'll take 10 kg (${run})`;
  await sendWeb(akosua, groupReply);
  await expect(yaw.getByText(groupReply)).toBeVisible({ timeout: 15_000 });
  await expect(yaw.getByText("Akosua", { exact: true }).last()).toBeVisible();

  // Signing out on the phone returns to the sign-in screen.
  await yaw.getByRole("button", { name: "Back to chats" }).click();
  await yaw.getByRole("button", { name: "Open your profile" }).click();
  await yaw.getByRole("button", { name: "Sign out" }).click();
  await expect(yaw.getByText("Welcome to BBchat")).toBeVisible();
});
