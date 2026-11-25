// BB-18: the chat-lock PIN is stored only as a salted hash. Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkPin, isPin, makeLock } from "../../src/lock.js";

test("the right PIN opens, a wrong one does not", async () => {
  const lock = await makeLock("4821");
  assert.equal(await checkPin("4821", lock), true);
  assert.equal(await checkPin("4822", lock), false);
  assert.equal(await checkPin("4821", null), false);
});

test("the PIN itself is never stored", async () => {
  const lock = await makeLock("4821");
  assert.ok(!JSON.stringify(lock).includes("4821"));
  assert.match(lock.hash, /^[0-9a-f]{64}$/);
});

test("the same PIN gives a different hash each time (random salt)", async () => {
  const a = await makeLock("1111");
  const b = await makeLock("1111");
  assert.notEqual(a.hash, b.hash);
});

test("only 4 digits are accepted", () => {
  assert.equal(isPin("1234"), true);
  assert.equal(isPin("123"), false);
  assert.equal(isPin("12a4"), false);
});
