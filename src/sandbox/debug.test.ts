import test from "node:test";
import assert from "node:assert/strict";
import { DebugLog, normalizeDebugEvent } from "./debug.ts";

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

test("a console call becomes a console entry", () => {
  const entry = normalizeDebugEvent("Runtime.consoleAPICalled", {
    type: "error",
    args: [{ value: "boom" }, { value: 42 }, { description: "Error: nope" }],
  });
  assert.equal(entry?.kind, "console");
  assert.equal(entry?.level, "error");
  assert.equal(entry?.text, "boom 42 Error: nope");
});

test("an uncaught error becomes an error entry", () => {
  const entry = normalizeDebugEvent("Runtime.exceptionThrown", {
    exceptionDetails: { exception: { description: "TypeError: x is not a function" } },
  });
  assert.equal(entry?.kind, "error");
  assert.match(entry?.text ?? "", /TypeError/);
});

test("a log entry keeps its url", () => {
  const entry = normalizeDebugEvent("Log.entryAdded", {
    entry: { level: "warning", text: "Refused to load the script", url: "https://x/y.js" },
  });
  assert.equal(entry?.kind, "log");
  assert.equal(entry?.url, "https://x/y.js");
});

test("only failed or error network responses are kept", () => {
  assert.equal(
    normalizeDebugEvent("Network.responseReceived", { response: { status: 200, url: "https://x/ok" } }),
    null
  );
  const entry = normalizeDebugEvent("Network.responseReceived", {
    response: { status: 404, statusText: "Not Found", url: "https://x/missing" },
  });
  assert.equal(entry?.kind, "network");
  assert.equal(entry?.status, 404);
  assert.equal(entry?.url, "https://x/missing");
});

test("a failed request becomes a network entry", () => {
  const entry = normalizeDebugEvent("Network.loadingFailed", { errorText: "net::ERR_BLOCKED_BY_CLIENT" });
  assert.equal(entry?.kind, "network");
  assert.match(entry?.text ?? "", /ERR_BLOCKED/);
});

test("unknown events are ignored", () => {
  assert.equal(normalizeDebugEvent("Runtime.executionContextCreated", {}), null);
});
