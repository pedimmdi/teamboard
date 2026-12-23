import assert from "node:assert/strict";
import test from "node:test";
import { loadSource } from "./load-source.mjs";

const id = "550e8400-e29b-41d4-a716-446655440000";
const googleKey = "teamboard:google-ai-return";
const invitationKey = "teamboard:invitation-return";
const next = (path) => "?" + new URLSearchParams({ next: path });

function setup() {
  const entries = new Map();
  const sessionStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
  const globals = { URL, URLSearchParams, sessionStorage, window: { sessionStorage } };
  const api = loadSource("../src/lib/login-return.ts", {
    ...globals,
    require: (name) => loadSource(name.replace("@/", "../src/") + ".ts", globals),
  });
  return {
    entries, sessionStorage,
    resolve: (search = "", hash = "") => api.resolveLoginReturn({ search, hash }),
    save: (search = "", hash = "") => api.saveGoogleReturn({ search, hash }),
  };
}

test("Google returns are validated on both sides of storage and consumed once", () => {
  const { entries, resolve, save } = setup();
  for (const [search, hash, path] of [
    ["", "#ai=" + id, "/ai/authorize#interaction=" + id],
    [next("/blog/a#comments"), "#approve-task=" + id, "/ai/approve-task-deletion#approval=" + id],
    [next("/fa/blog/نوشته-یک#comments"), "", encodeURI("/fa/blog/نوشته-یک#comments")],
    [next("/blog/article_1#comments"), "", "/blog/article_1#comments"],
  ]) {
    save(search, hash);
    assert.equal(resolve("?google=error"), "/dashboard");
    assert.equal(resolve("?google=success"), path);
    assert.equal(entries.has(googleKey), false);
    assert.equal(resolve("?google=success"), "/dashboard");
  }
  save(next("/blog/a#comments"));
  save("");
  assert.equal(resolve("?google=success"), "/dashboard");
});

test("a live approval wins over a saved Google destination and ordinary next paths", () => {
  const { entries, resolve, save } = setup();
  save(next("/blog/post#comments"));
  assert.equal(resolve("?google=success&next=/accept-invitation", "#approve-task=" + id),
    "/ai/approve-task-deletion#approval=" + id);
  assert.equal(entries.has(googleKey), false);
  assert.equal(resolve(next("/blog/post#comments"), "#ai=" + id), "/ai/authorize#interaction=" + id);
});

test("untrusted return inputs cannot supply a scheme, host, path prefix or extra fragment", () => {
  const { entries, resolve, save } = setup();
  for (const value of [
    "javascript:void(0)", "data:text/plain,example", "//other.invalid", "https://other.invalid/blog/x#comments",
    "//teamboard.local/accept-invitation", "/other/../accept-invitation", "/\\other.invalid",
    "/blog/%2fother.invalid#comments", "/fa/blog/%5Ctest#comments", "/blog/%252f#comments",
    "/blog/x?next=/dashboard#comments", "/blog/%00#comments", "/blog/%ED%A0%80#comments",
    "#ai=" + id + "&next=/other", "#approve-task=" + id + "#extra", "/ai/authorize#interaction=" + id,
  ]) {
    save(next(value), value);
    assert.equal(entries.size, 0);
    entries.set(googleKey, value);
    entries.set(invitationKey, JSON.stringify({ path: value, expiresAt: Date.now() + 60_000 }));
    assert.equal(resolve("?google=success&" + next(value).slice(1), value), "/dashboard");
    assert.equal(entries.size, 0);
  }
});

test("invitations preserve only the encoded token and cannot override an article", () => {
  const { entries, resolve, save } = setup();
  const path = "/accept-invitation/?token=a%2Bb%26c";
  save(next(path + "&unused=1"));
  assert.equal(resolve("?google=success"), path);
  assert.equal(resolve(next("/blog/post#comments")), "/blog/post#comments");
  assert.equal(resolve(), path);
  assert.equal(resolve(next("/accept-invitation")), "/accept-invitation/");
  entries.set(invitationKey, JSON.stringify({ path, expiresAt: 0 }));
  assert.equal(resolve(), "/dashboard");
  entries.set(invitationKey, "{");
  assert.equal(resolve(), "/dashboard");
});

test("sign-in retains validated direct routes when browser storage is unavailable", () => {
  const { sessionStorage, resolve, save } = setup();
  sessionStorage.getItem = sessionStorage.setItem = sessionStorage.removeItem = () => { throw new Error("unavailable"); };
  save(next("/blog/post#comments"));
  assert.equal(resolve("?google=success"), "/dashboard");
  assert.equal(resolve(next("/accept-invitation?token=abc")), "/accept-invitation/?token=abc");
  assert.equal(resolve(next("/fa/blog/post#comments")), "/fa/blog/post#comments");
});
