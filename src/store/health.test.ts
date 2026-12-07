import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { appHealth } from "./health.ts";

function appDir(contract: unknown, state?: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-health-"));
  fs.mkdirSync(path.join(dir, "app"), { recursive: true });
  fs.mkdirSync(path.join(dir, "data"), { recursive: true });
  if (contract !== undefined) fs.writeFileSync(path.join(dir, "app", "homestead.json"), JSON.stringify(contract));
  if (state !== undefined) fs.writeFileSync(path.join(dir, "data", "state.json"), JSON.stringify(state));
  return dir;
}

test("a readable app is not broken", () => {
  assert.deepEqual(appHealth(appDir({ id: "a", actions: {} })), { broken: false });
});

test("a missing homestead.json is broken", () => {
  const health = appHealth(appDir(undefined));
  assert.equal(health.broken, true);
  assert.match(health.reason ?? "", /homestead\.json/);
});

test("a dataSchema mismatch is broken", () => {
  const health = appHealth(appDir({ dataSchema: 2 }, { dataSchema: 1 }));
  assert.equal(health.broken, true);
  assert.match(health.reason ?? "", /dataSchema/);
});

test("matching dataSchemas are not broken", () => {
  assert.deepEqual(appHealth(appDir({ dataSchema: 1 }, { dataSchema: 1 })), { broken: false });
});
