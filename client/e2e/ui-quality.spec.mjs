import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

async function checkAccessibility(page, region) {
  let scan = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  if (region) scan = scan.include(region);
  const { violations } = await scan.analyze();
  expect(violations.map(({ id, nodes }) => ({ id, elements: nodes.map((node) => node.target) }))).toEqual([]);
}

test("public forms expose keyboard focus and accessible names in every language and theme", async ({ page, context, baseURL }) => {
  test.setTimeout(60_000);
  for (const locale of ["en", "fa"]) {
    for (const theme of ["light", "dark"]) {
      await test.step(`${locale}/${theme}`, async () => {
        await page.setViewportSize({ width: theme === "dark" ? 390 : 1440, height: 900 });
        await context.addCookies([{ name: "teamboard-theme", value: theme, url: baseURL }]);
        await page.goto(locale === "fa" ? "/fa/contact" : "/contact");
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await page.keyboard.press("Tab");
        const skip = page.locator('a[href="#public-content"]');
        await expect(skip).toBeFocused();
        await page.keyboard.press("Enter");
        const name = locale === "fa" ? "نشانی ایمیل" : "Email address";
        await expect(page.getByRole("textbox", { name })).toBeVisible();
        expect(await page.getByRole("main").ariaSnapshot()).toContain(name);
        await checkAccessibility(page);
      });
    }
  }
});

test("the Persian project board fits short screens and anchors English descriptions below the title", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "teamboard-locale", value: "fa", url: baseURL }]);
  await page.goto("/login");
  await page.getByLabel("نشانی ایمیل", { exact: true }).fill("browser-test@example.com");
  await page.locator('input[autocomplete="current-password"]').fill(process.env.E2E_PASSWORD);
  await page.getByRole("button", { name: "ورود", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.goto("/dashboard/workspaces/chatunread/projects");
  const project = page.getByRole("link", { name: /Unread project/ }).filter({ visible: true }).first();
  await expect(project).toBeVisible();
  for (const height of [900, 600]) {
    await page.setViewportSize({ width: 1440, height });
    const sizes = await project.evaluate((card) => ({
      card: card.offsetHeight,
      board: card.parentElement.parentElement.offsetHeight,
      page: document.documentElement.scrollHeight,
    }));
    expect(sizes.board).toBeGreaterThanOrEqual((height === 900 ? 3 : 2) * sizes.card);
    expect(sizes.page).toBeLessThanOrEqual(height);
  }

  const description = "Planning and coordination for the new release across all teams";
  await page.route("**/api/v1/workspaces/chatunread/projects/*/", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), description } });
  });
  await project.click();
  const text = page.getByText(description, { exact: true });
  await expect(text).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const title = await page.getByRole("heading", { name: "Unread project" }).boundingBox();
  const details = await text.boundingBox();
  expect(details.y).toBeGreaterThan(title.y);
  expect(Math.abs(title.x + title.width - details.x - details.width)).toBeLessThan(2);

  const preview = page.getByRole("link", { name: /مشاهدهٔ اعضا/ });
  await expect(preview).toBeVisible();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(preview).toBeHidden();
  await expect(page.getByRole("link", { name: "اعضا", exact: true }).filter({ visible: true })).toBeVisible();
  await expect(text).toHaveCSS("direction", "ltr");
  await expect(text).toHaveCSS("text-overflow", "ellipsis");
  expect(await text.evaluate((node) => node.scrollWidth > node.clientWidth &&
    node.clientHeight <= parseFloat(getComputedStyle(node).lineHeight))).toBe(true);

  await page.getByRole("button", { name: "تغییر فضای کاری" }).filter({ visible: true }).click();
  const switcher = page.getByRole("dialog", { name: "تغییر فضای کاری" });
  const workspace = switcher.getByRole("link", { name: /Chat unread tests/ });
  await expect(workspace).toBeVisible();
  const sheet = await switcher.boundingBox();
  expect(sheet.width).toBe(360);
  expect(sheet.y + sheet.height).toBeCloseTo(740, 0);
  const name = await workspace.locator("bdi").boundingBox();
  const role = await workspace.locator("[data-role-tone]").boundingBox();
  expect(Math.abs(name.x + name.width - role.x - role.width)).toBeLessThan(2);
  await page.keyboard.press("Escape");
  await expect(switcher).toBeHidden();
});

