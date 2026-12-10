import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CapabilityRegistry } from "./capability.ts";
import { readCapabilities, writeCapabilities } from "./capability_store.ts";

function tempFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-caps-"));
  return path.join(dir, "capabilities.json");
}

test("writes and reads grants", () => {
  const file = tempFile();
  writeCapabilities(file, { garden: ["capture.screen"] });
  assert.deepEqual(readCapabilities(file), { garden: ["capture.screen"] });
});

test("drops unknown capabilities, unsafe ids, non-arrays, and duplicates", () => {
  const file = tempFile();
  fs.writeFileSync(
    file,
    JSON.stringify({
      garden: ["capture.screen", "network", "capture.screen"],
      "Bad Id": ["capture.screen"],
      "../x": ["capture.screen"],
      trader: "capture.screen",
    }),
  );
  assert.deepEqual(readCapabilities(file), { garden: ["capture.screen"] });
});

test("a corrupt file reads as empty", () => {
  const file = tempFile();
  fs.writeFileSync(file, "{ not json");
  assert.deepEqual(readCapabilities(file), {});
});

test("a missing file reads as empty", () => {
  assert.deepEqual(readCapabilities(tempFile()), {});
});

test("a registry round-trips through the file", () => {
  const file = tempFile();
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  writeCapabilities(file, registry.snapshot());

  const restored = new CapabilityRegistry();
  restored.restore(readCapabilities(file));
  assert.equal(restored.isGranted("garden", "capture.screen"), true);
});
