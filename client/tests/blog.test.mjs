import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./load-source.mjs";

const { articleAuthUrl, getArticleReturn } = loadSource("../src/lib/blog-return.ts", { URLSearchParams });

test("only discussion links on a single localized article can be auth destinations", () => {
  for (const path of ["/blog/website-0#comments", "/fa/blog/نوشته-یک#comments"]) {
    for (const route of ["/login", "/register"]) {
      const url = new URL(articleAuthUrl(route, path), "https://example.test");
      assert.equal(url.pathname, route);
      assert.equal(getArticleReturn(url.searchParams.get("next")), encodeURI(path));
    }
  }
  for (const path of [
    null, "https://evil.test/blog/x#comments", "//evil.test/blog/x#comments", "/fa/blog/../x#comments",
    "/blog/%2e%2e#comments", "/blog/x%2Fy#comments", "/blog/x%5Cy#comments", "/blog/%FF#comments",
    "/blog/x?next=evil#comments", "/blog/%252F#comments", "/blog/x#other", "/dashboard", "/blog/x",
    "/blog/" + "a".repeat(181) + "#comments",
  ]) {
    assert.equal(getArticleReturn(path), null);
    assert.equal(articleAuthUrl("/login", path), "/login");
  }
});

test("discussion reads bypass caching and writes target the authenticated article", async () => {
  const requests = [];
  const api = loadSource("../src/lib/blog.ts", {
    require: (name) => {
      assert.equal(name, "@/lib/api");
      return { apiFetch: (path, options) => requests.push({ path, ...options }) };
    },
  });
  const slug = "مقاله";
  const root = `/api/v1/website/blog/${encodeURIComponent(slug)}`;
  const signal = new AbortController().signal;
  await api.readDiscussion(slug, 1, null, signal);
  await api.readDiscussion(slug, 2, "token", signal);
  await api.setArticleLike(slug, true, "token");
  await api.setArticleLike(slug, false, "token");
  await api.postComment(slug, "متن دیدگاه", "token", 12);
  await api.deleteComment(slug, "comment-id", "token");
  await api.postComment(slug, "متن پاسخ", "token", 12, "parent-id");
  assert.equal(requests[0].token, undefined);
  assert.equal(requests[0].cache, "no-store");
  assert.equal(requests[1].cache, "no-store");
  assert.equal(requests[1].signal, signal);
  assert.ok(requests.slice(1).every((request) => request.token === "token"));
  assert.deepEqual(requests.map(({ path, method }) => [method ?? "GET", path]), [
    ["GET", root + "/comments/?page=1"], ["GET", root + "/comments/?page=2"],
    ["PUT", root + "/like/"], ["DELETE", root + "/like/"],
    ["POST", root + "/comments/"], ["DELETE", root + "/comments/comment-id/"],
    ["POST", root + "/comments/"],
  ]);
  assert.deepEqual(JSON.parse(requests[4].body), { content: "متن دیدگاه", expected_author: 12 });
  assert.deepEqual(JSON.parse(requests[6].body), { content: "متن پاسخ", expected_author: 12, reply_to: "parent-id" });
});
