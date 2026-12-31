import { expect, test } from "@playwright/test";

test("public MCP guide explains ChatGPT setup and task approval in both languages", async ({ page, baseURL }) => {
  const response = await page.goto("/mcp");
  expect(response.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "AI-powered project management with MCP" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Connect to AI", exact: true })).toHaveAttribute("href", "/mcp");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "MCP", exact: true })).toBeVisible();
  expect(response.headers()["x-frame-options"]).toBe("DENY");
  expect(response.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  await expect(page.getByRole("heading", { name: "Connection status" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy server URL" })).toHaveCount(0);
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", /\/mcp$/);
  await expect(page.locator('link[hreflang="fa"]')).toHaveAttribute("href", /\/fa\/mcp$/);
  await expect(page.getByRole("heading", { name: "Task deletion with user approval" })).toBeVisible();
  await expect(page.getByText(/Add custom MCP server/)).toBeVisible();
  await expect(page.getByText("https://teamboardapp.ir/mcp", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How to use TeamBoard in ChatGPT" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open ChatGPT Plugins" })).toHaveAttribute("href", "https://chatgpt.com/plugins");
  await expect(page.locator("main h3")).toHaveCount(7);
  await expect(page.locator("main")).not.toContainText(/Gemini|Claude|Local MCP|Frequently asked/i);

  await page.setViewportSize({ width: 360, height: 800 });
  await page.context().addCookies([{ name: "teamboard-theme", value: "dark", url: baseURL }]);
  await page.goto("/fa/mcp");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { name: "مدیریت پروژه با هوش مصنوعی و MCP" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "اتصال به هوش مصنوعی", exact: true })).toBeVisible();
  await expect(page.locator("link[rel=canonical]")).toHaveAttribute("href", /\/fa\/mcp$/);
  await expect(page.getByRole("heading", { name: "آموزش اتصال ChatGPT به تیم بورد با MCP" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "حذف وظایف با تأیید کاربر" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "استفاده از تیم بورد در ChatGPT" })).toBeVisible();
  await expect(page.locator("main h3")).toHaveCount(7);
  await expect(page.locator("main")).not.toContainText(/Gemini|Claude|سؤالات متداول/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
