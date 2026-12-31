import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./load-source.mjs";

const locale = loadSource("../src/lib/locale.ts");
const { formatAccountDate, formatPersianInput, parsePersianInput } = loadSource("../src/lib/account-dates.ts", {
  Date, Intl, require: () => locale,
});

test("calendar choice is independent of language and civil dates stay put", () => {
  const options = { year: "numeric", month: "long", day: "numeric" };
  assert.match(formatAccountDate("2026-03-21", "en", "persian", "UTC", options), /Farvardin.*1405/);
  assert.match(formatAccountDate("2026-03-21", "fa", "gregory", "UTC", options), /۲۰۲۶/);
  for (const calendar of ["gregory", "persian"]) {
    assert.equal(formatAccountDate("2026-03-21", "en", calendar, "Asia/Tehran", options),
      formatAccountDate("2026-03-21", "en", calendar, "UTC", options));
  }
  assert.equal(formatAccountDate("2026-03-20T22:00:00Z", "en", "gregory", "Asia/Tehran", {
    day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23",
  }), "21, 01:30");
  assert.equal(formatAccountDate("invalid", "en", "gregory", "UTC"), "—");
});

test("English Gregorian dates put the day before the month and year", () => {
  const format = (value, options) => formatAccountDate(value, "en", "gregory", "Asia/Tehran", options);
  assert.equal(format("2026-11-22", { dateStyle: "long" }), "22 November 2026");
  assert.equal(format("2026-11-22T22:00:00Z", { dateStyle: "medium" }), "23 Nov 2026");
  assert.equal(format("2026-11-22", { day: "numeric", month: "short" }), "22 Nov");
  assert.match(format("2026-11-22T22:00:00Z", { timeStyle: "short" }), /^1:30\s*am$/i);
  assert.equal(format("2026-11-22T22:00:00Z", { timeStyle: "short", hourCycle: "h23" }), "01:30");
});

test("Solar Hijri form dates round-trip as Gregorian ISO values", () => {
  assert.equal(formatPersianInput("2026-03-21T09:30"), "1405/01/01 09:30");
  assert.equal(parsePersianInput("۱۴۰۵/۰۱/۰۱ ۰۹:۳۰", true), "2026-03-21T09:30");
  assert.equal(parsePersianInput("١٤٠٥-١-١"), "2026-03-21");
  assert.equal(parsePersianInput("1405/12/30"), null);
  for (const malformed of ["1405/13/01", "1405/01/00", "1405/01/01 24:00", "1405/01/01 09:30", "0000/01/01"]) {
    assert.equal(parsePersianInput(malformed), null);
  }
  assert.equal(parsePersianInput("  "), "");
  assert.equal(formatPersianInput(""), "");
  assert.equal(formatPersianInput("invalid"), "");
});
