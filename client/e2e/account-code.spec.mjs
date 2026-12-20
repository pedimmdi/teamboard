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
  await page.goto("/login");
  const verifyLink = page.getByRole("link", { name: "تأیید ایمیل", exact: true });
  await expect(verifyLink).toHaveAccessibleDescription("دریافت کد پنج‌رقمی تأیید ایمیل");
  await verifyLink.focus();
  await verifyLink.press("Enter");
  await expect(page).toHaveURL(/\/verify-email$/);
  await page.getByLabel("نشانی ایمیل").fill("otp@example.com");
  await page.getByRole("button", { name: "ارسال کد", exact: true }).click();
  await expect(page.getByText("otp@example.com", { exact: true })).toBeVisible();
  const code = page.getByLabel("کد پنج‌رقمی");
  const confirm = page.getByRole("button", { name: "تأیید و ادامه" });
  await expect(code).toBeFocused();
  await expect(confirm).toBeDisabled();
  await code.fill("۰۱۲۳۴");
  await confirm.click();
  await expect(page.getByRole("heading", { name: "ایمیل تأیید شد" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("support publishes the same wallet in the QR and copyable text on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const response = await page.goto("/fa/support");
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "حمایت از تیم بورد" })).toBeVisible();
  await expect(page.locator("code")).toHaveText("TEotSbpaCbrNK1jyzPSQxUxCeXjGhPdoTP");
  await expect(page.getByRole("img", { name: /کد QR کیف پول/ })).toHaveAttribute("src", "/support-wallet.svg");
  await expect(page.getByRole("button", { name: "کپی آدرس" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
