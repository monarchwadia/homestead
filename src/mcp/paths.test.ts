import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveAppPath, isSafeAppId } from "./paths.ts";

test("resolves a path inside the app's app folder", () => {
  const root = path.resolve("/apps");
  assert.equal(
    resolveAppPath(root, "garden-planner", "index.html"),
    path.join(root, "garden-planner", "app", "index.html")
  );
});

test("accepts an empty path as the app folder itself", () => {
  const root = path.resolve("/apps");
  assert.equal(resolveAppPath(root, "garden-planner", ""), path.join(root, "garden-planner", "app"));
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

test("rejects a path into the data folder", () => {
  assert.throws(() => resolveAppPath("/apps", "a", "../data/state.json"));
});

test("rejects a symlink that escapes the app folder", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-paths-"));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-outside-"));
  fs.mkdirSync(path.join(root, "a", "app"), { recursive: true });
  fs.writeFileSync(path.join(outside, "secret.txt"), "x");
  fs.symlinkSync(outside, path.join(root, "a", "app", "link"));
  assert.throws(() => resolveAppPath(root, "a", "link/secret.txt"));
});
