// Makes the keys for push notifications (once, when setting up the real project).
// Run: node supabase/functions/push/make-keys.mjs
// Then follow "Turn on notifications when the app is closed" in supabase/README.md.
// The private key and the secret go only into Supabase (Edge Function secrets and, for the
// secret, private.settings). Only VAPID_PUBLIC_KEY goes into the app (Vercel).
import { generateKeyPairSync, randomBytes } from "node:crypto";

const jwk = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" });
const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64url"), Buffer.from(jwk.y, "base64url")]).toString("base64url");

console.log(`PUSH_SECRET=${randomBytes(32).toString("hex")}`);
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${jwk.d}`);
