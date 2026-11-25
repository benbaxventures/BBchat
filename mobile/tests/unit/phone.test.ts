import { test } from "node:test";
import assert from "node:assert/strict";
import { displayPhone, normalisePhone, otpDigits, phoneFromContact } from "../../src/phone.ts";

test("Ghana numbers in every usual form become +233…", () => {
  for (const typed of ["054 123 4567", "54 123 4567", "+233 54 123 4567", "00233541234567", "233541234567"]) {
    const r = normalisePhone("+233", typed);
    assert.equal(r.e164, "+233541234567", typed);
  }
  assert.equal(normalisePhone("+233", "054 123 4567").display, "+233 54 123 4567");
});

test("wrong lengths explain themselves", () => {
  const short = normalisePhone("+233", "54 123 456");
  assert.equal(short.ok, false);
  assert.match(short.error, /Ghana numbers have 9 digits/);
  const missing = normalisePhone("+233", "054 123 456");
  assert.equal(missing.ok, false, "a 0 number with a digit missing is not +233 054…");
  assert.match(missing.error, /looks incomplete/);
  assert.equal(normalisePhone("+233", "").error, "Enter your phone number.");
});

test("address-book numbers keep their own country code, local ones are read as Ghana", () => {
  assert.equal(phoneFromContact("024 123 4567").e164, "+233241234567");
  assert.equal(phoneFromContact("+233 (0)24 123 4567").e164, "+233241234567");
  assert.equal(phoneFromContact("+44 7911 123456").e164, "+447911123456");
  assert.equal(phoneFromContact("+1 (201) 555-0123").e164, "+12015550123");
  assert.equal(phoneFromContact("12").ok, false);
});

test("display and one-time codes", () => {
  assert.equal(displayPhone("+233200000002"), "+233 20 000 0002");
  assert.deepEqual(otpDigits("Your BBchat code is 123 456"), ["1", "2", "3", "4", "5", "6"]);
});
