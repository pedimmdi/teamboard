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

test("AI identity creation, membership, API errors, removal, and permissions", async ({
  page,
  browser,
}) => {
  const identityName = `E2E AI ${Date.now()}`;
  const description = "Playwright AI team member integration test";

  await login(page, "browser-test@example.com");
  await page.goto(`${workspace}/ai-identities`);

  // Owner creates an AI identity.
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

  const projectBase = await getProjectBase(page);
  await page.goto(`${projectBase}/members`);

  // Open the add dialog.
  await page
    .getByRole("button", { name: "Add AI member", exact: true })
    .click();

  const addDialog = page.getByRole("dialog", { name: "Add AI member" });
  await expect(addDialog).toBeVisible();

  await addDialog.getByLabel("AI identity", { exact: true }).selectOption({
    label: identityName,
  });

  // Simulate an API error while adding the AI member.
  const addErrorHandler = async (route) => {
    if (route.request().method() === "POST") {
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          detail: "This AI identity is already assigned to the project.",
        }),
      });
      return;
    }

    await route.continue();
  };

  await page.route("**/ai-members/**", addErrorHandler);

  await addDialog
    .getByRole("button", { name: "Add AI member", exact: true })
    .click();

  await expect(addDialog.getByRole("alert")).toContainText(
    "This AI identity is already assigned to the project",
  );

  await page.unroute("**/ai-members/**", addErrorHandler);

  // Adding the AI member should now succeed.
  await addDialog
    .getByRole("button", { name: "Add AI member", exact: true })
    .click();

  await expect(addDialog).toBeHidden();

  const aiRow = page.getByRole("row").filter({ hasText: identityName });
  await expect(aiRow).toBeVisible();

  // A regular member can view AI membership but cannot manage it.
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

  // Owner opens the AI member removal dialog.
  await aiRow.getByRole("button", { name: "Remove", exact: true }).click();

  const removeDialog = page.getByRole("dialog", {
    name: "Remove AI member?",
  });

  await expect(removeDialog).toBeVisible();

  // Simulate an API error while removing the AI member.
  const removeErrorHandler = async (route) => {
    if (route.request().method() === "DELETE") {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          detail: "Unable to remove AI member.",
        }),
      });
      return;
    }

    await route.continue();
  };

  await page.route("**/ai-members/**", removeErrorHandler);

  await removeDialog
    .getByRole("button", { name: "Remove", exact: true })
    .click();

  await expect(removeDialog.getByRole("alert")).toContainText(
    "Unable to remove AI member",
  );

  await expect(removeDialog).toBeVisible();

  await page.unroute("**/ai-members/**", removeErrorHandler);

  // Removing the AI member should now succeed.
  await removeDialog
    .getByRole("button", { name: "Remove", exact: true })
    .click();

  await expect(removeDialog).toBeHidden();
  await expect(aiRow).toHaveCount(0);
});
