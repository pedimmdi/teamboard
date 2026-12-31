import { pickDate } from "./pick-date.mjs";
import { expect, test } from "@playwright/test";

const email = "browser-date-preferences@example.com";

async function signIn(page) {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test("date preferences follow the account and Contact uses authenticated identity in both locales", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  await page.goto("/contact");
  await expect(page.getByLabel("Your name")).toBeVisible();
  await expect(page.getByLabel("Email address")).toBeVisible();
  await signIn(page);
  await page.goto("/dashboard/profile");
  const calendar = page.getByLabel("Calendar system");
  const zone = page.getByLabel("Time zone", { exact: true });
  await expect(calendar).toHaveValue("gregory");
  await expect(zone).toHaveValue("UTC");
  await expect(zone.locator("option")).toHaveText(["UTC", "Iran"]);
  await calendar.selectOption("persian");
  await zone.selectOption("Asia/Tehran");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText("Your profile has been updated")).toBeVisible();

  const projectTab = await page.context().newPage();
  try {
    await page.context().addCookies([{ url: baseURL, name: "teamboard-locale", value: "fa" }]);
    await projectTab.goto("/dashboard/workspaces/dateprefs/projects");
    const link = projectTab.getByRole("link", { name: /Date preferences project/ }).filter({ visible: true }).first();
    await link.click();
    await projectTab.getByRole("link", { name: "گانت", exact: true }).click();
    const period = projectTab.locator("h3[aria-live=polite]");
    const month = calendar => new Intl.DateTimeFormat("fa-IR", {
      calendar, timeZone: "Asia/Tehran", month: "long", year: "numeric",
    }).format(new Date());
    await expect(period).toHaveText(month("persian"));
    await expect(projectTab.getByRole("button", { name: "بازهٔ قبلی" })).toHaveText("›");
    await expect(projectTab.getByRole("button", { name: "بازهٔ بعدی" })).toHaveText("‹");
    await calendar.selectOption("gregory");
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(period).toHaveText(month("gregory"));
    await projectTab.getByRole("button", { name: "هفته", exact: true }).click();
    const weekday = new Intl.DateTimeFormat("fa-IR", { calendar: "gregory", timeZone: "Asia/Tehran", month: "short" }).format(new Date());
    await expect(period).toContainText(weekday);
    await projectTab.getByRole("button", { name: "بازهٔ بعدی" }).click();
    await expect(projectTab.getByRole("button", { name: "امروز", exact: true })).toBeVisible();
    await projectTab.getByRole("button", { name: "ماه", exact: true }).click();
    await projectTab.getByRole("navigation", { name: "ناوبری پروژه" }).getByRole("link", { name: "تقویم", exact: true }).click();
    await expect(projectTab.locator("h3[aria-live=polite]")).toHaveText(month("gregory"));
    await calendar.selectOption("persian");
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(projectTab.locator("h3[aria-live=polite]")).toHaveText(month("persian"));
  } finally {
    await projectTab.close();
    await page.context().addCookies([{ url: baseURL, name: "teamboard-locale", value: "en" }]);
  }

  const device = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    await device.addCookies([{ url: baseURL, name: "teamboard-locale", value: "en" }]);
    const mobile = await device.newPage();
    await signIn(mobile);
    await mobile.goto("/dashboard/profile");
    await expect(mobile.getByLabel("Calendar system")).toHaveValue("persian");
    await expect(mobile.getByLabel("Time zone", { exact: true })).toHaveValue("Asia/Tehran");
    await mobile.goto("/dashboard/workspaces/dateprefs/calendar");
    await expect(mobile.getByLabel("Event times")).toHaveCount(0);
    await mobile.getByRole("button", { name: "New event" }).click();
    const event = mobile.getByRole("dialog", { name: "New event" });
    await event.getByLabel(/^Project/).selectOption({ label: "Date preferences project" });
    await event.getByLabel("Title").fill("Persian calendar browser check");
    const start = event.getByLabel("Starts at (Iran time)");
    await start.click();
    await expect(mobile.getByLabel("Month", { exact: true }).locator("option")).toHaveCount(12);
    await mobile.keyboard.press("Escape");
    await expect(event).toBeVisible();
    await pickDate(mobile, start, "2026-03-21T09:00", true);
    await expect(start).toHaveValue("1405/01/01 09:00");
    await pickDate(mobile, event.getByLabel("Ends at (Iran time)"), "2026-03-21T10:00", true);
    const saved = mobile.waitForResponse((response) => response.request().method() === "POST"
      && response.url().endsWith("/calendar/") && response.status() === 201);
    await event.getByRole("button", { name: "Save event" }).click();
    expect((await (await saved).json()).starts_at).toBe("2026-03-21T05:30:00Z");

    for (const path of ["/blog", "/blog/website-0", "/fa/blog"]) {
      await mobile.goto(path);
      // Wait for account preferences before navigating away and interrupting session restoration.
      await expect(mobile.getByRole("banner").locator('a[href="/dashboard"]')).toBeVisible();
      const date = mobile.locator("main article time").first();
      const value = await date.getAttribute("datetime");
      const persian = path.startsWith("/fa");
      const expected = new Intl.DateTimeFormat(persian ? "fa-IR" : "en-GB", {
        calendar: persian ? "persian" : "gregory", timeZone: "Asia/Tehran", dateStyle: "long",
      }).format(new Date(value));
      await expect(date).toHaveText(expected);
    }

    for (const { screen, path, subject, message, send, success } of [
      { screen: page, path: "/contact", subject: "Subject", message: "Message", send: "Send message", success: /Your message has been received/ },
      { screen: mobile, path: "/fa/contact", subject: "موضوع", message: "پیام", send: "ارسال پیام", success: /پیامتان دریافت شد/ },
    ]) {
      if (path === "/fa/contact") {
        await device.addCookies([{ url: baseURL, name: "teamboard-theme", value: "dark" }]);
      }
      await screen.goto(path);
      await expect(screen.locator("html")).toHaveAttribute("dir", path.startsWith("/fa") ? "rtl" : "ltr");
      await expect(screen.locator("html")).toHaveAttribute("data-theme", path.startsWith("/fa") ? "dark" : "light");
      await expect(screen.locator("#contact-name, #contact-email")).toHaveCount(0);
      await screen.getByLabel(subject, { exact: true }).fill("Browser contact");
      await screen.getByLabel(message, { exact: true }).fill("Contact message from an authenticated account.");
      const submission = screen.waitForRequest((request) => request.method() === "POST"
        && request.url().endsWith("/api/v1/website/contact/"));
      await screen.getByRole("button", { name: send }).click();
      const request = await submission;
      expect(request.headers().authorization).toMatch(/^Bearer /);
      expect(Object.keys(request.postDataJSON()).sort()).toEqual(["message", "subject", "website_url"]);
      await expect(screen.getByRole("status").filter({ hasText: success })).toBeVisible();
      expect(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  } finally {
    await device.close();
  }
});
