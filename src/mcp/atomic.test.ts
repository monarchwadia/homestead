import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { writeFileAtomic } from "./atomic.ts";

function dir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "homestead-atomic-"));
}

test("writes a file and its parent folders", () => {
  const home = dir();
  const file = path.join(home, "nested", "file.txt");
  writeFileAtomic(file, "hi");
  assert.equal(fs.readFileSync(file, "utf-8"), "hi");
});

test("replaces existing content", () => {
  const home = dir();
  const file = path.join(home, "file.txt");
  writeFileAtomic(file, "one");
  writeFileAtomic(file, "two");
  assert.equal(fs.readFileSync(file, "utf-8"), "two");
});

test("leaves no temporary file behind", () => {
  const home = dir();
  writeFileAtomic(path.join(home, "file.txt"), "hi");
  assert.deepEqual(fs.readdirSync(home), ["file.txt"]);
});
