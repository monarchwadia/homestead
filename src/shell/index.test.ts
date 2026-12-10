import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
// d~start(+capture_iframe_test, :sandbox.capture_iframe)


const html = fs.readFileSync(path.join(import.meta.dirname, "index.html"), "utf-8");

test("the app frame allows display capture and the microphone", () => {
  assert.match(html, /allow="[^"]*display-capture[^"]*"/);
  assert.match(html, /allow="[^"]*microphone[^"]*"/);
  assert.match(html, /sandbox="[^"]*allow-same-origin[^"]*"/);
});

test("the app frame cannot navigate the top window", () => {
  assert.doesNotMatch(html, /allow-top-navigation/);
});

test("the shell refuses to frame anything but app content", () => {
  assert.match(html, /frame-src app:/);
});

test("the app frame cannot download files directly", () => {
  assert.doesNotMatch(html, /allow-downloads/);
});
// d~end(+capture_iframe_test)
