// BB-18: chat lock. The PIN is never stored: only a salted SHA-256 hash of it, on this device.
// crypto.subtle exists on HTTPS pages and localhost (and in Node 20+, used by the unit tests).

const hex = (bytes) =>
  [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

export function lockSupported() {
  return Boolean(
    globalThis.crypto?.subtle && globalThis.crypto?.getRandomValues,
  );
}

export function newSalt() {
  return hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
}

export async function hashPin(pin, salt) {
  const data = new TextEncoder().encode(`${salt}:${pin}`);
  return hex(await globalThis.crypto.subtle.digest("SHA-256", data));
}

/** Make the stored record for a new PIN: { salt, hash }. */
export async function makeLock(pin) {
  const salt = newSalt();
  return { salt, hash: await hashPin(pin, salt) };
}

export async function checkPin(pin, lock) {
  if (!lock?.salt || !lock?.hash) return false;
  return (await hashPin(pin, lock.salt)) === lock.hash;
}

export const isPin = (pin) => /^\d{4}$/.test(pin);

/** Lock again after the app has been in the background this long. */
export const RELOCK_AFTER_MS = 60 * 1000;
/** After this many wrong PINs, wait before trying again. */
export const MAX_TRIES = 5;
export const WAIT_MS = 30 * 1000;
