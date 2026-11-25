// BB-19: dates and times are stored as timestamps (milliseconds) and turned into words only
// when shown, so "Today", "Yesterday" and weekday names are always right, whatever the date.
// Plain functions, unit-tested in tests/time.test.js.

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export function startOfDay(t) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Whole calendar days between t and now (0 = today, 1 = yesterday). Safe across clock changes. */
export function daysAgo(t, now = Date.now()) {
  return Math.round((startOfDay(now) - startOfDay(t)) / DAY);
}

/** "09:24" (or "9:24 AM", following the device's language). */
export function clock(t) {
  return new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Chat list label: time today, "Yesterday", weekday this week, then the date. */
export function formatChatTime(t, now = Date.now()) {
  const d = daysAgo(t, now);
  if (d <= 0) return clock(t);
  if (d === 1) return "Yesterday";
  if (d < 7)
    return new Date(t).toLocaleDateString("en-GB", { weekday: "short" });
  return new Date(t).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Day name: "Today", "Yesterday", "Monday" (this past week), "Tomorrow", then "12 Nov 2026".
 * Used for the dividers between a chat's days and for scheduled messages.
 */
export function dayLabel(t, now = Date.now()) {
  const d = daysAgo(t, now);
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  if (d === -1) return "Tomorrow";
  if (d > 1 && d < 7)
    return new Date(t).toLocaleDateString("en-GB", { weekday: "long" });
  return new Date(t).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** A moment `daysBack` calendar days ago at the given local "HH:MM". */
export function atClock(daysBack, hhmm, now = Date.now()) {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() - daysBack);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

const pad = (n) => String(n).padStart(2, "0");

/** Value for <input type="date"> in local time: "2026-11-25". */
export function toDateInput(t) {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Value for <input type="time"> in local time: "14:05". */
export function toTimeInput(t) {
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Timestamp from the date and time inputs (local time). NaN if either is empty or invalid. */
export function fromInputs(date, time) {
  if (!date || !time) return NaN;
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  return new Date(y, mo - 1, d, h, mi, 0, 0).getTime();
}

/** Scheduler default (BB-19): one hour from now, rounded up to the next 5 minutes. */
export function defaultScheduleTime(now = Date.now()) {
  const step = 5 * MINUTE;
  return Math.ceil((now + HOUR) / step) * step;
}
