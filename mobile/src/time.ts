// BB-27: times are stored as timestamps (milliseconds) and turned into words only when shown,
// so "Yesterday" and weekday names stay right as days pass. Same rules as the web app
// (app/src/time.js). Plain functions, unit-tested in tests/unit/time.test.ts.

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Whole calendar days between t and now (0 = today, 1 = yesterday, -1 = tomorrow). */
export function daysAgo(t: number, now = Date.now()): number {
  return Math.round((startOfDay(now) - startOfDay(t)) / DAY);
}

/** "09:24" or "9:24 AM", following the phone's settings. */
export function clock(t: number): string {
  return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** Chat list label: time today, "Yesterday", weekday this week, then the date. */
export function formatChatTime(t: number, now = Date.now()): string {
  const d = daysAgo(t, now);
  if (d <= 0) return clock(t);
  if (d === 1) return "Yesterday";
  if (d < 7) return new Date(t).toLocaleDateString("en-GB", { weekday: "short" });
  return new Date(t).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Day name for dividers: "Today", "Yesterday", "Monday" (this past week), "Tomorrow", then "12 Nov 2026". */
export function dayLabel(t: number, now = Date.now()): string {
  const d = daysAgo(t, now);
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d === -1) return "Tomorrow";
  if (d > 1 && d < 7) return new Date(t).toLocaleDateString("en-GB", { weekday: "long" });
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** "Today, 09:20" — for status updates. */
export function dayAndClock(t: number, now = Date.now()): string {
  return `${dayLabel(t, now)}, ${clock(t)}`;
}

/** A moment `daysBack` calendar days ago at hour:minute local time. */
export function atClock(daysBack: number, hour: number, minute: number, now = Date.now()): number {
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() - daysBack);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * Best guess at the moment behind a time label saved by the first version of the app
 * ("9:42", "3:51 PM", "Yesterday", "Mon", "Now", "Today, 9:20 am", "Yesterday, 6:45 pm").
 * Labels that can't be read become `now`.
 */
export function fromLegacyTime(label: string, now = Date.now()): number {
  const s = String(label ?? "").trim().toLowerCase();
  if (!s || s === "now" || s === "just now") return now;
  let daysBack = 0;
  let rest = s;
  if (s.startsWith("yesterday")) {
    daysBack = 1;
    rest = s.slice("yesterday".length);
  } else if (s.startsWith("today")) {
    rest = s.slice("today".length);
  } else {
    const day = WEEKDAYS.findIndex((w) => s.startsWith(w));
    if (day >= 0) {
      daysBack = (new Date(now).getDay() - day + 7) % 7 || 7;
      rest = s.replace(/^[a-z]+/, "");
    }
  }
  rest = rest.replace(/^[,\s]+/, "");
  const m = rest.match(/^(\d{1,2})[:.](\d{2})\s*(am|pm|a\.m\.|p\.m\.)?/);
  if (!m) return daysBack ? atClock(daysBack, 12, 0, now) : now;
  let hour = Number(m[1]) % 24;
  const minute = Math.min(59, Number(m[2]));
  const half = m[3]?.[0];
  if (half === "p" && hour < 12) hour += 12;
  if (half === "a" && hour === 12) hour = 0;
  let t = atClock(daysBack, hour, minute, now);
  // "21:40" saved yesterday evening and read this morning: it was yesterday.
  if (daysBack === 0 && t > now) t = atClock(1, hour, minute, now);
  return t;
}

/**
 * A voice note's length as "0:07". Uses the length saved with the message when there is one; otherwise
 * the player's. Browser recordings (WebM) often report an endless length (Infinity), so a length that
 * isn't a real number shows nothing rather than "Infinity:NaN".
 */
export function voiceLength(savedMs: number | undefined, playerSeconds: number | undefined): string | null {
  const seconds = savedMs && savedMs > 0 ? savedMs / 1000 : playerSeconds;
  if (seconds === undefined || !Number.isFinite(seconds) || seconds <= 0) return null;
  const s = Math.max(1, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
