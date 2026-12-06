// Makes supabase/local/.env for the local stack: a JWT secret plus the matching
// "anon" (public, goes in the app) and "service_role" (admin, tests only) keys.
// Local only. A hosted Supabase project shows its own keys under Project Settings → API.
import { createHmac, generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// An existing .env is kept; settings added since it was made are appended (--force: start over).
const file = new URL("./.env", import.meta.url);
const existing =
  existsSync(file) && !process.argv.includes("--force")
    ? Object.fromEntries(
        readFileSync(file, "utf8")
          .split("\n")
          .filter((l) => /^[A-Z_]+=/.test(l))
          .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
      )
    : null;

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const sign = (payload, secret) => {
  const head = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}`;
  return `${head}.${createHmac("sha256", secret).update(head).digest("base64url")}`;
};

const secret = randomBytes(32).toString("hex");
const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600;
const anon = sign({ iss: "supabase", role: "anon", exp }, secret);
const service = sign({ iss: "supabase", role: "service_role", exp }, secret);
// Test phone numbers (Ghana format, +233 20 000 0001 … 0029), all with sign-in code 123456.
const testOtp = Array.from({ length: 29 }, (_, i) => `2332000000${String(i + 1).padStart(2, "0")}:123456`).join(",");

// Web Push keys (VAPID): an ECDSA P-256 key pair, as the browser and the push function use them.
const vapid = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const jwk = vapid.privateKey.export({ format: "jwk" });
const vapidPublic = Buffer.concat([
  Buffer.from([4]),
  Buffer.from(jwk.x, "base64url"),
  Buffer.from(jwk.y, "base64url"),
]).toString("base64url");

const settings = {
  POSTGRES_PASSWORD: randomBytes(12).toString("hex"),
  JWT_SECRET: secret,
  ANON_KEY: anon,
  SERVICE_ROLE_KEY: service,
  REALTIME_SECRET_KEY_BASE: randomBytes(48).toString("hex"),
  SMS_TEST_OTP: testOtp,
  // Push notifications (supabase/functions/push)
  PUSH_SECRET: randomBytes(24).toString("hex"),
  VAPID_PUBLIC_KEY: vapidPublic,
  VAPID_PRIVATE_KEY: jwk.d,
};
if (existing && Object.keys(settings).every((k) => k in existing) && existing.SMS_TEST_OTP === testOtp) process.exit(0);
// The test numbers are not secret: always the current list.
const merged = existing ? { ...settings, ...existing, SMS_TEST_OTP: testOtp } : settings;
if (existing && existing.JWT_SECRET) {
  // keep the keys that match the existing secret
  merged.ANON_KEY = existing.ANON_KEY;
  merged.SERVICE_ROLE_KEY = existing.SERVICE_ROLE_KEY;
}
writeFileSync(
  file,
  [
    "# Local stack only. Made by keys.mjs. Not secret, but do not reuse anywhere else.",
    ...Object.entries(merged).map(([k, v]) => `${k}=${v}`),
    "",
  ].join("\n"),
);
console.log(existing ? "Updated supabase/local/.env" : "Wrote supabase/local/.env");
