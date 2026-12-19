import { expect } from "@playwright/test";

export async function pickDate(page, field, value, persian = false) {
  await expect(field).not.toBeEditable();
  await field.click();
  const picker = page.locator("dialog[open]").filter({ has: page.getByRole("button", { name: "Apply", exact: true }) });
  const [date, time] = value.includes("-") ? value.split(/[T ]/) : ["", value];
  if (date) {
    const parts = new Intl.DateTimeFormat("en", {
      calendar: persian ? "persian" : "gregory", timeZone: "UTC", year: "numeric", month: "numeric",
    }).formatToParts(new Date(date));
    const year = parts.find((part) => part.type === "year").value;
    const month = parts.find((part) => part.type === "month").value;
    await picker.getByLabel("Year", { exact: true }).selectOption(year);
    await picker.getByLabel("Month", { exact: true }).selectOption(month);
    await picker.locator(`[data-date="${date}"][data-outside="false"]`).click();
  }
  if (time) {
    const [hour, minute] = time.split(":");
    await picker.getByLabel("Hour", { exact: true }).selectOption(hour);
    await picker.getByLabel("Minute", { exact: true }).selectOption(minute);
  }
  await picker.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(picker).toHaveCount(0);
}
