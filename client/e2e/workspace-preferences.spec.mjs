import { expect, test } from "@playwright/test";

const workspace = "/dashboard/workspaces/chatunread";
const workspaceViews = [
  ["dashboard", "Hello", "سلام"],
  ["projects", "Projects", "پروژه‌ها"],
  ["calendar", "Calendar", "تقویم"],
  ["chats", "Chats", "گفت‌وگوها"],
  ["reports", "Reports", "گزارش‌ها"],
  ["members", "Members", "اعضا"],
  ["invitations", "Invitations", "دعوت‌نامه‌ها"],
  ["settings", "Settings", "تنظیمات"],
];
const projectViews = [
  ["tasks", "Add list", "افزودن فهرست"],
  ["calendar", "Calendar", "تقویم"],
  ["chat", "Chats", "گفت‌وگوها"],
  ["gantt", "Gantt chart", "نمودار گانت"],
  ["reports", "Reports", "گزارش‌ها"],
  ["members", "Members", "اعضا"],
  ["settings", "Project details", "جزئیات پروژه"],
];

async function expectReflow(page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const locale of ["en", "fa"]) {
  for (const theme of ["light", "dark"]) {
    test(`workspace and project routes render in ${locale}/${theme} on desktop and mobile`, async ({ page, context, baseURL }, info) => {
      test.setTimeout(150_000);
      const isPersian = locale === "fa";
      const label = (english, persian) => isPersian ? persian : english;
      await context.addCookies([
        { name: "teamboard-locale", value: locale, url: baseURL },
        { name: "teamboard-theme", value: theme, url: baseURL },
      ]);
      await page.goto("/login");
      const root = page.locator("html");
      await expect(root).toHaveAttribute("lang", locale);
      await expect(root).toHaveAttribute("dir", isPersian ? "rtl" : "ltr");
      await expect(root).toHaveAttribute("data-theme", theme);
      await expect(root).toHaveCSS("color-scheme", theme);
      if (isPersian && process.env.IRANSANSX_WEBFONT === "1") {
        const loaded = await page.evaluate(async () => {
          await document.fonts.ready;
          const installed = document.querySelector('link[href="/fonts/iransansx/faces.css"]');
          const expected = installed ? [100, 200, 300, 400, 500, 600, 700, 800, 900, 950, 1000] : [400];
          return Promise.all(expected.map(async (weight) => {
            const faces = await document.fonts.load(`${weight} 16px "IranSansX"`, "تیم بورد");
            return faces.some((face) => face.status === "loaded" && Number(face.weight) === weight);
          }));
        });
        expect(loaded.every(Boolean)).toBe(true);
      }
      await page.getByLabel(label("Email address", "نشانی ایمیل"), { exact: true }).fill("browser-test@example.com");
      await page.locator('input[autocomplete="current-password"]').fill(process.env.E2E_PASSWORD);
      await page.getByRole("button", { name: label("Sign in", "ورود"), exact: true }).click();
      await expect(page).toHaveURL(/\/dashboard/);

      await page.goto(`${workspace}/projects`);
      const project = page.getByRole("link", { name: "Unread project" }).filter({ visible: true }).first();
      await expect(project).toBeVisible();
      const href = await project.getAttribute("href");
      expect(href).toMatch(/\/projects\/[\w-]+(?:\/tasks)?$/);
      const projectBase = href.replace(/\/tasks$/, "");

      for (const [scope, base, views] of [["workspace", workspace, workspaceViews], ["project", projectBase, projectViews]]) {
        for (const [route, english, persian] of views) {
          await test.step(`${scope} ${route}`, async () => {
            await page.setViewportSize({ width: 1440, height: 900 });
            const response = await page.goto(`${base}/${route}`);
            expect(response.headers()["x-robots-tag"]).toContain("noindex");
            await expect(root).toHaveAttribute("lang", locale);
            await expect(root).toHaveAttribute("data-theme", theme);
            const role = route === "tasks" ? "button" : ["chat", "chats"].includes(route) ? "region" : "heading";
            const target = page.getByRole(role, { name: label(english, persian), exact: route !== "dashboard" }).filter({ visible: true }).first();
            await expect(target).toBeVisible();
            if (route === "dashboard") {
              await expect(page.getByText(label("My tasks today", "کارهای امروز من"), { exact: true })).toBeVisible();
            }
            await expectReflow(page);
            if (route === "dashboard" && isPersian && theme === "dark") {
              await page.screenshot({ path: info.outputPath("workspace-desktop.png") });
            }
            await page.setViewportSize({ width: 390, height: 844 });
            await expect(target).toBeVisible();
            await expectReflow(page);
            if (scope === "project") {
              const tabs = page.getByRole("navigation", { name: label("Project navigation", "ناوبری پروژه") });
              const active = tabs.locator('[aria-current="page"]');
              await expect(active).toBeInViewport({ ratio: 0.99 });
              if (route === "tasks") {
                const visible = await tabs.evaluate(nav => {
                  const bounds = nav.getBoundingClientRect();
                  return [...nav.querySelectorAll("a")].map(link => {
                    const box = link.getBoundingClientRect();
                    return Math.max(0, Math.min(box.right, bounds.right) - Math.max(box.left, bounds.left)) / box.width;
                  });
                });
                expect(visible.slice(0, 4).every(ratio => ratio > .99)).toBe(true);
                expect(visible[4]).toBeGreaterThan(.3);
                expect(visible[4]).toBeLessThan(.7);
                expect(visible[5]).toBe(0);
              }
            }
            if (route === "projects") {
              const arrows = page.locator('article span[style*="arrow-right.svg"]');
              await expect(arrows.first()).toBeVisible();
              for (const arrow of await arrows.all()) {
                await expect(arrow).toHaveCSS("transform", isPersian ? "matrix(-1, 0, 0, 1, 0, 0)" : "none");
              }
            }
            if (route === "chat") {
              await expect(page.getByRole("log")).toHaveCSS("direction", isPersian ? "ltr" : "rtl");
              const send = page.getByRole("button", { name: label("Send message", "ارسال پیام"), exact: true });
              await expect(send).toBeVisible();
              const bar = await page.getByRole("navigation", { name: label("Dashboard", "داشبورد"), exact: true }).boundingBox();
              const button = await send.boundingBox();
              expect(button.y + button.height).toBeLessThanOrEqual(bar.y);
            }
            if (route === "dashboard" && isPersian && theme === "dark") {
              await page.screenshot({ path: info.outputPath("workspace-mobile.png") });
            }
          });
        }
      }
    });
  }
}
