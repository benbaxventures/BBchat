// Browser smoke tests of the web build at phone size (the same React Native code as the iOS
// and Android apps, drawn by react-native-web). Run: npm run test:e2e
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Pixel 7"],
    baseURL: "http://127.0.0.1:4180",
    timezoneId: "Africa/Accra",
    locale: "en-GB",
    trace: "off",
  },
  webServer: {
    command: "npx expo export --platform web --output-dir dist --clear && node tests/serve.mjs dist 4180",
    url: "http://127.0.0.1:4180",
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: { EXPO_NO_TELEMETRY: "1", EXPO_PUBLIC_SUPABASE_URL: "", EXPO_PUBLIC_SUPABASE_ANON_KEY: "" },
  },
});