for (const [locale, theme, width] of [
  ["en", "light", 1440], ["en", "dark", 390], ["fa", "light", 1440], ["fa", "dark", 390],
]) {
  test(`heavy Tasks and Dashboard remain usable with accessible dialogs in ${locale}/${theme}`, async ({ page, context, baseURL }, info) => {
    test.setTimeout(100_000);
    const fa = locale === "fa";
    const label = (en, persian) => fa ? persian : en;
    await page.setViewportSize({ width, height: 900 });
    await context.addCookies([
      { name: "teamboard-locale", value: locale, url: baseURL },
      { name: "teamboard-theme", value: theme, url: baseURL },
    ]);
    await page.goto("/login");
    await page.getByLabel(label("Email address", "نشانی ایمیل"), { exact: true }).fill("browser-quality@example.com");
    await page.locator('input[autocomplete="current-password"]').fill(process.env.E2E_PASSWORD);
    await page.getByRole("button", { name: label("Sign in", "ورود"), exact: true }).click();
    await expect(page.getByText(label("My tasks today", "کارهای امروز من"), { exact: true })).toBeVisible({ timeout: 20_000 });
    const metric = async () => page.evaluate(() => {
      const commits = performance.getEntriesByName("teamboard:dashboard-render").map((entry) => entry.duration).sort((a, b) => a - b);
      return { commits: commits.length, p95: commits[Math.ceil(0.95 * commits.length) - 1] ?? null, max: commits.at(-1) ?? null };
    });
    const dashboard = await metric();
    await page.goto("/dashboard/workspaces/uiquality/projects");
    await page.getByRole("link", { name: /UI quality project/ }).filter({ visible: true }).first().click();
    await expect(page.getByRole("button", { name: /Quality task/ }).filter({ visible: true }).first()).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    const sort = page.getByRole("combobox", { name: label("Sort by", "مرتب‌سازی بر اساس") });
    const mobile = width < 1100;
    const filterButton = page.getByRole("button", {
      name: mobile ? label("Task filters and view", "فیلترها و نمای کارها") : label("All task filters", "همهٔ فیلترهای کار"),
    });
    const filters = page.getByRole("dialog", { name: label("Filters", "فیلترها") });
    const filterSort = filters.locator("#task-ordering");
    const apply = filters.getByRole("button", { name: label("Apply filters", "اعمال فیلترها") });
    if (mobile) {
      await expect(sort).toHaveCount(0);
      await filterButton.click();
    }
    const ordering = mobile ? filterSort : sort;
    await expect(ordering).toHaveValue("position");
    const options = ["position", "due_date", "-due_date", "title", "-title", "priority", "-priority", "status", "-status"];
    const orderOptions = field => field.locator("option").evaluateAll(items => items.map(item => item.value));
    expect(await orderOptions(ordering)).toEqual(options);
    const cards = page.locator("article[data-task-id]");
    await ordering.selectOption("title");
    if (mobile) await apply.click();
    await expect(page).toHaveURL(/ordering=title/);
    await expect(cards.first()).toHaveAttribute("draggable", "false");
    await page.getByRole("button", { name: /Show \d+ more|نمایش.*مورد دیگر/ }).filter({ visible: true }).first().click();
    await expect(cards).toHaveCount(8);
    await expect(cards.nth(7)).toContainText("Quality task 007");
    const position = async field => {
      const box = await field.boundingBox();
      return fa ? -box.x : box.x;
    };
    if (mobile) {
      const add = page.getByRole("button", { name: label("Add list", "افزودن فهرست"), exact: true });
      expect(await position(filterButton)).toBeLessThan(await position(add));
      expect((await filterButton.boundingBox()).y).toBe((await add.boundingBox()).y);
      const filterBox = await filterButton.boundingBox();
      const addBox = await add.boundingBox();
      expect(Math.abs(fa ? filterBox.x - addBox.x - addBox.width : addBox.x - filterBox.x - filterBox.width)).toBeLessThanOrEqual(10);
      await expect(page.getByRole("button", { name: label("Edit list", "ویرایش فهرست"), exact: true })).toHaveCount(0);
    } else {
      expect(await position(sort)).toBeLessThan(await position(filterButton));
      const priority = page.getByRole("combobox", { name: label("Filter by priority", "فیلتر بر اساس اولویت") });
      expect(await position(priority)).toBeLessThan(await position(sort));
    }
    await filterButton.click();
    await expect(filters.locator("#task-ordering")).toHaveValue("title");
    expect(await orderOptions(filters.locator("#task-ordering"))).toEqual(options);
    await filters.locator("#task-ordering").selectOption("due_date");
    await filters.getByRole("button", { name: label("Apply filters", "اعمال فیلترها") }).click();
    if (!mobile) await expect(sort).toHaveValue("due_date");
    await expect(cards).toHaveCount(4);
    const dates = await cards.locator("time").evaluateAll(items => items.map(item => item.dateTime));
    expect(dates).toHaveLength(4);
    expect(new Set(dates).size).toBe(1);
    if (mobile) await filterButton.click();
    await ordering.selectOption("position");
    if (mobile) await apply.click();
    await expect(page).toHaveURL(/ordering=position/);
    await expect(cards.first()).toHaveAttribute("draggable", "true");

    const trigger = page.getByRole("button", { name: label("New task", "کار جدید"), exact: true }).filter({ visible: true }).first();
    await expect(trigger).toBeEnabled();
    await trigger.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: label("New task", "کار جدید"), exact: true });
    await expect(dialog).toBeVisible();
    if (mobile) await expect(dialog).toHaveCSS("direction", fa ? "ltr" : "rtl");
    await expect(dialog.getByText(label("Dependencies", "وابستگی‌ها"), { exact: false })).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: label("Dependency type", "نوع وابستگی") })).toHaveCount(0);
    await expect(dialog.getByLabel(label("Start date", "تاریخ شروع"))).toHaveValue(new Date().toISOString().slice(0, 10));
    await expect(dialog.getByLabel(label("Due date", "تاریخ سررسید"))).toHaveValue("");
    expect(await dialog.ariaSnapshot()).toContain(label("New task", "کار جدید"));
    for (let index = 0; index < 8; index++) {
      await page.keyboard.press(index < 4 ? "Tab" : "Shift+Tab");
      expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
    }
    await checkAccessibility(page, '[role="dialog"]');
    await dialog.getByText(label("Dependencies", "وابستگی‌ها"), { exact: false }).click();
    const dependencySearch = dialog.getByRole("searchbox", { name: label("Search tasks", "جست‌وجوی کارها") });
    await dependencySearch.fill("Quality task 23");
    const matches = dialog.getByRole("radiogroup", { name: label("Select task", "انتخاب کار") });
    await expect(matches.getByRole("radio")).toHaveCount(10);
    await matches.getByRole("radio", { name: "Quality task 239" }).check();
    await expect(dialog.getByRole("button", { name: label("Add dependency", "افزودن وابستگی") })).toBeEnabled();
    await dependencySearch.fill("Quality task 213");
    await expect(matches.getByRole("radio", { name: "Quality task 213" })).toBeChecked();
    await dialog.getByText(label("Dependencies", "وابستگی‌ها"), { exact: false }).click();
    const assignee = dialog.getByRole("button", { name: new RegExp("^" + label("Assignee:", "مسئول:")) });
    await assignee.click();
    const picker = page.getByRole("dialog", { name: label("Assignee", "مسئول"), exact: true });
    const search = picker.getByRole("textbox");
    if (width < 768) {
      await expect(search).not.toBeFocused();
      await search.click();
    }
    await expect(search).toBeFocused();
    await expect(picker.getByRole("button", { name: label("Assign to me", "واگذاری به من") })).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    const task = page.getByRole("button", { name: /^Quality task/ }).filter({ visible: true }).first();
    const card = page.locator("article[data-task-id]").filter({ has: task }).first();
    await expect(card).toBeVisible();
    const layout = await card.evaluate(node => {
      const [header, title, footer] = node.children;
      const start = element => element.getBoundingClientRect().left;
      const end = element => element.getBoundingClientRect().right;
      const rtl = getComputedStyle(node).direction === "rtl";
      const before = (a, b) => rtl ? start(a) > end(b) : end(a) < start(b);
      return {
        priorityBeforeCheckbox: before(header.firstElementChild, header.lastElementChild),
        titleAligned: Math.abs((rtl ? end : start)(header.firstElementChild) - (rtl ? end : start)(title)) < 1,
        avatarBeforeMenu: before(footer.firstElementChild, footer.lastElementChild),
        menuAtEnd: Math.abs((rtl ? start : end)(footer.lastElementChild) - (rtl ? start : end)(title)) < 1,
      };
    });
    expect(layout).toEqual({ priorityBeforeCheckbox: true, titleAligned: true, avatarBeforeMenu: true, menuAtEnd: true });
    await task.click();
    const drawer = page.getByRole("dialog", { name: label("Task", "کار"), exact: true });
    const checklist = drawer.getByRole("button", { name: label("Checklist", "چک‌لیست"), exact: true });
    if (width < 900) {
      const comments = drawer.getByRole("button", { name: new RegExp("^" + label("Comments", "نظرها")) });
      await expect(comments).toHaveCSS("white-space", "nowrap");
      await expect(comments.locator("span")).toBeVisible();
      expect(await comments.evaluate(button => button.scrollWidth - button.clientWidth)).toBeLessThanOrEqual(1);
      await checklist.click();
    } else {
      await expect(drawer.locator("[data-comment-thread]")).toHaveCSS("border-top-width", "1px");
    }
    const input = drawer.getByRole("textbox", { name: label("Add an item", "افزودن مورد جدید") });
    await expect(input).toBeVisible();
    await expect.poll(() => drawer.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      return [...el.querySelectorAll("input,button,progress,textarea,select")].filter(child => {
        const box = child.getBoundingClientRect();
        return box.width && (box.left < bounds.left || box.right > bounds.right);
      }).map(child => child.outerHTML.slice(0, 100));
    })).toEqual([]);
    await expect.poll(() => drawer.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await checkAccessibility(page, '[role="dialog"]');
    await page.screenshot({ path: info.outputPath("checklist.png") });
    for (const [tab, name, lines] of [
      [label("Comments", "نظرها"), label("Write a comment", "نوشتن نظر"), 4],
      [label("Details", "جزئیات"), label("Description", "توضیحات"), 5],
    ]) {
      if (width < 900) await drawer.getByRole("button", { name: new RegExp("^" + tab) }).click();
      const field = drawer.getByRole("textbox", { name, exact: true });
      if (mobile) {
        const directions = await field.evaluate(node => {
          let parent = node.parentElement;
          while (parent && getComputedStyle(parent).overflowY !== "auto") parent = parent.parentElement;
          return [getComputedStyle(parent).direction, getComputedStyle(node).direction, getComputedStyle(parent).scrollbarWidth];
        });
        expect(directions).toEqual(fa ? ["ltr", "rtl", "none"] : ["rtl", "ltr", "none"]);
      }
      const original = await field.inputValue();
      await field.scrollIntoViewIfNeeded();
      await field.fill(Array.from({ length: lines }, (_, index) => label("Line ", "سطر ") + (index + 1)).join("\n"));
      await expect(field).toBeInViewport({ ratio: 0.99 });
      expect(await field.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
      expect(await field.evaluate(el => el.scrollTop)).toBe(0);
      await field.fill(original);
      if (mobile && tab === label("Details", "جزئیات")) {
        await field.evaluate(node => {
          let parent = node.parentElement;
          while (parent && getComputedStyle(parent).overflowY !== "auto") parent = parent.parentElement;
          parent.scrollTop = 0;
        });
        await page.screenshot({ path: info.outputPath("details.png") });
      }
    }
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    const tasks = await metric();
    if (process.env.NEXT_PUBLIC_TEAMBOARD_PROFILE_UI === "1") {
      expect(dashboard.commits).toBeGreaterThan(0);
      expect(tasks.commits).toBeGreaterThan(0);
      console.log(`ui_profile ${locale}/${theme}`, { dashboard, tasks });
    }
    await page.screenshot({ path: info.outputPath("tasks.png") });
  });
}

test("all public pages have one primary heading and keyboard-accessible landmarks", async ({ page, context, baseURL }) => {
  test.setTimeout(180000);
  for (const locale of ["en", "fa"]) {
    for (const theme of ["light", "dark"]) {
      await context.addCookies([
        { name: "teamboard-locale", value: locale, url: baseURL },
        { name: "teamboard-theme", value: theme, url: baseURL },
      ]);
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of ["", "/about", "/blog", "/contact", "/support", "/privacy", "/terms", "/mcp"]) {
          await test.step(`${locale}/${theme}/${width}${path}`, async () => {
            await page.goto((locale === "fa" ? "/fa" : "") + path || "/");
            await expect(page.getByRole("main")).toHaveCount(1);
            await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
            await expect(page.locator("html")).toHaveAttribute("lang", locale);
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            await checkAccessibility(page);
          });
        }
      }
    }
  }
});
