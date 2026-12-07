import test from "node:test";
import assert from "node:assert/strict";
import { DebugLog, consoleEntry, errorEntry, networkEntry } from "./debug.ts";

test("the log keeps the newest entries up to its bound", () => {
  const log = new DebugLog(3);
  for (let i = 1; i <= 5; i += 1) log.push({ at: i, kind: "console", text: String(i) });
  assert.deepEqual(log.list().map((e) => e.text), ["3", "4", "5"]);
});

test("list returns the last n entries", () => {
  const log = new DebugLog();
  for (let i = 1; i <= 5; i += 1) log.push({ at: i, kind: "console", text: String(i) });
  assert.deepEqual(log.list(2).map((e) => e.text), ["4", "5"]);
  assert.deepEqual(log.list(0), []);
});

test("a console message names its level", () => {
  const entry = consoleEntry("2", "something looks off");
  assert.equal(entry.kind, "console");
  assert.equal(entry.level, "warning");
  assert.equal(entry.text, "something looks off");
});

test("an error entry keeps the reason", () => {
  const entry = errorEntry("Failed to load: ERR_CONNECTION_REFUSED");
  assert.equal(entry.kind, "error");
  assert.match(entry.text, /ERR_CONNECTION_REFUSED/);
});

test("only failed or error network responses are kept", () => {
  assert.equal(networkEntry({ statusCode: 200, url: "https://x/ok", method: "GET" }), null);
  const entry = networkEntry({ statusCode: 404, url: "https://x/missing", method: "GET" });
  assert.equal(entry?.kind, "network");
  assert.equal(entry?.status, 404);
  assert.equal(entry?.url, "https://x/missing");
});

test("a completed request is not an error", () => {
  assert.equal(networkEntry({ error: "net::OK", statusCode: 200, url: "https://x/ok" }), null);
});

test("a failed request keeps its error and url", () => {
  const entry = networkEntry({ error: "net::ERR_BLOCKED_BY_CLIENT", url: "https://x/y.js" });
  assert.equal(entry?.kind, "network");
  assert.match(entry?.text ?? "", /ERR_BLOCKED/);
  assert.equal(entry?.url, "https://x/y.js");
});
