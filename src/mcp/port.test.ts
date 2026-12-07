import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadPort, savePort, DEFAULT_PORT } from "./port.ts";

function dir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "homestead-port-"));
}

test("defaults to 4323 when nothing is saved", () => {
  delete process.env.HOMESTEAD_MCP_PORT;
  assert.equal(loadPort(dir()), DEFAULT_PORT);
  assert.equal(DEFAULT_PORT, 4323);
});

test("saves and reloads a chosen port", () => {
  delete process.env.HOMESTEAD_MCP_PORT;
  const home = dir();
  savePort(home, 9000);
  assert.equal(loadPort(home), 9000);
});

test("a saved port wins over the environment default", () => {
  const home = dir();
  savePort(home, 9001);
  process.env.HOMESTEAD_MCP_PORT = "9002";
  try {
    assert.equal(loadPort(home), 9001);
  } finally {
    delete process.env.HOMESTEAD_MCP_PORT;
  }
});

test("rejects an out-of-range or non-integer port", () => {
  const home = dir();
  assert.throws(() => savePort(home, 70000));
  assert.throws(() => savePort(home, -1));
  assert.throws(() => savePort(home, 12.5));
  assert.throws(() => savePort(home, "abc"));
});
