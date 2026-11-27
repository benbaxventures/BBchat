// BB-17: phone numbers become one standard form (E.164). Run: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import { displayPhone, normalisePhone, otpDigits } from "../../src/phone.js";

test("Ghana: the leading 0 is dropped after +233", () => {
  const r = normalisePhone("+233", "0541234567");
  assert.equal(r.ok, true);
  assert.equal(r.e164, "+233541234567");
  assert.equal(r.display, "+233 54 123 4567");
});

test("Ghana: the same number typed four ways gives one result", () => {
  for (const typed of [
    "541234567",
    "054 123 4567",
    "+233 54 123 4567",
    "00233541234567",
    "2330541234567",
  ]) {
    assert.equal(normalisePhone("+233", typed).e164, "+233541234567", typed);
  }
});

test("Ghana: wrong length is refused with a clear message", () => {
  const r = normalisePhone("+233", "05412345");
  assert.equal(r.ok, false);
  assert.equal(r.e164, "");
  assert.match(r.error, /9 digits after \+233/);
});

test("Ghana: a 0 number with a digit missing is refused, not read as +233 0…", () => {
  const r = normalisePhone("+233", "054 123 456");
  assert.equal(r.ok, false);
  assert.equal(r.e164, "");
  assert.match(r.error, /looks incomplete/);
});

test("Ghana: a 9-digit number that starts with 233 is kept as it is", () => {
  assert.equal(normalisePhone("+233", "233456789").e164, "+233233456789");
});

test("Nigeria, UK and USA", () => {
  assert.equal(normalisePhone("+234", "08031234567").e164, "+2348031234567");
  assert.equal(normalisePhone("+44", "07911 123456").e164, "+447911123456");
  assert.equal(normalisePhone("+44", "447911123456").e164, "+447911123456");
  assert.equal(normalisePhone("+1", "1 201 555 0123").e164, "+12015550123");
  assert.equal(
    normalisePhone("+1", "(201) 555-0123").display,
    "+1 201 555 0123",
  );
});

test("empty input asks for a number", () => {
  assert.equal(normalisePhone("+233", "").error, "Enter your phone number.");
});

test("OTP digits come out of pasted text", () => {
  assert.deepEqual(otpDigits("123456"), ["1", "2", "3", "4", "5", "6"]);
  assert.deepEqual(otpDigits("Your BBchat code is 123 456."), [
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
  ]);
  assert.deepEqual(otpDigits("12345678"), ["1", "2", "3", "4", "5", "6"]);
  assert.deepEqual(otpDigits("no digits"), []);
});

test("a stored number is shown spaced, as people write it", () => {
  assert.equal(displayPhone("+233200000004"), "+233 20 000 0004");
  assert.equal(displayPhone("+2348031234567"), "+234 803 123 4567");
  assert.equal(displayPhone("+999123"), "+999123");
  assert.equal(displayPhone(""), "");
});
