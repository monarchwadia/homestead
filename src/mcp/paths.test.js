const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { resolveAppPath, isSafeAppId } = require("./paths");

test("accepts a path inside the app folder", () => {
  const root = "/apps";
  assert.equal(
    resolveAppPath(root, "garden-planner", "index.html"),
    path.join(root, "garden-planner", "index.html")
  );
});

test("accepts an empty path as the app folder itself", () => {
  assert.equal(resolveAppPath("/apps", "garden-planner", ""), path.join("/apps", "garden-planner"));
});

test("isSafeAppId rejects traversal and separators", () => {
  assert.equal(isSafeAppId("garden-planner"), true);
  assert.equal(isSafeAppId(".."), false);
  assert.equal(isSafeAppId("a/b"), false);
  assert.equal(isSafeAppId(""), false);
  assert.equal(isSafeAppId("..%2f"), false);
});

test("rejects an unsafe app id", () => {
  assert.throws(() => resolveAppPath("/apps", "..", "x"), /application/i);
  assert.throws(() => resolveAppPath("/apps", "Bad/Id", "x"), /application/i);
});

test("rejects an absolute path", () => {
  assert.throws(() => resolveAppPath("/apps", "a", "/etc/passwd"), /relative/i);
});

test("rejects a path that escapes the app folder", () => {
  assert.throws(() => resolveAppPath("/apps", "a", "../b/index.html"));
  assert.throws(() => resolveAppPath("/apps", "a", "../../etc/passwd"));
});

test("rejects a symlink that escapes the app folder", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-paths-"));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-outside-"));
  fs.mkdirSync(path.join(root, "a"));
  fs.writeFileSync(path.join(outside, "secret.txt"), "x");
  fs.symlinkSync(outside, path.join(root, "a", "link"));
  assert.throws(() => resolveAppPath(root, "a", "link/secret.txt"));
});
