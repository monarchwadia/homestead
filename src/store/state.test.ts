import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readState, writeState } from "./state.ts";

function dir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "homestead-state-"));
}

test("reads an empty state when none is saved", () => {
  assert.deepEqual(readState(dir()), {});
});

test("writes a state and reads it back", () => {
  const home = dir();
  writeState(home, { count: 2 });
  assert.deepEqual(readState(home), { count: 2 });
});

test("keeps a backup of the previous state", () => {
  const home = dir();
  writeState(home, { count: 1 });
  writeState(home, { count: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, "state.json.bak"), "utf-8")), { count: 1 });
  assert.deepEqual(readState(home), { count: 2 });
});

test("last write wins", () => {
  const home = dir();
  writeState(home, { count: 1 });
  writeState(home, { count: 2 });
  writeState(home, { count: 3 });
  assert.deepEqual(readState(home), { count: 3 });
});
