// Web Push encryption and signing (supabase/functions/push/webpush.ts), checked against the
// worked example in RFC 8291 Appendix A and by decrypting as a browser would.
// Run: node --test supabase/tests/webpush.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  b64uDecode,
  b64uEncode,
  concat,
  deriveKeys,
  encrypt,
  endpointAllowed,
  sendWebPush,
  vapidAuthorization,
} from "../functions/push/webpush.ts";

const rfc = {
  plaintext: "When I grow up, I want to be a watermelon",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  authSecret: "BTBZMqHH6r4Tts7J_aSIgg",
  ecdhSecret: "kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs",
  cek: "oIhVW04MRdy2XN9CiKLxTg",
  nonce: "4h_95klXJ5E_qnoN",
  message:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

test("key derivation and the encrypted message match RFC 8291 Appendix A", async () => {
  const { cek, nonce } = await deriveKeys(
    b64uDecode(rfc.ecdhSecret),
    b64uDecode(rfc.authSecret),
    b64uDecode(rfc.uaPublic),
    b64uDecode(rfc.asPublic),
    b64uDecode(rfc.salt),
  );
  assert.equal(b64uEncode(cek), rfc.cek);
  assert.equal(b64uEncode(nonce), rfc.nonce);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const record = concat(new TextEncoder().encode(rfc.plaintext), new Uint8Array([2]));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, record));
  const asPublic = b64uDecode(rfc.asPublic);
  const header = concat(b64uDecode(rfc.salt), new Uint8Array([0, 0, 0x10, 0, asPublic.length]), asPublic);
  assert.equal(b64uEncode(concat(header, sealed)), rfc.message);
});

/** What the browser does with a notification it receives (RFC 8291 §3, receiver side). */
async function browserDecrypts(body: Uint8Array, ua: CryptoKeyPair, authSecret: Uint8Array) {
  const salt = body.slice(0, 16);
  const rs = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
  const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const { cek, nonce } = await deriveKeys(secret, authSecret, uaPublic, asPublic, salt);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, body.slice(21 + idlen)));
  assert.equal(rs, 4096);
  assert.equal(plain.at(-1), 2, "last-record delimiter");
  return new TextDecoder().decode(plain.slice(0, -1));
}

async function newBrowser() {
  const ua = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const authSecret = crypto.getRandomValues(new Uint8Array(16));
  const sub = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    p256dh: b64uEncode(new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey))),
    auth: b64uEncode(authSecret),
  };
  return { ua, authSecret, sub };
}

async function newVapid() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return {
    pair,
    vapid: {
      publicKey: b64uEncode(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
      privateKey: jwk.d!,
      subject: "mailto:support@example.com",
    },
  };
}

test("a browser can decrypt what BBchat sends it; nobody else can", async () => {
  const { ua, authSecret, sub } = await newBrowser();
  const message = JSON.stringify({ title: "Ama", body: "Fresh tilapia at 6 🐟", chat: "c1" });
  const body = await encrypt(sub, new TextEncoder().encode(message));
  assert.equal(await browserDecrypts(body, ua, authSecret), message);
  const other = await newBrowser();
  await assert.rejects(browserDecrypts(body, other.ua, other.authSecret));
  // A fresh key and salt every time: the same text never looks the same twice.
  const again = await encrypt(sub, new TextEncoder().encode(message));
  assert.notEqual(b64uEncode(again), b64uEncode(body));
});

test("the VAPID header is a valid ES256 JWT for the push service's origin", async () => {
  const { pair, vapid } = await newVapid();
  const now = Date.UTC(2026, 11, 6, 12);
  const header = await vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc123", vapid, now);
  const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
  assert.ok(match, header);
  const [, head, claims, signature, k] = match;
  assert.equal(k, vapid.publicKey);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(b64uDecode(head))), { typ: "JWT", alg: "ES256" });
  assert.deepEqual(JSON.parse(new TextDecoder().decode(b64uDecode(claims))), {
    aud: "https://fcm.googleapis.com",
    exp: now / 1000 + 12 * 3600,
    sub: "mailto:support@example.com",
  });
  const valid = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    pair.publicKey,
    b64uDecode(signature),
    new TextEncoder().encode(`${head}.${claims}`),
  );
  assert.ok(valid);
});

test("only the browsers' push services are posted to", () => {
  for (const ok of [
    "https://fcm.googleapis.com/fcm/send/x",
    "https://updates.push.services.mozilla.com/wpush/v2/x",
    "https://wns2-par02p.notify.windows.com/w/?token=x",
    "https://web.push.apple.com/x",
  ])
    assert.ok(endpointAllowed(ok), ok);
  for (const bad of [
    "http://fcm.googleapis.com/fcm/send/x",
    "https://fcm.googleapis.com.evil.example/x",
    "https://localhost/x",
    "http://db:5432/",
    "https://169.254.169.254/latest/meta-data",
    "not a url",
  ])
    assert.ok(!endpointAllowed(bad), bad);
  assert.ok(endpointAllowed("http://host.docker.internal:4199/push/1", ["host.docker.internal:4199"]));
});

test("sendWebPush posts the encrypted body with the right headers, and reports gone devices", async () => {
  const { ua, authSecret, sub } = await newBrowser();
  const { vapid } = await newVapid();
  let seen: { url: string; init: RequestInit } | undefined;
  const fakeFetch = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(null, { status: 201 });
  }) as unknown as typeof fetch;
  const result = await sendWebPush(sub, { title: "Kofi", body: "Hi" }, vapid, fakeFetch);
  assert.deepEqual(result, { ok: true, gone: false, status: 201 });
  const headers = seen!.init.headers as Record<string, string>;
  assert.equal(seen!.url, sub.endpoint);
  assert.equal(headers["Content-Encoding"], "aes128gcm");
  assert.equal(headers.TTL, "86400");
  assert.match(headers.Authorization, /^vapid t=.+, k=/);
  assert.equal(await browserDecrypts(seen!.init.body as Uint8Array, ua, authSecret), '{"title":"Kofi","body":"Hi"}');

  const goneFetch = (async () => new Response("expired", { status: 410 })) as unknown as typeof fetch;
  assert.deepEqual(await sendWebPush(sub, {}, vapid, goneFetch), { ok: false, gone: true, status: 410 });
});
