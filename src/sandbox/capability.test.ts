import test from "node:test";
import assert from "node:assert/strict";
import {
  CapabilityRegistry,
  capabilityStates,
  connectOrigins,
  declaredCapabilities,
  isCapability,
  permissionRows,
} from "./capability.ts";
// d~start(+capability_registry_test, :sandbox.capability_registry)


test("knows only the allowlisted capabilities", () => {
  assert.equal(isCapability("capture.screen"), true);
  assert.equal(isCapability("capture.mic"), true);
  assert.equal(isCapability("capture.audio.system"), true);
  assert.equal(isCapability("storage.persist"), true);
  assert.equal(isCapability("connect"), true);
  for (const bad of ["network", "", "CAPTURE.SCREEN", 1, null, undefined]) {
    assert.equal(isCapability(bad), false);
  }
});

test("denies every capability by default", () => {
  const registry = new CapabilityRegistry();
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.equal(registry.isDenied("garden", "capture.screen"), false);
  assert.deepEqual(registry.grantedFor("garden"), []);
  assert.deepEqual(registry.deniedFor("garden"), []);
});

test("a grant makes a capability available", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  assert.equal(registry.isGranted("garden", "capture.screen"), true);
  assert.equal(registry.isDenied("garden", "capture.screen"), false);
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

test("a revoke is a permanent denial", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.revoke("garden", "capture.screen");
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.equal(registry.isDenied("garden", "capture.screen"), true);
  assert.deepEqual(registry.grantedFor("garden"), []);
  assert.deepEqual(registry.deniedFor("garden"), ["capture.screen"]);
});

test("granting clears an earlier denial", () => {
  const registry = new CapabilityRegistry();
  registry.deny("garden", "capture.screen");
  registry.grant("garden", "capture.screen");
  assert.equal(registry.isDenied("garden", "capture.screen"), false);
  assert.equal(registry.isGranted("garden", "capture.screen"), true);
});

test("a clear removes both the grant and the denial", () => {
  const registry = new CapabilityRegistry();
  registry.deny("garden", "capture.screen");
  registry.clearOne("garden", "capture.screen");
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.equal(registry.isDenied("garden", "capture.screen"), false);
});

test("rejects an unknown capability and leaves the registry unchanged", () => {
  const registry = new CapabilityRegistry();
  assert.throws(() => registry.grant("garden", "network"));
  assert.throws(() => registry.deny("garden", "network"));
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.equal(registry.isDenied("garden", "capture.screen"), false);
});

test("rejects an unsafe app id and leaves the registry unchanged", () => {
  const registry = new CapabilityRegistry();
  for (const bad of ["", " ", "Garden", "a/b", "../x", "a b", "a".repeat(65), 1, null]) {
    assert.throws(() => registry.grant(bad, "capture.screen"), `should reject ${JSON.stringify(bad)}`);
    assert.throws(() => registry.deny(bad, "capture.screen"), `should reject ${JSON.stringify(bad)}`);
  }
  assert.deepEqual(registry.grantedFor("garden"), []);
});

test("revokeAll clears one app's grants and denials", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.deny("trader", "capture.screen");
  registry.revokeAll("garden");
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.equal(registry.isDenied("trader", "capture.screen"), true);
});

test("snapshot and restore keep grants and denials", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.deny("trader", "capture.screen");

  const restored = new CapabilityRegistry();
  restored.restore(registry.snapshot());
  assert.equal(restored.isGranted("garden", "capture.screen"), true);
  assert.equal(restored.isDenied("trader", "capture.screen"), true);
});

test("temporary grants allow use without being persisted", () => {
  const registry = new CapabilityRegistry();
  registry.grantOnce("garden", "connect");
  assert.equal(registry.isGranted("garden", "connect"), true);
  assert.equal(registry.isGrantedOnce("garden", "connect"), true);
  assert.deepEqual(registry.onceFor("garden"), ["connect"]);
  assert.deepEqual(registry.snapshot().granted["garden"], undefined);
  registry.clearOnce("garden");
  assert.equal(registry.isGranted("garden", "connect"), false);
});

test("grantedFor returns a copy", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  const list = registry.grantedFor("garden");
  list.length = 0;
  assert.deepEqual(registry.grantedFor("garden"), ["capture.screen"]);
});

test("capability states reflect the registry", () => {
  const registry = new CapabilityRegistry();
  assert.deepEqual(capabilityStates(registry, "garden"), {
    "capture.screen": "denied",
    "capture.mic": "denied",
    "capture.audio.system": "denied",
    "storage.persist": "denied",
    connect: "denied",
  });
  registry.grant("garden", "capture.screen");
  assert.deepEqual(capabilityStates(registry, "garden"), {
    "capture.screen": "approved",
    "capture.mic": "denied",
    "capture.audio.system": "denied",
    "storage.persist": "denied",
    connect: "denied",
  });
  registry.deny("garden", "capture.screen");
  assert.deepEqual(capabilityStates(registry, "garden"), {
    "capture.screen": "permanently-denied",
    "capture.mic": "denied",
    "capture.audio.system": "denied",
    "storage.persist": "denied",
    connect: "denied",
  });
});

