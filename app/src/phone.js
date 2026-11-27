// BB-17: turn what people type into one standard phone number (E.164, e.g. +233241234567).
// The same rules are used for sign-in, so "054 123 4567", "54 123 4567" and "+233 54 123 4567"
// all become +233541234567. Plain functions with no React, so they are unit-tested
// (tests/phone.test.js) and reused by the backend sign-in later.

// Per country: the digits after the country code (national significant number).
//   lengths: allowed lengths after normalising
//   trunk:   the national prefix people type at home and drop after the country code ("0" in Ghana)
//   groups:  how to space the number for display
//   example: shown in error messages
export const PHONE_RULES = {
  "+233": {
    name: "Ghana",
    lengths: [9],
    trunk: "0",
    groups: [2, 3, 4],
    example: "24 123 4567",
  },
  "+234": {
    name: "Nigeria",
    lengths: [10],
    trunk: "0",
    groups: [3, 3, 4],
    example: "803 123 4567",
  },
  "+44": {
    name: "UK",
    lengths: [9, 10],
    trunk: "0",
    groups: [4, 6],
    example: "7911 123456",
  },
  "+1": {
    name: "USA",
    lengths: [10],
    trunk: "1",
    groups: [3, 3, 4],
    example: "201 555 0123",
  },
};

const onlyDigits = (s) => String(s ?? "").replace(/\D/g, "");

function group(digits, sizes) {
  const parts = [];
  let i = 0;
  for (const size of sizes) {
    if (i >= digits.length) break;
    parts.push(digits.slice(i, i + size));
    i += size;
  }
  if (i < digits.length) parts.push(digits.slice(i));
  return parts.join(" ");
}

/**
 * Normalise a phone number typed for the given country code.
 * @param {string} countryCode e.g. "+233"
 * @param {string} input what the person typed or pasted
 * @returns {{ ok: boolean, national: string, e164: string, display: string, error: string }}
 */
export function normalisePhone(countryCode, input) {
  const rule = PHONE_RULES[countryCode];
  const cc = onlyDigits(countryCode);
  let digits = onlyDigits(input);

  if (!rule) {
    // Unknown country: keep the digits, only drop a leading 0.
    const national = digits.replace(/^0/, "");
    const ok = national.length >= 6 && national.length <= 14;
    return {
      ok,
      national,
      e164: ok ? `+${cc}${national}` : "",
      display: `${countryCode} ${national}`.trim(),
      error: ok ? "" : "Enter a valid phone number.",
    };
  }

  const fits = (d) => rule.lengths.includes(d.length);

  // Pasted with the international prefix: "00233…" or "233…" (the "+" was already dropped).
  if (
    digits.startsWith("00" + cc) &&
    fits(digits.slice(2 + cc.length).replace(new RegExp("^" + rule.trunk), ""))
  ) {
    digits = digits.slice(2 + cc.length);
  } else if (
    digits.startsWith(cc) &&
    !fits(digits) &&
    fits(digits.slice(cc.length).replace(new RegExp("^" + rule.trunk), ""))
  ) {
    digits = digits.slice(cc.length);
  }

  // Drop the national trunk prefix once ("054…" → "54…" in Ghana), when what is left still fits.
  if (
    rule.trunk &&
    digits.startsWith(rule.trunk) &&
    fits(digits.slice(rule.trunk.length))
  ) {
    digits = digits.slice(rule.trunk.length);
  }

  const national = digits;
  // A number can't start with the home prefix after the country code: "054 123 456" is a
  // Ghana number with a digit missing, not +233 054 123 456.
  const ok = fits(national) && !(rule.trunk && national.startsWith(rule.trunk));
  const want = rule.lengths.join(" or ");
  let error = "";
  if (!national) error = "Enter your phone number.";
  else if (!ok && fits(national))
    error = `That number looks incomplete: ${rule.name} numbers have ${want} digits after the first ${rule.trunk} (for example ${rule.trunk}${rule.example}).`;
  else if (!ok)
    error = `${rule.name} numbers have ${want} digits after ${countryCode} (for example ${rule.example}). You entered ${national.length}.`;

  return {
    ok,
    national,
    e164: ok ? `+${cc}${national}` : "",
    display: `${countryCode} ${group(national, rule.groups)}`.trim(),
    error,
  };
}

/** "+233241234567" → "+233 24 123 4567" (unknown country codes are left as they are). */
export function displayPhone(e164) {
  if (!e164) return "";
  const code = Object.keys(PHONE_RULES)
    .sort((a, b) => b.length - a.length)
    .find((c) => e164.startsWith(c));
  if (!code) return e164;
  return `${code} ${group(e164.slice(code.length), PHONE_RULES[code].groups)}`;
}

/** Split pasted or auto-filled text into one-time-code digits (at most `size`). */
export function otpDigits(text, size = 6) {
  return onlyDigits(text).slice(0, size).split("");
}
