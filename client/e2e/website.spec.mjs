import {test,expect} from "@playwright/test";
test("public website is accessible, searchable and supports safe articles and contact recovery",async({page,request})=>{
 test.setTimeout(120000);
 await page.addInitScript(()=>{
   window.websiteMetrics={lcp:null,cls:0};
   try {new PerformanceObserver(list=>{for(const entry of list.getEntries())window.websiteMetrics.lcp=entry.startTime;}).observe({type:"largest-contentful-paint",buffered:true});
   new PerformanceObserver(list=>{for(const entry of list.getEntries())if(!entry.hadRecentInput)window.websiteMetrics.cls+=entry.value;}).observe({type:"layout-shift",buffered:true});} catch {}
 });
 await page.goto("/");
 await expect(page.getByRole("heading",{level:1})).toContainText("Manage projects, bring your team together");
 await expect(page.getByRole("heading", { name: "Website article 0" })).toBeVisible();
 await expect(page.getByRole("navigation",{name:"Main navigation"})).toBeVisible();
 await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content",/TeamBoard/);
 console.log("landing_lab_metrics",await page.evaluate(()=>({paint:window.websiteMetrics,dom_ready_ms:performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd,js_transfer_bytes:performance.getEntriesByType("resource").filter(r=>r.name.includes(".js")).reduce((sum,r)=>sum+r.encodedBodySize,0)})));
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:"test-results/website-home-mobile.png",fullPage:true});
 await page.setViewportSize({width:1440,height:900});
 await page.screenshot({path:"test-results/website-home-desktop.png",fullPage:true});
 await page.goto("/blog");
 await expect(page.getByRole("article")).toHaveCount(10);
 await page.getByRole("link",{name:"Next →",exact:true}).click();
 await expect(page).toHaveURL(/page=2/);
 await expect(page).toHaveTitle("Project Management & Teamwork Guides | TeamBoard Blog — Page 2");
 await expect(page.getByRole("article")).toHaveCount(1);
 await page.goto("/blog/website-0");
 await expect(page.getByRole("heading",{name:"A clearer workflow"})).toBeVisible();
 const related = page.getByRole("region", { name: "More from the blog" });
 await expect(related.getByRole("heading", { level: 3 })).toHaveCount(3);
 await expect(related.getByRole("link", { name: "Website article 1" })).toHaveAttribute("href", "/blog/website-1");
 await expect(related.locator("time").first()).toHaveText(/^\d{1,2} [A-Za-z]+ \d{4}$/);
 await expect(related.locator('a[href="/blog/website-0"]')).toHaveCount(0);
 expect(await page.evaluate(()=>window.websiteUnsafe)).toBeUndefined();
 await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
 await page.goto("/blog/nonexistent-website-post");
 await expect(page.getByRole("heading",{name:"404"})).toBeVisible();
 await page.goto("/contact");
 for(const [label,value] of [["Your name","Website tester"],["Email address","website@example.com"],["Subject","Test enquiry"],["Message","A browser test enquiry."]])await page.getByLabel(label,{exact:true}).fill(value);
 let code=400;
 await page.route("**/api/v1/website/contact/",route=>route.fulfill({status:code,headers:{"Retry-After":"60","Access-Control-Expose-Headers":"Retry-After"},contentType:"application/json",body:JSON.stringify({email:["Check your email address."]})}));
 for(const [status,message] of [[400,"highlighted"],[413,"too large"],[429,"wait 60 seconds"]]){code=status;await page.getByRole("button",{name:"Send message",exact:true}).click();await expect(page.locator("form").getByRole("alert")).toContainText(message);await expect(page.getByLabel("Your name")).toHaveValue("Website tester");}
 await page.unroute("**/api/v1/website/contact/");
 await page.route("**/api/v1/website/contact/", route => route.abort("timedout"));
 await page.getByRole("button", { name: "Send message", exact: true }).click();
 await expect(page.locator("form").getByRole("alert")).toContainText("Unable to connect");
 await expect(page.getByLabel("Message", { exact: true })).toHaveValue("A browser test enquiry.");
 await page.unroute("**/api/v1/website/contact/");
 await page.getByRole("button",{name:"Send message",exact:true}).click();
 await expect(page.locator("form").getByRole("status")).toContainText("has been received");
 await page.setViewportSize({width:390,height:844});
 await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:"test-results/website-contact-mobile.png",fullPage:true});
 const robots=await request.get("/robots.txt");expect(await robots.text()).toContain("/dashboard/");
 const sitemap=await request.get("/sitemap.xml");expect(sitemap.ok()).toBe(true);expect(await sitemap.text()).toContain("/blog/website-0");
});

