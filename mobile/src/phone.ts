// Phone numbers in one standard form (E.164, e.g. +233241234567), the same rules as the web
// app (app/src/phone.js) and the backend: "054 123 4567", "+233 54 123 4567" and
// "00233541234567" all become +233541234567. Unit-tested in tests/unit/phone.test.ts.

type Rule = { name: string; lengths: number[]; trunk: string; groups: number[]; example: string };

export const PHONE_RULES: Record<string, Rule> = {
  "+233": { name: "Ghana", lengths: [9], trunk: "0", groups: [2, 3, 4], example: "24 123 4567" },
  "+234": { name: "Nigeria", lengths: [10], trunk: "0", groups: [3, 3, 4], example: "803 123 4567" },
  "+44": { name: "UK", lengths: [9, 10], trunk: "0", groups: [4, 6], example: "7911 123456" },
  "+1": { name: "USA", lengths: [10], trunk: "1", groups: [3, 3, 4], example: "201 555 0123" },
};

export type PhoneResult = { ok: boolean; national: string; e164: string; display: string; error: string };

const onlyDigits = (s: unknown) => String(s ?? "").replace(/\D/g, "");

function group(digits: string, sizes: number[]): string {
  const parts: string[] = [];
  let i = 0;
  for (const size of sizes) {
    if (i >= digits.length) break;
    parts.push(digits.slice(i, i + size));
    i += size;
  }
  if (i < digits.length) parts.push(digits.slice(i));
  return parts.join(" ");
}

/** Normalise what was typed (or read from the address book) for the chosen country code. */
export function normalisePhone(countryCode: string, input: string): PhoneResult {
  const rule = PHONE_RULES[countryCode];
  const cc = onlyDigits(countryCode);
  let digits = onlyDigits(input);

  if (!rule) {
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

  const fits = (d: string) => rule.lengths.includes(d.length);
  const dropTrunk = (d: string) => (rule.trunk && d.startsWith(rule.trunk) ? d.slice(rule.trunk.length) : d);

  if (digits.startsWith("00" + cc) && fits(dropTrunk(digits.slice(2 + cc.length)))) {
    digits = digits.slice(2 + cc.length);
  } else if (digits.startsWith(cc) && !fits(digits) && fits(dropTrunk(digits.slice(cc.length)))) {
    digits = digits.slice(cc.length);
  }
  if (rule.trunk && digits.startsWith(rule.trunk) && fits(digits.slice(rule.trunk.length))) {
    digits = digits.slice(rule.trunk.length);
  }

  const national = digits;
  // A number can't start with the home prefix after the country code: "054 123 456" is a
  // Ghana number with a digit missing, not +233 054 123 456.
  const ok = fits(national) && !(rule.trunk && national.startsWith(rule.trunk));
  let error = "";
  if (!national) error = "Enter your phone number.";
  else if (!ok && fits(national))
    error = `That number looks incomplete: ${rule.name} numbers have ${rule.lengths.join(" or ")} digits after the first ${rule.trunk} (for example ${rule.trunk}${rule.example}).`;
  else if (!ok)
    error = `${rule.name} numbers have ${rule.lengths.join(" or ")} digits after ${countryCode} (for example ${rule.example}). You entered ${national.length}.`;
  return {
    ok,
    national,
    e164: ok ? `+${cc}${national}` : "",
    display: `${countryCode} ${group(national, rule.groups)}`.trim(),
    error,
  };
}

/**
 * A number from the address book: "+44 7911 123456" keeps its own country code; a local
 * number such as "024 123 4567" is read as `homeCode` (Ghana by default).
 */
export function phoneFromContact(raw: string, homeCode = "+233"): PhoneResult {
  const text = String(raw ?? "").trim();
  if (text.startsWith("+") || text.startsWith("00")) {
    const digits = onlyDigits(text).replace(/^00/, "");
    const code = Object.keys(PHONE_RULES)
      .sort((a, b) => b.length - a.length)
      .find((c) => digits.startsWith(onlyDigits(c)));
    if (code) return normalisePhone(code, digits.slice(onlyDigits(code).length));
    const ok = digits.length >= 8 && digits.length <= 15;
    return { ok, national: digits, e164: ok ? `+${digits}` : "", display: `+${digits}`, error: ok ? "" : "Not a valid number." };
  }
  return normalisePhone(homeCode, text);
}

/** "+233200000002" → "+233 20 000 0002" for showing. */
export function displayPhone(e164: string): string {
  const code = Object.keys(PHONE_RULES)
    .sort((a, b) => b.length - a.length)
    .find((c) => e164.startsWith(c));
  if (!code) return e164;
  return `${code} ${group(e164.slice(code.length), PHONE_RULES[code].groups)}`;
}

/** Split pasted or auto-filled text into one-time-code digits (at most `size`). */
export function otpDigits(text: string, size = 6): string[] {
  return onlyDigits(text).slice(0, size).split("");
}
