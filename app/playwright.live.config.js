// Live-mode browser tests: two people chatting through the local backend (supabase/local).
// Start the backend first (supabase/local/up.sh), then: npm run test:live
import { defineConfig, devices } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";

const envFile = new URL("../supabase/local/.env", import.meta.url);
const local = existsSync(envFile)
  ? Object.fromEntries(
      readFileSync(envFile, "utf8")
        .split("\n")
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    )
  : {};
const SUPABASE_URL =
  process.env.BBCHAT_SUPABASE_URL ?? "http://localhost:54321";
const SUPABASE_ANON_KEY =
  process.env.BBCHAT_SUPABASE_ANON_KEY ?? local.ANON_KEY ?? "";
const PORT = 4174;

export default defineConfig({
  testDir: "tests/live",
  timeout: 90_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [
        ["list"],
        ["html", { open: "never", outputFolder: "playwright-report-live" }],
      ]
    : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    timezoneId: "Africa/Accra",
    locale: "en-GB",
    ...devices["Pixel 7"],
    // A fake microphone (a test tone) so voice notes can be recorded in the tests.
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
      ],
    },
  },
  webServer: {
    command: `npx vite build --outDir dist-live && npx vite preview --outDir dist-live --port ${PORT} --strictPort`,
    env: {
      VITE_SUPABASE_URL: SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: SUPABASE_ANON_KEY,
      // push notifications (tests/live/push.spec.js)
      VITE_VAPID_PUBLIC_KEY:
        process.env.BBCHAT_VAPID_PUBLIC_KEY ?? local.VAPID_PUBLIC_KEY ?? "",
    },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