const pageTitles = {
  en: {
    "": "TeamBoard | Free Project and Task Management Software",
    "/about": "About TeamBoard | Open-Source Project Management",
    "/blog": "Project Management & Teamwork Guides | TeamBoard Blog",
    "/mcp": "Connect ChatGPT to TeamBoard with MCP",
    "/contact": "Contact TeamBoard",
    "/support": "Support the TeamBoard Open Source Project",
    "/terms": "Terms of Use | TeamBoard",
    "/privacy": "Privacy Policy | TeamBoard",
  },
  fa: {
    "": "تیم بورد | نرم‌افزار رایگان مدیریت پروژه و وظایف",
    "/about": "درباره تیم بورد | نرم‌افزار متن‌باز مدیریت پروژه",
    "/blog": "وبلاگ تیم بورد | آموزش مدیریت پروژه و کار تیمی",
    "/mcp": "اتصال ChatGPT به تیم بورد با MCP",
    "/contact": "تماس با تیم بورد",
    "/support": "حمایت از پروژه متن‌باز تیم بورد",
    "/terms": "شرایط استفاده | تیم بورد",
    "/privacy": "سیاست حریم خصوصی | تیم بورد",
  },
};

test("About presents the brand, values and localized actions independently of the homepage", async ({ page }) => {
  for (const locale of ["en", "fa"]) {
    const fa = locale === "fa";
    const prefix = fa ? "/fa" : "";
    const text = (en, persian) => fa ? persian : en;
    await page.goto(prefix + "/about");
    const main = page.getByRole("main");
    await expect(page.locator("meta[name=description]")).toHaveAttribute("content", text(
      "Learn about TeamBoard, a free, open-source project management platform built to simplify task management, project planning, and team collaboration.",
      "با تیم بورد، نرم‌افزار رایگان و متن‌باز مدیریت پروژه، مدیریت وظایف و همکاری تیمی آشنا شوید و درباره اهداف، ارزش‌ها و مسیر توسعه آن بیشتر بدانید.",
    ));
    await expect(main.locator("h1")).toHaveText(text(
      "About TeamBoard: Better Project Management, Better Teamwork", "درباره تیم بورد؛ مدیریت پروژه، همکاری بهتر",
    ));
    await expect(main.locator("h2")).toHaveText([
      text("Why We Built TeamBoard", "چرا تیم بورد را ساختیم؟"),
      text("Our Mission", "مأموریت ما"),
      text("Our Values", "ارزش‌های ما"),
      text("Who Is TeamBoard For?", "تیم بورد برای چه کسانی ساخته شده است؟"),
      text("An Open-Source Project, Built Together", "یک پروژه متن‌باز با آینده‌ای مشترک"),
      text("Start Managing Your Projects with TeamBoard", "مدیریت پروژه‌های خود را با تیم بورد شروع کنید"),
    ]);
    await expect(main.locator("h3")).toHaveText(text(
      ["Simplicity", "Collaboration", "Open Source", "Accessibility"],
      ["سادگی", "همکاری", "متن‌باز بودن", "دسترسی‌پذیری"],
    ));
    await expect(main.locator("li")).toHaveCount(6);
    for (const [label, href] of [
      [text("View on GitHub", "مشاهده پروژه در گیت‌هاب"), "https://github.com/pedimmdi/teamboard"],
      [text("Contact Us", "تماس با ما"), prefix + "/contact"],
      [text("Support TeamBoard", "حمایت از تیم بورد"), prefix + "/support"],
      [text("Get Started for Free", "شروع رایگان با تیم بورد"), "/register"],
    ]) {
      await expect(main.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
    }
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(main.locator("a").last()).toBeVisible();
    }
  }
});

