import { expect, test } from "@playwright/test";

const interaction = "550e8400-e29b-41d4-a716-446655440000";


async function signIn(page) {
  await page.getByLabel("Email address", { exact: true }).fill("mcp-browser@example.invalid");
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("password sign-in restores a deletion review without approving it", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "teamboard-locale", value: "en", url: baseURL }]);
  const review = "/ai/approve-task-deletion#approval=" + interaction;
  const decisions = [];
  await page.route("**/api/v1/ai/approvals/tasks/" + interaction + "/", async (route) => {
    if (route.request().method() === "POST") decisions.push(route.request().method());
    await route.fulfill({ json: {
      status: "pending", task_id: interaction, task_title: "Review fixture", expires_at: "2030-01-01T12:00:00Z",
    } });
  });
  await page.goto(review);
  await page.getByRole("link", { name: "Sign in to review" }).click();
  await expect(page).toHaveURL("/login#approve-task=" + interaction);
  await signIn(page);
  await expect(page).toHaveURL(review);
  await expect(page.getByText("Review fixture", { exact: true })).toBeVisible();
  expect(decisions).toEqual([]);
});
