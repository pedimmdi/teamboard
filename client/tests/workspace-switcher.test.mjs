import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import React, { act } from "react";
import { loadSource } from "./load-source.mjs";

const workspace = { id: 1, name: "Test workspace", slug: "demo" };
const response = (results) => ({ results, next: null });

async function openSwitcher(t, getWorkspaces) {
  const dom = new JSDOM("<main></main>");
  const { window } = dom;
  const { document, HTMLDialogElement } = window;
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function () { this.open = false; };
  }
  globalThis.window = window;
  globalThis.document = document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = await import("react-dom/client");
  const container = document.querySelector("main");
  const root = createRoot(container);
  t.after(async () => {
    try {
      await act(async () => root.unmount());
    } finally {
      window.close();
      delete globalThis.window;
      delete globalThis.document;
      delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    }
  });
  const translate = (english) => english;
  const Stub = () => null;
  const requests = [];
  class ApiError extends Error {}
  const modules = {
    react: React,
    "next/link": (props) => React.createElement("a", props),
    "next/navigation": { useRouter: () => ({}) },
    "@/lib/auth": { useAuth: () => ({ accessToken: "test-token" }) },
    "@/lib/preferences": { useLocale: () => ({ locale: "en", t: translate }) },
    "@/lib/account-message": { localizeAccountMessage: (_, error) => error },
    "@/lib/api": {
      ApiError,
      getWorkspaces: (...args) => {
        requests.push(args);
        return getWorkspaces();
      },
    },
    "@/components/ui/Avatar": Stub,
    "@/components/ui/DesignIcon": Stub,
    "./workspaces/create-workspace-modal": Stub,
    "./workspace-role": { workspaceRoleLabel: (role) => role },
    "./workspace-switcher.module.css": {},
  };
  const { default: WorkspaceSwitcher } = loadSource("../src/app/dashboard/workspace-switcher.tsx", {
    React, window, document, Error,
    require: (name) => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected import: ${name}`);
      return modules[name];
    },
  });
  await act(async () => root.render(React.createElement(WorkspaceSwitcher)));
  assert.deepEqual(requests, []);
  await act(async () => container.querySelector('button[aria-label="Switch workspace"]').click());
  const panel = container.querySelector('dialog[aria-label="Switch workspace"]');
  assert.ok(panel);
  assert.equal(panel.open, true);
  return { panel, requests };
}

test("an empty workspace list shows the navigation fallback without loading or error", async (t) => {
  const { panel, requests } = await openSwitcher(t, async () => response([]));
  assert.equal(panel.querySelector('[role="status"], [role="alert"]'), null);
  assert.ok([...panel.querySelectorAll("p")].some((paragraph) => paragraph.textContent === "You don’t have any workspaces yet."));
  assert.deepEqual([...panel.querySelectorAll("a")].map((link) => link.getAttribute("href")), ["/dashboard/workspaces"]);
  assert.deepEqual(requests, [["test-token", 1]]);
});

test("retrying a failed workspace list loads and displays the workspace", async (t) => {
  let failed = false;
  const { panel, requests } = await openSwitcher(t, async () => {
    if (!failed) {
      failed = true;
      throw new Error("Network unavailable");
    }
    return response([workspace]);
  });
  assert.equal(panel.querySelector('[role="alert"]').textContent, "Unable to load workspaces.");
  assert.deepEqual(requests, [["test-token", 1]]);
  const retry = [...panel.querySelectorAll("button")].find((button) => button.textContent === "Try again");
  assert.ok(retry);
  await act(async () => retry.click());
  assert.deepEqual(requests, [["test-token", 1], ["test-token", 1]]);
  assert.equal(panel.querySelector('[role="alert"], [role="status"]'), null);
  assert.match(panel.querySelector('a[href="/dashboard/workspaces/demo/dashboard"]').textContent, /Test workspace/);
});

test("a pending workspace list shows loading until its response arrives", async (t) => {
  const pending = Promise.withResolvers();
  const { panel, requests } = await openSwitcher(t, () => pending.promise);
  assert.equal(panel.querySelector('[role="status"]').textContent, "Loading workspaces…");
  assert.equal(panel.querySelector('a[href="/dashboard/workspaces/demo/dashboard"]'), null);
  assert.deepEqual(requests, [["test-token", 1]]);
  await act(async () => pending.resolve(response([workspace])));
  assert.equal(panel.querySelector('[role="status"], [role="alert"]'), null);
  assert.ok(panel.querySelector('a[href="/dashboard/workspaces/demo/dashboard"]'));
  assert.deepEqual(requests, [["test-token", 1]]);
});