test("public routes avoid anonymous refresh and expose localized metadata and icons", async ({ page, request }) => {
  test.setTimeout(90000);
  const refreshes = [];
  page.on("request", req => {
    if (req.url().includes("/accounts/refresh/")) refreshes.push(req.url());
  });
  const icons = await request.get("/favicon.ico");
  expect(icons.ok()).toBe(true);
  expect((await icons.body()).readUInt16LE(4)).toBeGreaterThan(2);
  const images = new Set();
  for (const prefix of ["", "/fa"]) {
    for (const path of ["", "/about", "/blog", "/mcp", "/contact", "/support", "/terms", "/privacy"]) {
      const expected = prefix + path || "/";
      expect((await page.goto(expected + "?utm_source=preview")).status()).toBe(200);
      const locale = prefix ? "fa" : "en";
      const title = pageTitles[locale][path];
      await expect(page).toHaveTitle(title);
      const description = await page.locator("meta[name=description]").getAttribute("content");
      for (const [selector, value] of [
        ['meta[property="og:title"]', title], ['meta[name="twitter:title"]', title],
        ['meta[property="og:description"]', description], ['meta[name="twitter:description"]', description],
      ]) {
        await expect(page.locator(selector)).toHaveAttribute("content", value);
      }
      for (const lang of ["en", "fa", "x-default"]) {
        const href = await page.locator(`link[hreflang="${lang}"]`).getAttribute("href");
        expect(new URL(href).pathname).toBe((lang === "fa" ? "/fa" : "") + path || "/");
      }
      if (!path) {
        const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
        expect(schema["@graph"].find(item => item["@type"] === "WebApplication").description).toBe(description);
        await expect(page.locator("main a[href='/register']")).toHaveCount(2);
        // The browser fixture publishes only website-0 in Persian.
        await expect(page.locator("main article a[href*='/blog/']")).toHaveCount(prefix ? 1 : 3);
      }
      await expect(page.locator("h1")).toHaveCount(1);
      expect(new URL(await page.locator("link[rel=canonical]").getAttribute("href")).pathname).toBe(expected);
      expect(await page.locator("meta[name=description]").getAttribute("content")).toBeTruthy();
      await expect(page.locator("link[hreflang]")).toHaveCount(3);
      const image = new URL(await page.locator('meta[property="og:image"]').getAttribute("content"));
      expect(image.pathname).toContain(prefix ? "/fa-" : "/en-");
      images.add(image.pathname);
      expect((await request.get(image.pathname)).ok()).toBe(true);
      await expect(page.locator("link[rel=icon]").first()).toHaveAttribute("href", /favicon\.ico/);
    }
  }
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /dashboard");
  expect(robots).toContain("/sitemap.xml");
  expect(images.size).toBe(16);
  expect(refreshes).toEqual([]);
  const options = { headers: {Cookie:"teamboard-locale=fa"}, maxRedirects:0 };
  const homepage = await request.get("/?utm_source=a", options);
  expect(homepage.status()).toBe(200);
  expect(await homepage.text()).toMatch(/<html[^>]+lang="en"/);
  expect((await request.get("/blog",options)).status()).toBe(200);
  expect((await request.get("/",{...options,headers:{...options.headers,"User-Agent":"Googlebot"}})).status()).toBe(200);
});
for (const [path, prefix, alt] of [
  ["", "teamboard", { en: /Three teammates.*Kanban board/, fa: /سه هم‌تیمی.*برد کانبان/ }],
  ["/about", "teamboard-about", { en: /Four teammates.*TeamBoard/, fa: /چهار هم‌تیمی.*تیم بورد/ }],
  ["/mcp", "teamboard-mcp", { en: /AI assistant.*TeamBoard/, fa: /دستیار هوش مصنوعی.*تیم بورد/ }],
]) {
  test(`${path || "/"} downloads just its localized responsive WebP`, async ({ context }) => {
    for (const locale of ["en", "fa"]) {
      for (const width of [390, 768, 1440]) {
        // Resizing the previous page can fetch its other <picture> source before navigation.
        const page = await context.newPage();
        await page.setViewportSize({ width, height: 900 });
        const downloads = [];
        const record = req => {
          if (req.url().includes("/brand/teamboard-")) downloads.push(new URL(req.url()).pathname);
        };
        page.on("request", record);
        await page.goto((locale === "fa" ? "/fa" : "") + path || "/");
        const image = page.locator("main picture img");
        await image.evaluate(el => el.decode());
        const size = width <= 640 ? "mobile" : "desktop";
        const expected = `/brand/${prefix}-${locale}-${size}.webp`;
        expect(await image.evaluate(el => new URL(el.currentSrc).pathname)).toBe(expected);
        expect(downloads).toEqual([expected]);
        expect(await image.evaluate(el => [el.naturalWidth, el.naturalHeight])).toEqual(width <= 640 ? [900, 720] : [1536, 896]);
        await expect(image).toHaveAttribute("alt", alt[locale]);
        if (path) {
          await expect(page.locator("main article > header h1 + p + div picture img")).toHaveCount(1);
          const bounds = await image.boundingBox();
          expect(Math.abs(bounds.x + bounds.width / 2 - width / 2)).toBeLessThan(1);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        }
        await page.close();
      }
    }
  });
}

