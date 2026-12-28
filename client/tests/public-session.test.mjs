import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { loadSource } from "./load-source.mjs";

test("public visits use a non-secret hint and protected navigation always verifies the session", async () => {
  const dom = new JSDOM("<main></main>", { url: "https://teamboard.example/" });
  const { window } = dom;
  const { document } = window;
  globalThis.window = window;
  globalThis.document = document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.querySelector("main"));
  const locale = loadSource("../src/lib/locale.ts");
  let pathname = "/fa/blog";
  let calls = 0;
  let failure;
  let session;
  const api = {
    async refreshToken() {
      calls++;
      if (failure) throw failure;
      return { access: "verified" };
    },
    getCurrentUser: async () => ({ id: 1 }),
    logout: async () => {},
  };
  const modules = { react: React, "./locale": locale, "@/lib/api": api,
    "next/navigation": { usePathname: () => pathname } };
  const { AuthProvider, useAuth } = loadSource("../src/lib/auth.tsx", {
    React, window, document, Error, require: name => modules[name],
  });
  function Probe() {
    session = useAuth();
    return null;
  }
  const render = key => act(async () => root.render(React.createElement(AuthProvider, { key }, React.createElement(Probe))));
  try {
    await render("guest");
    assert.equal(calls, 0);
    assert.equal(session.isLoading, false);
    assert.equal(session.isAuthenticated, false);
    pathname = "/dashboard";
    await render("guest");
    assert.equal(calls, 1);
    assert.equal(session.isAuthenticated, true);
    await act(async () => session.logout());
    assert.equal(session.isAuthenticated, false);
    pathname = "/";
    document.cookie = "teamboard-session=1; Path=/";
    failure = Object.assign(new Error("Expired"), { name: "ApiError", status: 401 });
    await render("expired");
    assert.equal(calls, 2);
    assert.equal(session.isAuthenticated, false);
    assert.equal(document.cookie, "");
    await render("new-guest");
    assert.equal(calls, 2);
    document.cookie = "teamboard-session=1; Path=/";
    failure = new Error("Offline");
    await render("offline");
    assert.equal(session.sessionUnavailable, true);
    assert.equal(document.cookie, "teamboard-session=1");
    failure = null;
    await act(async () => session.retrySession());
    assert.equal(session.isAuthenticated, true);
    assert.equal(session.sessionUnavailable, false);
  } finally {
    await act(async () => root.unmount());
    window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
