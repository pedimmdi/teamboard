import { expect, test } from "@playwright/test";

test("direct messages update in two browsers and support private attachments on mobile", async ({ browser }) => {
  test.setTimeout(90_000);
  const first = await browser.newContext();
  const second = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const sender = await first.newPage();
  const recipient = await second.newPage();
  async function login(page, email) {
    await page.goto("http://localhost:" + (process.env.E2E_FRONTEND_PORT || "3100") + "/login");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/dashboard/, { timeout: 15_000 });
    await page.goto("http://localhost:" + (process.env.E2E_FRONTEND_PORT || "3100") + "/dashboard/workspaces/chat-tests/chats");
  }
  try {
    await login(sender, "browser-test@example.com");
    await login(recipient, "browser-chat-teammate@example.com");
    await expect(sender.getByRole("button", { name: "browser-chat-teammate@example.com", exact: true })).toHaveCount(1);
    await expect(sender.getByText("Start a conversation", {exact: true})).toHaveCount(0);
    await sender.getByRole("button", { name: "browser-chat-teammate@example.com", exact: true }).click();
    await expect(sender.getByRole("button", { name: /Conversations/ })).toBeHidden();
    let activeSocket;
    let connections = 0;
    await recipient.routeWebSocket("**/ws/chats/**", (socket) => {
      connections++;
      activeSocket = socket;
      socket.connectToServer();
    });
    await recipient.getByRole("button", { name: /browser-test@example\.com/ }).last().click();
    const outgoing = sender.getByRole("region", { name: "browser-chat-teammate@example.com", exact: true });
    const incoming = recipient.getByRole("region", { name: /browser-test@example\.com/ });
    await expect(outgoing.getByText("Live", { exact: true })).toBeVisible();
    await expect(incoming.getByText("Live", { exact: true })).toBeVisible();
    const composer = incoming.getByRole("textbox", { name: "Write a message" });
    expect(await composer.evaluate((field) => {
      const style = getComputedStyle(field);
      return field.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
        >= 2 * parseFloat(style.lineHeight);
    })).toBe(true);
    const hint = incoming.locator("form small").filter({ hasText: "PDF" });
    await expect(hint).toBeVisible();
    expect(await hint.evaluate((element) => element.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(element).lineHeight)))).toBe(true);
    await recipient.waitForTimeout(11_000);
    expect(connections).toBe(1);
    await expect(incoming.getByText("Live", { exact: true })).toBeVisible();
    await activeSocket.close({ code: 1012, reason: "Test service restart" });
    await expect.poll(() => connections).toBe(2);
    await expect(incoming.getByText("Live", { exact: true })).toBeVisible();
    const text = "Realtime chat " + Date.now();
    await outgoing.getByRole("textbox", { name: "Write a message" }).fill(text);
    await outgoing.getByLabel("Attach chat files").setInputFiles({
      name: "chat-notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\nFake document fixture\n%%EOF\n"),
    });
    await outgoing.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(incoming.getByText(text, { exact: true })).toBeVisible({ timeout: 10_000 });
    const sentRow = outgoing.getByRole("article").filter({hasText: text});
    const receivedRow = incoming.getByRole("article").filter({hasText: text});
    await expect(sentRow).toHaveAttribute("data-own", "true");
    await expect(sentRow).toHaveCSS("flex-direction", "row-reverse");
    await expect(receivedRow).toHaveAttribute("data-own", "false");
    await expect(receivedRow).toHaveCSS("flex-direction", "row");
    const avatar = incoming.getByRole("article").filter({hasText: text}).locator(":scope > span").first();
    await expect(avatar).toHaveCSS("width", "30px");
    await expect(avatar).toHaveCSS("height", "30px");
    await expect(recipient.getByRole("button", {name: /Conversations/})).toBeVisible();
    const download = recipient.waitForEvent("download");
    await incoming.getByRole("button", { name: /chat-notes.pdf/ }).last().click();
    expect((await download).suggestedFilename()).toBe("chat-notes.pdf");
    await expect(incoming.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
    await expect.poll(() => recipient.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await first.close();
    await second.close();
  }
});
