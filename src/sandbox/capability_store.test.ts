import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CapabilityRegistry } from "./capability.ts";
import { readCapabilities, writeCapabilities } from "./capability_store.ts";
// d~start(+capability_store_test, :sandbox.capability_registry)


function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-caps-"));
  return path.join(dir, "capabilities.json");
}

test("writes and reads grants and denials", () => {
  const file = tempFile();
  writeCapabilities(file, {
    granted: { garden: ["capture.screen"] },
    denied: { trader: ["capture.screen"] },
  });
  assert.deepEqual(readCapabilities(file), {
    granted: { garden: ["capture.screen"] },
    denied: { trader: ["capture.screen"] },
  });
});

test("migrates the old grant-only format", () => {
  const file = tempFile();
  fs.writeFileSync(file, JSON.stringify({ garden: ["capture.screen"] }));
  assert.deepEqual(readCapabilities(file), {
    granted: { garden: ["capture.screen"] },
    denied: {},
  });
});

test("drops unknown and unsafe entries in both maps", () => {
  const file = tempFile();
  fs.writeFileSync(
    file,
    JSON.stringify({
      version: 2,
      granted: { garden: ["capture.screen", "network"], "Bad Id": ["capture.screen"] },
      denied: { trader: ["capture.screen", "capture.screen"], "../x": ["capture.screen"] },
    }),
  );
  assert.deepEqual(readCapabilities(file), {
    granted: { garden: ["capture.screen"] },
    denied: { trader: ["capture.screen"] },
  });
});

test("a corrupt file reads as empty", () => {
  const file = tempFile();
  fs.writeFileSync(file, "{ not json");
  assert.deepEqual(readCapabilities(file), { granted: {}, denied: {} });
});

test("a missing file reads as empty", () => {
  assert.deepEqual(readCapabilities(tempFile()), { granted: {}, denied: {} });
});

test("a registry round-trips through the file", () => {
  const file = tempFile();
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.deny("trader", "capture.screen");
  writeCapabilities(file, registry.snapshot());

  const restored = new CapabilityRegistry();
  restored.restore(readCapabilities(file));
  assert.equal(restored.isGranted("garden", "capture.screen"), true);
  assert.equal(restored.isDenied("trader", "capture.screen"), true);
});
// d~end(+capability_store_test)
