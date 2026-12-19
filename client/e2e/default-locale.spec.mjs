import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("the English alternate URL in the sitemap remains indexable", async ({ request }) => {
  const response = await request.get("/about", { headers: { "User-Agent": "Googlebot/2.1" }, maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(await response.text()).toMatch(/<html[^>]+lang="en"/);
});

test("first visit uses Persian, preserves the URL query and remembers explicit language choices", async ({ page }) => {
  await page.goto("/?from=welcome");
  await expect(page).toHaveURL("/fa?from=welcome");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("lang", "fa");
  await expect(root).toHaveAttribute("dir", "rtl");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("list")).toHaveCount(2);
  await expect(footer.getByRole("navigation").getByRole("link")).toHaveCount(7);
  await page.goto("/login");
  await expect(root).toHaveAttribute("lang", "fa");
  await page.getByRole("button", { name: "تغییر زبان به انگلیسی" }).click();
  await expect(root).toHaveAttribute("lang", "en");
  await page.goto("/about");
  await expect(page).toHaveURL("/about");
  await expect(root).toHaveAttribute("dir", "ltr");
  await page.getByRole("link", { name: "Switch to Persian" }).first().click();
  await expect(page).toHaveURL("/fa/about");
  await page.goto("/contact");
  await expect(page).toHaveURL("/fa/contact");
  await page.getByRole("link", { name: "تغییر زبان به انگلیسی" }).first().click();
  await expect(page).toHaveURL("/contact");
  await page.reload();
  await expect(root).toHaveAttribute("lang", "en");
});
