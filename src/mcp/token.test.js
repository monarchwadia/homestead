const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadOrCreateToken } = require("./token");

test("creates a token on first use and reuses it afterwards", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-token-"));

  const first = loadOrCreateToken(dir);
  const second = loadOrCreateToken(dir);

  assert.equal(first, second);
  assert.match(first, /^[0-9a-f]{48}$/);
});

test("two separate folders get two separate tokens", () => {
  const a = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-token-a-"));
  const b = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-token-b-"));
  assert.notEqual(loadOrCreateToken(a), loadOrCreateToken(b));
});
