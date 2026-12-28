import test from "node:test";
import assert from "node:assert/strict";
import { loadSource } from "./load-source.mjs";

const dates = loadSource("../src/components/calendar/calendar-dates.ts", { require: () => ({}) });
const { period, barPosition } = loadSource(
  "../src/app/dashboard/workspaces/[slug]/projects/[projectId]/gantt/gantt-dates.ts",
  { require: () => dates },
);

test("Gregorian and Persian month boundaries use civil dates and the correct week start", () => {
  const anchor = new Date("2026-03-21");
  const persian = period(anchor, "month", "persian");
  assert.equal(persian.days[0], "2026-03-21");
  assert.equal(persian.days.at(-1), "2026-04-20");
  assert.equal(period(anchor, "week", "persian").days[0], "2026-03-21");
  assert.equal(period(anchor, "week", "gregory").days[0], "2026-03-16");
  assert.equal(period(new Date("2024-02-29"), "month", "gregory").length, 29);
});

test("Gantt bars include both endpoints and clip at the period boundary", () => {
  const first = new Date("2026-03-21");
  const bar = barPosition({ start_date: "2026-03-01", due_date: "2026-04-01" }, first, 7);
  assert.equal(bar.width, 100);
  assert.equal(bar.clippedStart, true);
  assert.equal(bar.clippedEnd, true);
  const point = barPosition({ start_date: null, due_date: "2026-03-27" }, first, 7);
  assert.equal(point.milestone, true);
  assert.ok(Math.abs(point.width - 100 / 7) < 0.0001);
  assert.equal(barPosition({ start_date: null, due_date: null }, first, 7), null);
  assert.equal(barPosition({ start_date: "2026-03-28", due_date: null }, first, 7), null);
});
