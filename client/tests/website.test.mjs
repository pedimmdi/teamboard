import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import { loadSource } from "./load-source.mjs";

const website = loadSource("../src/lib/website.ts", { process: { env: {} } });

test("public Markdown rendering rejects raw HTML and unsafe link protocols", () => {
  const html = renderToStaticMarkup(React.createElement(Markdown, { skipHtml: true },
    "## Heading\n\n<script>alert(1)</script>\n\n[attack](javascript:alert(1))"));
  assert.match(html, /<h2>Heading<\/h2>/);
  assert.doesNotMatch(html, /<script|href="javascript:/);
});

test("public metadata is canonical and structured data cannot break out of its script", () => {
  const output = website.jsonLd({ headline: "</script><script>alert(1)</script>" });
  assert.doesNotMatch(output, /</);
  assert.equal(JSON.parse(output).headline, "</script><script>alert(1)</script>");

  const meta = website.publicMetadata("Title", "Description", "/blog?page=2", "en", false);
  assert.equal(meta.alternates.canonical, "/blog?page=2");
  assert.equal(meta.openGraph.url, "/blog?page=2");
  assert.equal(meta.alternates.languages, undefined);
  assert.equal(meta.twitter.images[0].alt, "TeamBoard");
});

test("articles with optional excerpts still have localized descriptions", () => {
  assert.equal(website.articleDescription("A clearer workflow", " A preview ", "en"), "A preview");
  assert.equal(website.articleDescription("A clearer workflow", "", "en"), "Read “A clearer workflow” on the TeamBoard blog");
  assert.equal(website.articleDescription("روالی روشن‌تر", "  ", "fa"), "روالی روشن‌تر را در وبلاگ تیم بورد بخوانید");
});

test("Persian pages are self-canonical with reciprocal language metadata", () => {
  const meta = website.publicMetadata("وبلاگ تیم بورد", "نوشته‌های تیم بورد", "/blog", "fa");
  assert.equal(meta.alternates.canonical, "/fa/blog");
  assert.equal(meta.alternates.languages.en, "/blog");
  assert.equal(meta.alternates.languages.fa, "/fa/blog");
  assert.equal(meta.alternates.languages["x-default"], "/blog");
  assert.equal(meta.openGraph.locale, "fa_IR");
  assert.equal(meta.openGraph.alternateLocale[0], "en_US");
});

const imagePath = "/api/v1/website/blog-images/e6fe3a34-aff9-4316-82d0-1080bd106b88/";
const article = {
  title: "اولین نوشته", slug: "اولین-نوشته", excerpt: "معرفی", has_persian_translation: true,
  seo_title: "برنامه‌ریزی تیمی", seo_description: "روش‌های برنامه‌ریزی برای تیم‌ها",
  cover_image: imagePath, cover_width: 1080, cover_height: 720, cover_alt: "تابلوی پروژه",
  published_at: "2026-02-01T10:00:00Z", updated_at: "2026-03-01T10:00:00Z",
};

test("article metadata uses the localized search copy and published cover", () => {
  const { articleMetadata } = loadSource("../src/lib/website.ts", {
    process: { env: { NEXT_PUBLIC_API_URL: "https://api.example.test/" } },
  });
  const meta = articleMetadata(article, "fa");
  assert.equal(meta.title.absolute, "برنامه‌ریزی تیمی | تیم بورد");
  assert.equal(meta.description, article.seo_description);
  assert.equal(meta.alternates.canonical, `/fa/blog/${encodeURIComponent(article.slug)}`);
  assert.equal(meta.openGraph.type, "article");
  assert.equal(meta.openGraph.publishedTime, article.published_at);
  assert.equal(meta.openGraph.modifiedTime, article.updated_at);
  assert.equal(meta.openGraph.images[0].url, "https://api.example.test" + imagePath);
  assert.equal(meta.twitter.images[0].width, 1080);
  assert.equal(meta.twitter.images[0].height, 720);
  assert.equal(meta.twitter.images[0].alt, article.cover_alt);
});

test("untranslated articles keep canonical English metadata and safe image fallbacks", () => {
  const meta = website.articleMetadata({
    ...article, slug: "example", title: "Example", excerpt: "Intro", has_persian_translation: false,
    seo_title: "", seo_description: " ", cover_image: "https://elsewhere.test/track.gif",
  }, "fa");
  assert.equal(meta.robots.index, false);
  assert.equal(meta.alternates.canonical, "/blog/example");
  assert.equal(meta.alternates.languages, undefined);
  assert.equal(meta.openGraph.title, "Example");
  assert.equal(meta.twitter.description, "Intro");
  assert.equal(meta.twitter.images[0].url, "/opengraph-image");
});

test("Markdown permits published blog images and blocks remote embeds and arbitrary API routes", () => {
  const { MarkdownImage } = loadSource("../src/components/website/article-image.tsx", {
    React,
    require: (name) => {
      if (name === "react") return React;
      if (name === "@/lib/website") return website;
      if (name === "next/image") return function MockImage({ src, alt }) {
        return React.createElement("img", { src, alt });
      };
      if (name.endsWith(".module.css")) return {};
      throw new Error(name);
    },
  });
  const html = renderToStaticMarkup(React.createElement(Markdown, {
    skipHtml: true, components: { img: MarkdownImage },
  }, `![Cover](${imagePath})\n\n![External](https://elsewhere.test/track.gif)\n\n![Other](/api/v1/accounts/)`));
  assert.match(html, /alt="Cover"/);
  assert.ok(html.includes("http://localhost:8000" + imagePath));
  assert.equal(html.match(/<img /g)?.length, 1);
  assert.doesNotMatch(html, /elsewhere|accounts/);
  for (const bad of [imagePath + "?query", imagePath + "../", imagePath.slice(0, -1), "/" + imagePath, "data:image/svg+xml"]) {
    assert.equal(website.blogImageUrl(bad), null);
  }
});
