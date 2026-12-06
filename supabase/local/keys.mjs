// Makes supabase/local/.env for the local stack: a JWT secret plus the matching
// "anon" (public, goes in the app) and "service_role" (admin, tests only) keys.
// Local only. A hosted Supabase project shows its own keys under Project Settings → API.
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const file = new URL("./.env", import.meta.url);
if (existsSync(file) && !process.argv.includes("--force")) process.exit(0);

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const sign = (payload, secret) => {
  const head = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}`;
  return `${head}.${createHmac("sha256", secret).update(head).digest("base64url")}`;
};

const secret = randomBytes(32).toString("hex");
const exp = Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 3600;
const anon = sign({ iss: "supabase", role: "anon", exp }, secret);
const service = sign({ iss: "supabase", role: "service_role", exp }, secret);
// Test phone numbers (Ghana format, +233 20 000 0001 … 0019), all with sign-in code 123456.
const testOtp = Array.from({ length: 19 }, (_, i) => `2332000000${String(i + 1).padStart(2, "0")}:123456`).join(",");

writeFileSync(
  file,
  [
    "# Local stack only. Made by keys.mjs. Not secret, but do not reuse anywhere else.",
    `POSTGRES_PASSWORD=${randomBytes(12).toString("hex")}`,
    `JWT_SECRET=${secret}`,
    `ANON_KEY=${anon}`,
    `SERVICE_ROLE_KEY=${service}`,
    `REALTIME_SECRET_KEY_BASE=${randomBytes(48).toString("hex")}`,
    `SMS_TEST_OTP=${testOtp}`,
    "",
  ].join("\n"),
);
console.log("Wrote supabase/local/.env");
