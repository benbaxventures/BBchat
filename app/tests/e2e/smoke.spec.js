// BB-20: the paths people use most, checked in a real browser on every push.
// Covers BB-16 (safe areas), BB-17 (phone + code), BB-18 (notifications, chat lock),
// BB-19 (dates), BB-07 (saved after reload) and BB-04 (theme).
import { test, expect } from "@playwright/test";

// The chat pane exists twice (phone and desktop layouts; one is hidden), so pick the visible one.
const visible = (locator) => locator.filter({ visible: true }).first();

// Sign in as a new visitor. Returns when the chats are showing.
async function signIn(page, { phone = "0241234567", name = "Ama Test" } = {}) {
  await page.goto("/");
  await page.getByRole("button", { name: /Agree and Continue/ }).click();
  await page.getByLabel("PHONE NUMBER").fill(phone);
  await expect(page.getByText("+233 24 123 4567")).toBeVisible();
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(
    page.getByRole("heading", { name: "Verify +233 24 123 4567" }),
  ).toBeVisible();
  // BB-17: one paste fills all six boxes
  await page.getByLabel("Digit 1 of 6").focus();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData("text/plain", "Your code is 123456");
    document.activeElement.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: dt,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  for (let i = 1; i <= 6; i++)
    await expect(page.getByLabel(`Digit ${i} of 6`)).toHaveValue(String(i));
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await page.getByPlaceholder("e.g. BENBAX").fill(name);
  await page.getByRole("button", { name: /Enter BBchat/ }).click();
  await expect(page.getByText("Demo mode • local only")).toBeVisible();
}

// On phones one chat is already open full-screen after sign-in: go back to the list first.
async function openChat(page, name) {
  const back = page.getByRole("button", { name: "Back to chats" });
  if (await back.isVisible()) await back.click();
  await page.getByRole("complementary").getByRole("button", { name }).click();
}

async function openSettings(page, isMobile) {
  if (isMobile)
    await page
      .getByRole("navigation")
      .getByRole("button", { name: "Settings" })
      .click();
  else {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
}

test("BB-16: notch-safe layout, no broken CSS variable", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    "content",
    /viewport-fit=cover/,
  );
  // the splash keeps its 1.5rem padding (the undefined variable used to reset it to 0)
  const pad = await page
    .locator(".safe-pad")
    .evaluate((el) => getComputedStyle(el).paddingTop);
  expect(pad).toBe("24px");
});

test("BB-17: phone number rules and code box labels", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Agree and Continue/ }).click();
  await page.getByLabel("PHONE NUMBER").fill("05412345");
  await page.getByRole("button", { name: /Next/ }).click();
  await expect(page.getByRole("alert")).toContainText("9 digits after +233");
  await page.getByLabel("PHONE NUMBER").fill("054 123 4567");
  await expect(page.getByText("We’ll verify +233 54 123 4567")).toBeVisible();
  await page.getByRole("button", { name: /Next/ }).click();
  const first = page.getByLabel("Digit 1 of 6");
  await expect(first).toHaveAttribute("autocomplete", "one-time-code");
  await expect(
    page.getByRole("group", { name: "6-digit code" }).getByRole("textbox"),
  ).toHaveCount(6);
  // typing still moves box to box
  await first.pressSequentially("123456");
  await expect(page.getByLabel("Digit 6 of 6")).toHaveValue("6");
});

test("sign in, send a message, reload, change theme", async ({
  page,
  isMobile,
}) => {
  await signIn(page);
  await openChat(page, /BENBAX Family/);
  // BB-19: dated from today, not fixed times
  await expect(visible(page.getByText("Today", { exact: true }))).toBeVisible();
  const box = visible(page.getByPlaceholder("Type a message"));
  await box.fill("Hello from the smoke test");
  await box.press("Enter");
  await expect(
    visible(page.getByText("Hello from the smoke test")),
  ).toBeVisible();
  await expect(page.locator(".typing")).toHaveCount(0, { timeout: 5000 });

  await page.reload(); // BB-07: still signed in, message kept
  await expect(page.getByText("Demo mode • local only")).toBeVisible({
    timeout: 5000,
  });
  await openChat(page, /BENBAX Family/);
  await expect(
    visible(page.getByText("Hello from the smoke test")),
  ).toBeVisible();

  await openSettings(page, isMobile); // BB-04
  const dark = await page.evaluate(() =>
    document.documentElement.classList.contains("dark"),
  );
  await page.getByRole("button", { name: /^Theme/ }).click();
  expect(
    await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    ),
  ).toBe(!dark);
});

