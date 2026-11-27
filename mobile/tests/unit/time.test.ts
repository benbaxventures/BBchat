import { test } from "node:test";
import assert from "node:assert/strict";
import { atClock, dayLabel, daysAgo, formatChatTime, fromLegacyTime, voiceLength } from "../../src/time.ts";

process.env.TZ = "Africa/Accra"; // same dates on every machine

// Wednesday 25 November 2026, 10:30 in Accra (UTC+0).
const NOW = new Date(2026, 10, 25, 10, 30).getTime();

test("daysAgo counts calendar days", () => {
  assert.equal(daysAgo(atClock(0, 0, 1, NOW), NOW), 0);
  assert.equal(daysAgo(atClock(1, 23, 59, NOW), NOW), 1);
  assert.equal(daysAgo(atClock(-1, 9, 0, NOW), NOW), -1);
});

test("chat list labels: time today, Yesterday, weekday, then date", () => {
  assert.match(formatChatTime(atClock(0, 9, 5, NOW), NOW), /^0?9:05(\s?AM)?$/i);
  assert.equal(formatChatTime(atClock(1, 9, 5, NOW), NOW), "Yesterday");
  assert.equal(formatChatTime(atClock(3, 9, 5, NOW), NOW), "Sun");
  assert.equal(formatChatTime(atClock(10, 9, 5, NOW), NOW), "15/11/2026");
});

test("day dividers", () => {
  assert.equal(dayLabel(atClock(0, 8, 0, NOW), NOW), "Today");
  assert.equal(dayLabel(atClock(1, 8, 0, NOW), NOW), "Yesterday");
  assert.equal(dayLabel(atClock(-1, 8, 0, NOW), NOW), "Tomorrow");
  assert.equal(dayLabel(atClock(2, 8, 0, NOW), NOW), "Monday");
  assert.equal(dayLabel(atClock(30, 8, 0, NOW), NOW), "26 Oct 2026");
});

test("labels saved by the first version become timestamps", () => {
  assert.equal(fromLegacyTime("9:42", NOW), atClock(0, 9, 42, NOW));
  assert.equal(fromLegacyTime("3:51 PM", NOW), atClock(1, 15, 51, NOW), "later than now today → it was yesterday");
  assert.equal(fromLegacyTime("Yesterday", NOW), atClock(1, 12, 0, NOW));
  assert.equal(fromLegacyTime("Yesterday, 6:45 pm", NOW), atClock(1, 18, 45, NOW));
  assert.equal(fromLegacyTime("Today, 9:20 am", NOW), atClock(0, 9, 20, NOW));
  assert.equal(fromLegacyTime("Mon", NOW), atClock(2, 12, 0, NOW));
  assert.equal(fromLegacyTime("Wed", NOW), atClock(7, 12, 0, NOW), "today's weekday means a week ago");
  assert.equal(fromLegacyTime("Now", NOW), NOW);
  assert.equal(fromLegacyTime("Just now", NOW), NOW);
  assert.equal(fromLegacyTime("something odd", NOW), NOW);
});

test("voice note length: saved length first, never Infinity:NaN", () => {
  assert.equal(voiceLength(7200, undefined), "0:07");
  assert.equal(voiceLength(undefined, 65.4), "1:05");
  assert.equal(voiceLength(2000, Infinity), "0:02"); // a WebM from the web app: the player can't tell its length
  assert.equal(voiceLength(undefined, Infinity), null);
  assert.equal(voiceLength(undefined, NaN), null);
  assert.equal(voiceLength(undefined, 0), null); // not loaded yet
  assert.equal(voiceLength(300, undefined), "0:01");
});
