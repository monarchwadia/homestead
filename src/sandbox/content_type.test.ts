import test from "node:test";
import assert from "node:assert/strict";
import { utf8ContentType } from "./content_type.ts";

test("html is served as utf-8", () => {
  assert.equal(utf8ContentType("/a/index.html", "text/html"), "text/html; charset=utf-8");
});

test("a file with no content type falls back to text/plain", () => {
  assert.equal(utf8ContentType("app.js", null), "text/plain; charset=utf-8");
});

test("an existing charset is replaced, not doubled", () => {
  assert.equal(utf8ContentType("a.css", "text/css; charset=iso-8859-1"), "text/css; charset=utf-8");
});

test("an image keeps no charset", () => {
  assert.equal(utf8ContentType("logo.png", "image/png"), null);
});

test("an unknown extension keeps no charset", () => {
  assert.equal(utf8ContentType("font.woff2", "font/woff2"), null);
});