test("BB-19: scheduler starts in the future and sends when due", async ({
  page,
}) => {
  await page.clock.install();
  await signIn(page);
  await openChat(page, /Ventures Group/);
  await visible(
    page.getByRole("button", { name: "Schedule", exact: true }),
  ).click();
  // the sample scheduled message is dated tomorrow, not a fixed past date
  await expect(page.getByText(/To Tema Traders • Tomorrow • /)).toBeVisible();
  const date = await page.getByLabel("Date").inputValue();
  const time = await page.getByLabel("Time").inputValue();
  const at = await page.evaluate(
    ([d, t]) => new Date(`${d}T${t}`).getTime(),
    [date, time],
  );
  const now = await page.evaluate(() => Date.now());
  expect(at - now).toBeGreaterThan(55 * 60 * 1000);
  expect(at - now).toBeLessThanOrEqual(65 * 60 * 1000);
  await page.getByRole("button", { name: "Schedule message" }).click();
  await page.clock.fastForward("01:06:00");
  await expect(
    visible(page.locator("section").getByText("BENBAX weekly update")),
  ).toBeVisible();
});

test("BB-18: notifications ask the browser and report the answer", async ({
  page,
  context,
  isMobile,
}) => {
  await signIn(page);
  await openSettings(page, isMobile);
  // headless browsers start with notifications blocked
  await expect(
    page.getByRole("button", { name: /^Notifications/ }),
  ).toContainText(/Off|Blocked/);
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(
    page.getByText(/Notifications are blocked|Notifications on/),
  ).toBeVisible();
  await context.grantPermissions(["notifications"]);
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(
    page.getByRole("button", { name: /^Notifications/ }),
  ).toContainText("On");
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(
    page.getByRole("button", { name: /^Notifications/ }),
  ).toContainText("Off");
});

test("BB-18: chat lock with a PIN", async ({ page, isMobile }) => {
  await signIn(page);
  await openSettings(page, isMobile);
  await page.getByRole("button", { name: /Chat lock/ }).click();
  await page.getByLabel("New PIN").fill("4821");
  await page.getByLabel("Repeat PIN").fill("4822");
  await page.getByRole("button", { name: "Turn on chat lock" }).click();
  await expect(page.getByRole("alert")).toHaveText("The two PINs don’t match.");
  await page.getByLabel("Repeat PIN").fill("4821");
  await page.getByRole("button", { name: "Turn on chat lock" }).click();
  await expect(page.getByRole("button", { name: /Chat lock/ })).toContainText(
    "On",
  );
  // the PIN itself is never saved on the device
  expect(
    await page.evaluate(() => localStorage.getItem("bbchat:v1")),
  ).not.toContain('"4821"');

  await page.reload();
  await expect(
    page.getByRole("heading", { name: "BBchat is locked" }),
  ).toBeVisible({ timeout: 5000 });
  await expect(page.getByText("BENBAX Family")).toHaveCount(0);
  await page.getByLabel("PIN").fill("0000");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByRole("alert")).toContainText("Wrong PIN");
  await page.getByLabel("PIN").fill("4821");
  await page.getByRole("button", { name: "Unlock" }).click();
  await expect(page.getByText("Demo mode • local only")).toBeVisible();
});

test("BB-15: without a Measurement ID nothing is loaded and no banner is shown", async ({
  page,
}) => {
  const google = [];
  page.on("request", (r) => {
    if (/google-analytics|googletagmanager/.test(r.url())) google.push(r.url());
  });
  await signIn(page);
  await expect(
    page.getByRole("dialog", { name: "Usage statistics" }),
  ).toHaveCount(0);
  expect(google).toEqual([]);
});

test("a long chat scrolls inside the window; the message box stays on screen", async ({
  page,
}) => {
  await signIn(page);
  await openChat(page, /Ventures Group/);
  const box = visible(page.getByPlaceholder("Type a message"));
  for (let i = 1; i <= 15; i++) {
    await box.fill(`Long chat ${i}`);
    await box.press("Enter");
  }
  await expect(visible(page.getByText("Long chat 15"))).toBeInViewport();
  await expect(box).toBeInViewport();
  await expect(page.getByText("Demo mode • local only")).toBeInViewport();
  const page_ = await page.evaluate(() => ({
    height: document.scrollingElement.scrollHeight,
    window: innerHeight,
  }));
  expect(page_.height).toBeLessThanOrEqual(page_.window + 1);
});

test("privacy policy and terms: linked before sign-up, readable on their own", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Terms of use" }),
  ).toHaveAttribute("href", "/terms");
  await expect(
    page.getByRole("link", { name: "Privacy policy" }),
  ).toHaveAttribute("href", "/privacy");
  await page.goto("/privacy");
  await expect(
    page.getByRole("heading", { name: "Privacy policy", level: 1 }),
  ).toBeVisible();
  await expect(page.locator(".lead")).toContainText("not end-to-end encrypted");
  await page.getByRole("link", { name: "Terms of use" }).click();
  await expect(
    page.getByRole("heading", { name: "Terms of use", level: 1 }),
  ).toBeVisible();
  await page.getByRole("link", { name: "← Back to BBchat" }).click();
  await expect(
    page.getByRole("button", { name: /Agree and Continue/ }),
  ).toBeVisible();
});
