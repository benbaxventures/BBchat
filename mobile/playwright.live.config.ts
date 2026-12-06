// Live mode across both apps: one person on the mobile app (its web build, phone size) and one
// on the web app, chatting through the local backend (supabase/local).
// Start the backend first (supabase/local/up.sh), then: npm run test:live
import { defineConfig, devices } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const envFile = resolve(process.cwd(), "../supabase/local/.env"); // run from mobile/
const local: Record<string, string> = existsSync(envFile)
  ? Object.fromEntries(
      readFileSync(envFile, "utf8")
        .split("\n")
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
    )
  : {};
const SUPABASE_URL = process.env.BBCHAT_SUPABASE_URL ?? "http://localhost:54321";
const SUPABASE_ANON_KEY = process.env.BBCHAT_SUPABASE_ANON_KEY ?? local.ANON_KEY ?? "";

export default defineConfig({
  testDir: "tests/live",
  timeout: 120_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report-live" }]] : "list",
  use: {
    ...devices["Pixel 7"],
    trace: "off",
    timezoneId: "Africa/Accra",
    locale: "en-GB",
    // A fake microphone (a test tone) so voice notes can be recorded in the tests.
    launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
  },
  webServer: [
    {
      // The mobile app, built for the web with the backend settings.
      command: "npx expo export --platform web --output-dir dist-live --clear && node tests/serve.mjs dist-live 4186",
      env: { EXPO_NO_TELEMETRY: "1", EXPO_PUBLIC_SUPABASE_URL: SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY: SUPABASE_ANON_KEY },
      url: "http://127.0.0.1:4186",
      reuseExistingServer: false,
      timeout: 300_000,
    },
    {
      // The web app (app/), the same way its own live tests build it.
      command: "npx vite build --outDir dist-live && npx vite preview --outDir dist-live --port 4174 --strictPort",
      cwd: "../app",
      env: { VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_ANON_KEY: SUPABASE_ANON_KEY, VITE_VAPID_PUBLIC_KEY: local.VAPID_PUBLIC_KEY ?? "" },
      url: "http://localhost:4174",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
