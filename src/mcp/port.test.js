const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadPort, savePort, DEFAULT_PORT } = require("./port");

function dir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "homestead-port-"));
}

test("defaults to 4319 when nothing is saved", () => {
  delete process.env.HOMESTEAD_MCP_PORT;
  assert.equal(loadPort(dir()), DEFAULT_PORT);
  assert.equal(DEFAULT_PORT, 4319);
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