// d~end(+capability_registry_test)

// d~start(+capability_catalog_test, :sandbox.capability_catalog)

test("permission rows are the union of declared, granted, and denied", () => {
  const declaredOnly = permissionRows(["capture.screen"], []);
  assert.equal(declaredOnly.length, 1);
  assert.equal(declaredOnly[0].label, "Screen recording");
  assert.equal(declaredOnly[0].declared, true);
  assert.equal(declaredOnly[0].granted, false);
  assert.equal(declaredOnly[0].denied, false);

  const deniedOnly = permissionRows([], [], ["capture.screen"]);
  assert.equal(deniedOnly[0].denied, true);
  assert.equal(deniedOnly[0].granted, false);

  const both = permissionRows(["capture.screen"], ["capture.screen"]);
  assert.equal(both.length, 1);
  assert.equal(both[0].granted, true);

  const mic = permissionRows(["capture.mic"], []);
  assert.equal(mic[0].label, "Microphone");
  assert.equal(mic[0].icon.length > 0, true);

  const system = permissionRows(["capture.audio.system"], []);
  assert.equal(system[0].label, "System audio");
  assert.equal(system[0].icon.length > 0, true);

  const persist = permissionRows(["storage.persist"], []);
  assert.equal(persist[0].label, "Keep saved files");
  assert.equal(persist[0].icon.length > 0, true);

  const connect = permissionRows(["connect"], []);
  assert.equal(connect[0].label, "Use other websites");
  assert.equal(connect[0].icon.length > 0, true);
});

// d~end(+capability_catalog_test)

// d~start(+capability_declaration_test, :sandbox.capability_declaration)

test("reads declared capabilities and drops unknown names", () => {
  assert.deepEqual(declaredCapabilities({ capabilities: ["capture.screen", "network", "capture.screen"] }), [
    "capture.screen",
  ]);
  assert.deepEqual(declaredCapabilities({}), []);
  assert.deepEqual(declaredCapabilities(null), []);
  assert.deepEqual(declaredCapabilities({ capabilities: "capture.screen" }), []);
});

// d~end(+capability_declaration_test)

// d~start(+capability_registry_test_clear, :sandbox.capability_registry)

test("clear removes every grant and denial", () => {
  const registry = new CapabilityRegistry();
  registry.grant("garden", "capture.screen");
  registry.deny("trader", "capture.screen");
  registry.clear();
  assert.equal(registry.isGranted("garden", "capture.screen"), false);
  assert.equal(registry.isDenied("trader", "capture.screen"), false);
});
// d~end(+capability_registry_test_clear)

// d~start(+connect_declaration_test, :sandbox.connect_declaration)

test("accepts only exact https origins and drops malformed entries", () => {
  assert.deepEqual(
    connectOrigins({
      connect: [
        "https://fonts.googleapis.com",
        "https://fonts.googleapis.com",
        "https://cdn.example.com:8443",
        "http://insecure.example.com",
        "https://*.example.com",
        "https://example.com/path",
        "https://example.com?q=1",
        "https://example.com#x",
        "https://user:pass@example.com",
        "javascript:alert(1)",
        42,
        null,
      ],
    }),
    ["https://fonts.googleapis.com", "https://cdn.example.com:8443"],
  );
  assert.deepEqual(connectOrigins({}), []);
  assert.deepEqual(connectOrigins(null), []);
  assert.deepEqual(connectOrigins({ connect: "https://fonts.googleapis.com" }), []);
});

// d~end(+connect_declaration_test)

// d~start(+connect_declaration_fuzz_test, :sandbox.connect_declaration)

test("fuzz: malformed origins never become allowed connect entries", () => {
  let seed = 0x12345678;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed;
  };
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789:/?#@*.%\n;'\" \\";
  for (let i = 0; i < 200; i += 1) {
    let candidate = "";
    const length = 1 + (next() % 40);
    for (let j = 0; j < length; j += 1) candidate += alphabet[next() % alphabet.length];
    const origins = connectOrigins({ connect: [candidate] });
    if (origins.length > 0) {
      assert.match(candidate, /^https:\/\/[^/*?#@\s]+$/);
      assert.equal(origins[0], candidate);
      assert.equal(new URL(candidate).protocol, "https:");
    }
  }
  const mixed = connectOrigins({
    connect: ["https://ok.example", "https://ok.example/path", ";script-src *", "https://ok.example"],
  });
  assert.deepEqual(mixed, ["https://ok.example"]);
});

// d~end(+connect_declaration_fuzz_test)
