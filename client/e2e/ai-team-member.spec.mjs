import { test, expect } from "@playwright/test";

const workspace = "/dashboard/workspaces/chatunread";

async function login(page, email) {
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page
    .locator('input[autocomplete="current-password"]')
    .fill(process.env.E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
}

async function getProjectBase(page) {
  await page.goto(`${workspace}/projects`);

  const project = page
    .getByRole("link", { name: "Unread project" })
    .filter({ visible: true })
    .first();

  await expect(project).toBeVisible();

  const href = await project.getAttribute("href");
  expect(href).toMatch(/\/projects\/[\w-]+(?:\/tasks)?$/);

  return href.replace(/\/tasks$/, "");
}

test("AI identity creation, project membership, and member permissions", async ({
  page,
  browser,
}) => {
  const identityName = `E2E AI ${Date.now()}`;
  const description = "Playwright AI team member integration test";

  // Owner creates an AI identity.
  await login(page, "browser-test@example.com");
  await page.goto(`${workspace}/ai-identities`);

  await page.getByLabel("Name", { exact: true }).fill(identityName);
  await page.getByLabel("Description", { exact: true }).fill(description);
  await page
    .getByRole("button", { name: "Create identity", exact: true })
    .click();

  await expect(
    page.getByRole("status").filter({
      hasText: "AI identity created successfully",
    }),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    page.getByText(identityName, { exact: true }).first(),
  ).toBeVisible();

  // Owner adds the identity to the project.
  const projectBase = await getProjectBase(page);
  await page.goto(`${projectBase}/members`);

  await page
    .getByRole("button", { name: "Add AI member", exact: true })
    .click();

  const dialog = page.getByRole("dialog", { name: "Add AI member" });
  await expect(dialog).toBeVisible();

  await dialog.getByLabel("AI identity", { exact: true }).selectOption({
    label: identityName,
  });
  await dialog
    .getByRole("button", {
      name: "Add AI member",
      exact: true,
    })
    .click();

  await expect(dialog).toBeHidden();
  await expect(
    page.getByText(identityName, { exact: true }).first(),
  ).toBeVisible();

  // A regular workspace/project member can view the AI member,
  // but cannot create identities or manage project AI membership.
  const memberPage = await browser.newPage();

  try {
    await login(memberPage, "browser-chat-teammate@example.com");

    await memberPage.goto(`${workspace}/ai-identities`);
    await expect(
      memberPage.getByRole("heading", { name: "AI identities" }),
    ).toBeVisible();
    await expect(
      memberPage.getByRole("button", { name: "Create identity", exact: true }),
    ).toHaveCount(0);

    await memberPage.goto(`${projectBase}/members`);

    await expect(
      memberPage.getByText(identityName, { exact: true }).first(),
    ).toBeVisible();

    await expect(
      memberPage.getByRole("button", { name: "Add AI member", exact: true }),
    ).toHaveCount(0);

    await expect(
      memberPage.getByRole("button", { name: /Remove AI member/i }),
    ).toHaveCount(0);
  } finally {
    await memberPage.close();
  }
});