test("public translations have independent SEO and readable desktop and mobile layouts", async ({ page, request }) => {
  test.setTimeout(120_000);
  const landing = await request.get("/fa");
  expect(landing.ok()).toBe(true);
  const landingHtml = await landing.text();
  expect(landingHtml).toMatch(/<html[^>]*lang="fa"[^>]*dir="rtl"/);
  if (process.env.IRANSANSX_WEBFONT !== "1" || landingHtml.includes("/fonts/iransansx/faces.css")) {
    expect(landingHtml).toMatch(/<link(?=[^>]*rel="preload")(?=[^>]*as="font")[^>]*href="\/fonts\/(?:iransansx\/IRANSansXFaNum-Regular|open\/vazirmatn-arabic-wght-normal)\.woff2"/);
  }
  const englishHtml = await (await request.get("/")).text();
  expect(englishHtml).not.toMatch(/<link(?=[^>]*rel="preload")(?=[^>]*as="font")[^>]*href="\/fonts\//);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const navLinks = page.getByRole("banner").getByRole("navigation").getByRole("link");
  await expect(navLinks).toHaveText(["Blog", "Connect to AI", "About", "Contact"]);
  const scrollColors = () => page.locator("html").evaluate(el => getComputedStyle(el).scrollbarColor);
  const light = await scrollColors();
  expect(light).not.toBe("auto");
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.getByRole("link", { name: "Switch to Persian" }).click();
  await expect(page).toHaveURL(/\/fa$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("همکاری بهتر تیم‌ها");
  await expect(navLinks).toHaveText(["وبلاگ", "اتصال به هوش مصنوعی", "درباره ما", "تماس با ما"]);
  await expect(navLinks.nth(1)).toHaveAttribute("href", "/fa/mcp");
  await expect(page.locator("footer nav a[href='/fa/mcp']")).toHaveText("MCP");
  expect(await scrollColors()).not.toBe(light);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/fa$/);
  await expect.poll(async () => {
    const href = await page.locator('link[hreflang="en"]').getAttribute("href");
    return new URL(href).pathname;
  }).toBe("/");
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute("content", "fa_IR");
  await page.screenshot({ path: "test-results/website-fa-desktop-dark.png", fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  for (const [path, title] of [
    ["/fa", "همکاری بهتر تیم‌ها"],
    ["/fa/about", "درباره تیم بورد؛ مدیریت پروژه، همکاری بهتر"],
    ["/fa/blog", "راهنمای مدیریت پروژه و کار تیمی"],
    ["/fa/blog/website-0", "اولین نوشته تیم بورد"],
    ["/fa/contact", "تماس با تیم بورد"],
    ["/fa/privacy", "سیاست حریم خصوصی"],
    ["/fa/terms", "شرایط استفاده"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }

  await page.goto("/fa/blog/website-0");
  await expect(page.getByRole("heading", { name: "روالی روشن‌تر" })).toBeVisible();
  await expect(page.getByRole("region", { name: "مطالب دیگر وبلاگ" })).toHaveCount(0);
  await expect(page.locator('link[hreflang="en"]')).toHaveAttribute("href", /\/blog\/website-0$/);
  await page.getByRole("link", { name: "تغییر زبان به انگلیسی" }).click();
  await expect(page).toHaveURL(/\/blog\/website-0$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { name: "A clearer workflow" })).toBeVisible();
  await expect(page.locator('link[hreflang="fa"]')).toHaveAttribute("href", /\/fa\/blog\/website-0$/);

  await page.goto("/fa/blog/website-1");
  await expect(page.getByRole("region", { name: "More from the blog" })).toHaveCSS("direction", "ltr");
  await expect(page.getByText("این نوشته فعلاً فقط به انگلیسی منتشر شده")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('link[hreflang="fa"]')).toHaveCount(0);

  const sitemap = await request.get("/sitemap.xml");
  const xml = await sitemap.text();
  expect(xml).toContain("/fa/blog/website-0");
  expect(xml).not.toContain("/fa/blog/website-1");
  expect(xml).toContain('hreflang="fa"');
});

test("footer keeps Terms under MCP on mobile and avoids duplicate page links", async ({ page }) => {
  test.setTimeout(60_000);
  for (const prefix of ["", "/fa"]) {
    for (const [path, target] of [["support", "contact"], ["privacy", "contact"], ["terms", "privacy"]]) {
      await page.goto(prefix + "/" + path);
      await expect(page.locator("main h1")).toBeVisible();
      await expect(page.locator('main a[href="' + prefix + "/" + target + '"]')).toHaveCount(0);
      await expect(page.locator('footer a[href="' + prefix + "/" + target + '"]')).toHaveCount(1);
    }
    if (!prefix) {
      await page.evaluate(() => document.fonts.ready);
      for (const width of [821, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const lines = await page.locator("footer p").evaluate(el => el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
        expect(lines).toBeLessThan(width === 821 ? 2.1 : 1.1);
      }
    }
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const position = (path) => page.locator('footer nav a[href="' + prefix + "/" + path + '"]').boundingBox();
      const [mcp, terms, support] = await Promise.all(["mcp", "terms", "support"].map(position));
      const start = (box) => prefix ? box.x + box.width : box.x;
      expect(start(terms)).toBeCloseTo(start(mcp), 0);
      expect(terms.y).toBeGreaterThan(mcp.y);
      expect(prefix ? terms.x > support.x : terms.x < support.x).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
});

test("direct Persian visitors can submit contact forms and retain RTL into login", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/fa/contact");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.getByLabel("نام شما")).toBeVisible();
  await expect(page.getByLabel("نشانی ایمیل")).toHaveAttribute("dir", "ltr");
  for (const [label, value] of [["نام شما", "آزمایش تیم بورد"], ["نشانی ایمیل", "fa@example.com"], ["موضوع", "پرسش درباره تیم بورد"], ["پیام", "این یک پیام آزمایشی است."]]) {
    await page.getByLabel(label, { exact: true }).fill(value);
  }
  await page.route("**/api/v1/website/contact/", (route) => route.fulfill({ status: 429, headers: { "Retry-After": "60", "Access-Control-Expose-Headers": "Retry-After" } }));
  await page.getByRole("button", { name: "ارسال پیام" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("۶۰ ثانیه");
  await expect(page.getByLabel("نام شما")).toHaveValue("آزمایش تیم بورد");
  await page.unroute("**/api/v1/website/contact/");
  await page.route("**/api/v1/website/contact/", (route) => route.fulfill({ status: 201, contentType: "application/json", body: "{}" }));
  await page.getByRole("button", { name: "ارسال پیام" }).click();
  await expect(page.locator("form").getByRole("status")).toContainText("پیامتان دریافت شد");
  await page.screenshot({ path: "test-results/website-fa-contact-mobile.png", fullPage: true });
  await page.getByRole("link", { name: "ورود", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});
