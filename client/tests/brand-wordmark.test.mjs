import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { loadSource } from "./load-source.mjs";

const mark = loadSource("../src/components/ui/BrandMark.tsx", { React });
const Wordmark = loadSource("../src/components/ui/BrandWordmark.tsx", {
  React,
  require: (path) => path.endsWith(".css") ? { wordmark: "wordmark", mark: "mark" } : mark.default,
}).default;

test("the inline brand has one accessible name and its locale's direction", () => {
  const english = renderToStaticMarkup(React.createElement(Wordmark, { locale: "en" }));
  assert.match(english, /dir="ltr" role="img" aria-label="TeamBoard"/);
  assert.match(english, />teamb<.*<svg.*>ard</);
  const persian = renderToStaticMarkup(React.createElement(Wordmark, { locale: "fa" }));
  assert.match(persian, /dir="rtl" role="img" aria-label="تیم بورد"/);
  assert.match(persian, />تیم<.*<svg.*>بورد</);
});
