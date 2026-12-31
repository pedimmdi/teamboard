import { regionalLocale, type Locale } from "./locale";

export type CalendarSystem = "gregory" | "persian";
export type AccountTimeZone = "UTC" | "Asia/Tehran";

const civilDate = /^\d{4}-\d{2}-\d{2}$/;
const dayMs = 86_400_000;
const persian = new Intl.DateTimeFormat("en-u-ca-persian-nu-latn", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "UTC",
});

export function formatAccountDate(value: string | number | Date, locale: Locale, calendar: CalendarSystem,
                                  timeZone: AccountTimeZone, options?: Intl.DateTimeFormatOptions) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const hasDate = !options || options.dateStyle || options.day || options.month || options.year;
  const dayFirst = locale === "en" && calendar === "gregory" && hasDate;
  const region = dayFirst ? "en-GB" : regionalLocale(locale);
  return new Intl.DateTimeFormat(`${region}-u-ca-${calendar}`, {
    ...(dayFirst && (options?.timeStyle || options?.hour) ? { hourCycle: "h12" } : {}),
    ...options, calendar,
    timeZone: typeof value === "string" && civilDate.test(value) ? "UTC" : options?.timeZone ?? timeZone,
  }).format(date);
}

function persianParts(date: Date) {
  const parts = persian.formatToParts(date);
  return ["year", "month", "day"].map((key) => Number(parts.find(({ type }) => type === key)?.value));
}

export function formatPersianInput(iso: string) {
  if (!iso) return "";
  const date = new Date(iso.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(date.getTime())) return "";
  const [year, month, day] = persianParts(date);
  const dateText = [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("/");
  return iso.length > 10 ? dateText + " " + iso.slice(11) : dateText;
}

export function parsePersianInput(input: string, timed = false): string | null {
  const normalized = input.trim().replace(/[۰-۹٠-٩]/g, (digit) => String(digit.charCodeAt(0) & 15));
  if (!normalized) return "";
  const parts = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:[ T]([01]\d|2[0-3]):([0-5]\d))?$/.exec(normalized);
  if (!parts || timed !== Boolean(parts[4])) return null;
  const [, y, m, d, hours, minutes] = parts;
  const year = Number(y), month = Number(m), day = Number(d);
  if (year < 1 || year > 9377 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const key = year * 10_000 + month * 100 + day;
  let low = Date.UTC(year + 621, 0, 1) / dayMs;
  let high = Date.UTC(year + 622, 11, 31) / dayMs;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const candidate = new Date(mid * dayMs);
    const [cy, cm, cd] = persianParts(candidate);
    const comparison = cy * 10_000 + cm * 100 + cd - key;
    if (comparison === 0) return candidate.toISOString().slice(0, 10) + (timed ? "T" + hours + ":" + minutes : "");
    if (comparison < 0) low = mid + 1;
    else high = mid - 1;
  }
  return null;
}
