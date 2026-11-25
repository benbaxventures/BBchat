// BB-19: dates are worked out from "now", never fixed. Run: npm run test:unit
process.env.TZ = "Africa/Accra"; // Ghana time (UTC+0, no daylight saving), so results are fixed
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  atClock,
  dayLabel,
  daysAgo,
  defaultScheduleTime,
  formatChatTime,
  fromInputs,
  toDateInput,
  toTimeInput,
  MINUTE,
} from "../../src/time.js";
import { makeSeedChats, makeSeedCalls } from "../../src/data.js";

const NOW = new Date(2026, 10, 25, 14, 3).getTime(); // Wed 25 Nov 2026, 14:03

test("days ago counts calendar days", () => {
  assert.equal(daysAgo(atClock(0, "00:01", NOW), NOW), 0);
  assert.equal(daysAgo(atClock(1, "23:59", NOW), NOW), 1);
  assert.equal(daysAgo(atClock(6, "12:00", NOW), NOW), 6);
});

test("chat list labels", () => {
  assert.equal(formatChatTime(atClock(1, "17:45", NOW), NOW), "Yesterday");
  assert.equal(formatChatTime(atClock(2, "10:00", NOW), NOW), "Mon");
  assert.equal(formatChatTime(atClock(10, "10:00", NOW), NOW), "15/11/2026");
  assert.match(formatChatTime(NOW - 5 * MINUTE, NOW), /\d{1,2}:\d{2}/);
});

test("day dividers", () => {
  assert.equal(dayLabel(NOW, NOW), "Today");
  assert.equal(dayLabel(atClock(1, "09:00", NOW), NOW), "Yesterday");
  assert.equal(dayLabel(atClock(3, "09:00", NOW), NOW), "Sunday");
  assert.equal(dayLabel(atClock(30, "09:00", NOW), NOW), "26 Oct 2026");
  // future days, for scheduled messages
  assert.equal(dayLabel(atClock(-1, "09:00", NOW), NOW), "Tomorrow");
  assert.equal(dayLabel(atClock(-3, "09:00", NOW), NOW), "28 Nov 2026");
});

test("scheduler defaults to one hour ahead, rounded up to 5 minutes", () => {
  const t = defaultScheduleTime(NOW);
  assert.equal(toDateInput(t), "2026-11-25");
  assert.equal(toTimeInput(t), "15:05");
  assert.ok(t > NOW);
  assert.equal(fromInputs(toDateInput(t), toTimeInput(t)), t);
  assert.ok(Number.isNaN(fromInputs("", "10:00")));
});

test("scheduler default rolls over to tomorrow late in the evening", () => {
  const late = new Date(2026, 10, 25, 23, 30).getTime();
  assert.equal(toDateInput(defaultScheduleTime(late)), "2026-11-26");
});

test("seed chats are dated relative to now, newest first", () => {
  const chats = makeSeedChats(NOW);
  assert.equal(chats.length, 12);
  for (const c of chats) {
    assert.ok(c.at <= NOW, `${c.name} is not in the future`);
    assert.equal(c.time, undefined);
    for (const m of c.messages) assert.ok(m.at <= c.at);
  }
  const ats = chats.map((c) => c.at);
  assert.deepEqual(
    [...ats].sort((a, b) => b - a),
    ats,
  );
  // The clock follows the device language: "13:51" (en-GB) or "01:51 PM" (en-US).
  assert.match(formatChatTime(chats[0].at, NOW), /^(13:51|0?1:51\sPM)$/);
  assert.equal(formatChatTime(chats[3].at, NOW), "Yesterday");
});

test("seed calls are dated relative to now", () => {
  const calls = makeSeedCalls(NOW);
  assert.match(formatChatTime(calls[0].at, NOW), /^(13:15|0?1:15\sPM)$/);
  assert.equal(formatChatTime(calls[1].at, NOW), "Yesterday");
});
