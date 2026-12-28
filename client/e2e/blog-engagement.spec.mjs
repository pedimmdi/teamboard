import { expect, test } from "@playwright/test";

test("guests can read the discussion and return after sign-in to like, post and delete", async ({ page }) => {
  test.setTimeout(120_000);
  const discussion = page.locator("#comments");
  await page.goto("/blog/website-0");
  await expect(discussion.getByRole("link", { name: "Log in" })).toHaveAttribute("href", /\/login\?next=/);
  await expect(discussion.getByRole("textbox")).toHaveCount(0);
  await expect(discussion.getByRole("button", { name: "Like this article" })).toHaveCount(0);
  await discussion.getByRole("link", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/register\?next=/);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.getByLabel("Email address").fill("browser-test@example.com");
  await page.getByLabel("Password", { exact: true }).fill(process.env.E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/blog\/website-0#comments$/);

  const like = discussion.getByRole("button", { name: "Like this article" });
  await expect(like).toBeEnabled();
  const pressed = await like.getAttribute("aria-pressed");
  const likes = Number(await discussion.locator("#article-likes").textContent());
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", String(pressed !== "true"));
  await expect(discussion.locator("#article-likes")).toHaveText(String(likes + (pressed === "true" ? -1 : 1)));

  const text = `Test comment <em>plain text</em> ${Date.now()}`;
  const editor = discussion.getByRole("textbox", { name: "Your comment" });
  const submit = discussion.getByRole("button", { name: "Post comment" });
  await editor.fill("   ");
  await expect(submit).toBeDisabled();
  await editor.fill(text);
  await submit.click();
  const bodies = discussion.locator("ol > li > p");
  const comment = bodies.filter({ hasText: text }).locator("..");
  await expect(comment).toBeVisible();
  await expect(editor).toHaveValue("");
  await page.reload();
  await expect(comment).toBeVisible();
  await expect(comment.locator("em")).toHaveCount(0);
  await expect(like).toHaveAttribute("aria-pressed", String(pressed !== "true"));
  await like.click();
  await expect(like).toHaveAttribute("aria-pressed", pressed);

  const desktopViewport = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/fa/blog/website-0");
  const field = discussion.getByRole("textbox");
  await expect(field).toHaveCSS("direction", "rtl");
  await expect(field).toHaveCSS("text-align", "right");
  await comment.getByRole("button", { name: "پاسخ", exact: true }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveCSS("direction", "rtl");
  await expect(discussion.locator("form blockquote")).toContainText(text);
  const replyText = "پاسخ آزمایشی به دیدگاه " + Date.now();
  await field.fill(replyText);
  await discussion.getByRole("button", { name: "لغو پاسخ" }).click();
  await expect(field).toHaveValue(replyText);
  await comment.getByRole("button", { name: "پاسخ", exact: true }).click();
  await discussion.getByRole("button", { name: "ارسال پاسخ" }).click();
  const reply = bodies.filter({ hasText: replyText }).locator("..");
  async function checkReply(direction) {
    await expect(bodies).toContainText([text, replyText]);
    const quote = reply.locator("blockquote");
    await expect(quote).toContainText(text);
    await expect(quote).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const replyElement = await reply.elementHandle();
    const positions = () => comment.evaluate((parent, child) => [
      parent.getBoundingClientRect().toJSON(), child.getBoundingClientRect().toJSON(),
    ], replyElement);
    await expect.poll(async () => {
      const [parentBox, replyBox] = await positions();
      return replyBox.y - parentBox.bottom;
    }).toBeGreaterThanOrEqual(0);
    const [parentBox, replyBox] = await positions();
    expect(replyBox.y).toBeGreaterThanOrEqual(parentBox.y + parentBox.height);
    if (direction === "rtl") {
      expect(replyBox.x + replyBox.width).toBeLessThan(parentBox.x + parentBox.width);
    } else {
      expect(replyBox.x).toBeGreaterThan(parentBox.x);
    }
    await quote.click();
    await expect(comment).toBeFocused();
    await expect(comment).toBeInViewport();
  }
  await checkReply("rtl");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await discussion.screenshot({ path: "test-results/article-reply-mobile-fa.png" });
  await page.setViewportSize(desktopViewport);
  await page.goto("/blog/website-0");
  await checkReply("ltr");
  await reply.getByRole("button", { name: "Delete comment" }).click();
  await reply.getByRole("button", { name: "Confirm deletion" }).click();
  await expect(reply).toHaveCount(0);
  await comment.getByRole("button", { name: "Delete comment" }).click();
  await comment.getByRole("button", { name: "Confirm deletion" }).click();
  await expect(comment).toHaveCount(0);
  await expect(like).toBeEnabled();
  await page.reload();
  await expect(like).toHaveAttribute("aria-pressed", pressed);
  await expect(comment).toHaveCount(0);
});

test("Persian mobile discussion recovers from a read failure and paginates without overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  let fail = true;
  await page.route("**/api/v1/website/blog/website-0/comments/?page=*", async (route) => {
    if (fail) return route.fulfill({ status: 503, json: {} });
    const second = new URL(route.request().url()).searchParams.get("page") === "2";
    await route.fulfill({ json: {
      count: 11, previous: second ? "?page=1" : null, next: second ? null : "?page=2",
      like_count: 7, liked: false,
      results: [{
        id: "comment", author_name: "", author_avatar: "/globe.svg", created_at: "2026-03-01T10:00:00Z", is_own: false,
        content: second ? "دیدگاه قدیمی‌تر" : "a".repeat(220),
      }],
    } });
  });
  await page.goto("/fa/blog/website-0");
  const discussion = page.locator("#comments");
  await expect(discussion.getByRole("alert")).toBeVisible();
  fail = false;
  await discussion.getByRole("button", { name: "تلاش دوباره" }).click();
  await expect(discussion.getByText("یکی از خوانندگان")).toBeVisible();
  await expect(discussion.getByRole("img", { name: "عکس نمایه" })).toBeVisible();
  await expect(discussion.getByRole("button", { name: "پاسخ" })).toHaveCount(0);
  await expect(discussion.getByRole("link", { name: "ورود" })).toHaveAttribute("href", /next=%2Ffa%2Fblog%2Fwebsite-0%23comments/);
  await expect(discussion.getByRole("link", { name: "ثبت‌نام" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await discussion.getByRole("button", { name: "بعدی" }).click();
  await expect(discussion.getByText("دیدگاه قدیمی‌تر")).toBeVisible();
  await expect(discussion.getByRole("button", { name: "قبلی" })).toBeEnabled();
  await expect(discussion.getByRole("button", { name: "حذف دیدگاه" })).toHaveCount(0);
});
