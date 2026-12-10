import test from "node:test";
import assert from "node:assert/strict";
import { CapabilityRegistry, declaredCapabilities, isCapability, permissionRows } from "./capability.ts";

test("knows only the allowlisted capabilities", () => {
  assert.equal(isCapability("capture.screen"), true);
  for (const bad of ["network", "", "CAPTURE.SCREEN", 1, null, undefined]) {
    assert.equal(isCapability(bad), false);
  }
});

test("denies every capability by default", () => {
  const registry = new CapabilityRegistry();
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.deepEqual(registry.grantedFor("garden"), []);
});

test("a grant makes a capability available", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  assert.equal(registry.isGranted("garden", "capture.screen"), true);
  assert.deepEqual(registry.grantedFor("garden"), ["capture.screen"]);
});

test("a grant is idempotent", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.grant("garden", "capture.screen");
  assert.deepEqual(registry.grantedFor("garden"), ["capture.screen"]);
});

test("grants are scoped to one app", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  assert.equal(registry.isGranted("trader", "capture.screen"), false);
});

test("a revoke removes the grant", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.revoke("garden", "capture.screen");
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.deepEqual(registry.grantedFor("garden"), []);
});

test("revoking something not granted is a no-op", () => {
  const registry = new CapabilityRegistry();
  registry.revoke("garden", "capture.screen");
  assert.deepEqual(registry.grantedFor("garden"), []);
});

test("rejects an unknown capability and leaves the registry unchanged", () => {
  const registry = new CapabilityRegistry();
  assert.throws(() => registry.grant("garden", "network"));
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.deepEqual(registry.grantedFor("garden"), []);
  assert.throws(() => registry.revoke("garden", "network"));
});

test("rejects an unsafe app id and leaves the registry unchanged", () => {
  const registry = new CapabilityRegistry();
  for (const bad of ["", " ", "Garden", "a/b", "../x", "a b", "a".repeat(65), 1, null]) {
    assert.throws(() => registry.grant(bad, "capture.screen"), `should reject ${JSON.stringify(bad)}`);
    assert.equal(registry.isGranted(bad, "capture.screen"), false);
  }
  assert.deepEqual(registry.grantedFor("garden"), []);
});

test("revokeAll clears one app's grants and leaves the others", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.grant("trader", "capture.screen");
  registry.revokeAll("garden");
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.equal(registry.isGranted("trader", "capture.screen"), true);
});

test("grantedFor returns a copy", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  const list = registry.grantedFor("garden");
  list.length = 0;
  assert.deepEqual(registry.grantedFor("garden"), ["capture.screen"]);
});

test("reads declared capabilities and drops unknown names", () => {
  assert.deepEqual(declaredCapabilities({ capabilities: ["capture.screen", "network", "capture.screen"] }), [
    "capture.screen",
  ]);
  assert.deepEqual(declaredCapabilities({}), []);
  assert.deepEqual(declaredCapabilities(null), []);
  assert.deepEqual(declaredCapabilities({ capabilities: "capture.screen" }), []);
});

test("permission rows are the union of declared and granted", () => {
  const declaredOnly = permissionRows(["capture.screen"], []);
  assert.equal(declaredOnly.length, 1);
  assert.equal(declaredOnly[0].label, "Screen recording");
  assert.equal(declaredOnly[0].declared, true);
  assert.equal(declaredOnly[0].granted, false);

  const grantedOnly = permissionRows([], ["capture.screen"]);
  assert.equal(grantedOnly[0].declared, false);
  assert.equal(grantedOnly[0].granted, true);

  const both = permissionRows(["capture.screen"], ["capture.screen"]);
  assert.equal(both.length, 1);
  assert.equal(both[0].declared, true);
  assert.equal(both[0].granted, true);
});

test("clear removes every grant", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.clear();
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
});
