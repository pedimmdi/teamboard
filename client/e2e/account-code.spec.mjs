import { expect, test } from "@playwright/test";

test("the Persian verification form accepts pasted digits and preserves leading zeroes", async ({ page, baseURL }) => {
  await page.context().addCookies([
    { name: "teamboard-locale", value: "fa", url: baseURL },
    { name: "teamboard-theme", value: "dark", url: baseURL },
  ]);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route("**/api/v1/accounts/email/resend/", (route) => route.fulfill({ json: { detail: "Sent" } }));
  await page.route("**/api/v1/accounts/email/verify/", (route) => {
    expect(route.request().postDataJSON()).toEqual({ email: "otp@example.com", code: "01234" });
    return route.fulfill({ json: { detail: "Verified" } });
  });
  await page.goto("/verify-email");
  await page.getByLabel("نشانی ایمیل").fill("otp@example.com");
  await page.getByRole("button", { name: "ارسال کد", exact: true }).click();
  await page.getByLabel("کد پنج‌رقمی").fill("۰۱۲۳۴");
  await page.getByRole("button", { name: "تأیید و ادامه" }).click();
  await expect(page.getByRole("heading", { name: "ایمیل تأیید شد" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("support publishes the same wallet in the QR and copyable text on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const response = await page.goto("/fa/support");
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "حمایت از تیم‌برد" })).toBeVisible();
  await expect(page.locator("code")).toHaveText("TEotSbpaCbrNK1jyzPSQxUxCeXjGhPdoTP");
  await expect(page.getByRole("img", { name: /کد QR کیف پول/ })).toHaveAttribute("src", "/support-wallet.svg");
  await expect(page.getByRole("button", { name: "کپی آدرس" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
