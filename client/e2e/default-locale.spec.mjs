import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("the English alternate URL in the sitemap remains indexable", async ({ request }) => {
  const home = await request.get("/", { headers: { "User-Agent": "Googlebot/2.1", Cookie: "teamboard-locale=fa" }, maxRedirects: 0 });
  expect(home.status()).toBe(200);
  expect(await home.text()).toMatch(/<html[^>]+lang="en"/);
  const response = await request.get("/about", { headers: { "User-Agent": "Googlebot/2.1" }, maxRedirects: 0 });
  expect(response.status()).toBe(200);
  expect(await response.text()).toMatch(/<html[^>]+lang="en"/);
});

test("the English root preserves the query and explicit language choices persist in the app", async ({ page }) => {
  await page.goto("/?from=welcome");
  await expect(page).toHaveURL("/?from=welcome");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("lang", "en");
  await page.getByRole("link", { name: "Switch to Persian" }).first().click();
  await expect(page).toHaveURL(/\/fa(?:\?.*)?$/);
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
  await expect(page.getByRole("link").filter({ has: page.getByRole("img", { name: "تیم بورد" }) }).first()).toHaveAttribute("href", "/fa");
  await page.goto("/contact");
  await expect(page).toHaveURL("/contact");
  await page.goto("/?utm_source=preview");
  await expect(root).toHaveAttribute("lang", "en");
  await expect(page).toHaveURL("/?utm_source=preview");
  const returning = await page.context().newPage();
  await returning.goto("/");
  await expect(returning).toHaveURL("/fa");
  await expect(returning.locator("html")).toHaveAttribute("lang", "fa");
  await returning.close();
  await page.goto("/");
  await expect(page).toHaveURL("/fa");
  await page.getByRole("link", { name: "تغییر زبان به انگلیسی" }).first().click();
  await expect(page).toHaveURL("/");
  await page.reload();
  await expect(root).toHaveAttribute("lang", "en");
  await page.goto("/about");
  await page.goto("/");
  await expect(page).toHaveURL("/");
  await expect(root).toHaveAttribute("lang", "en");
});
