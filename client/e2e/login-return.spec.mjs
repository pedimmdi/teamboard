import { expect, test } from "@playwright/test";

const googleKey = "teamboard:google-ai-return";

async function signIn(page) {
  await page.getByLabel("Email address", { exact: true }).fill("browser-test@example.com");
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("restored sessions validate one-time Google returns and retain invitation and blog flows", async ({ page, baseURL }) => {
  test.setTimeout(60_000);
  await page.goto("/login?next=" + encodeURIComponent("/accept-invitation/?token=test%2Btoken"));
  await signIn(page);
  await expect(page).toHaveURL(/\/accept-invitation\/?\?token=test%2Btoken$/);
  await expect(page.getByRole("heading", { name: "Accept your invitation" })).toBeVisible();

  // Use the fixture's real session cookie and simulate the provider's return to /login.
  const returnFromGoogle = async (value) => {
    await page.evaluate(([key, path]) => sessionStorage.setItem(key, path), [googleKey, value]);
    await page.goto("/login?google=success");
  };
  await returnFromGoogle("/fa/blog/website-0#comments");
  await expect(page).toHaveURL("/fa/blog/website-0#comments");
  await expect(page.locator("#article-comment")).toBeVisible();
  expect(await page.evaluate(key => sessionStorage.getItem(key), googleKey)).toBeNull();

  await page.evaluate(() => sessionStorage.removeItem("teamboard:invitation-return"));
  await returnFromGoogle("https://other.invalid/blog/website-0#comments");
  await expect(page).toHaveURL(url => url.origin === baseURL && url.pathname.startsWith("/dashboard"));
  expect(await page.evaluate(key => sessionStorage.getItem(key), googleKey)).toBeNull();
});
