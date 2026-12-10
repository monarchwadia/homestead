import test from "node:test";
import assert from "node:assert/strict";
import { ConsentBroker } from "./consent.ts";
// d~start(+capability_consent_test, :sandbox.capability_consent)


function setup() {
  const launcher = {};
  const asked: Array<{ id: string; appId: string; appName: string; capability: string }> = [];
  const broker = new ConsentBroker({
    isTrusted: (sender) => sender === launcher,
    ask: (request) => asked.push(request),
    makeId: () => `id-${asked.length + 1}`,
  });
  return { broker, launcher, asked };
}

test("asks the launcher and resolves allow", async () => {
  const { broker, launcher, asked } = setup();
  const pending = broker.request("garden", "Garden", "capture.screen");
  assert.equal(asked.length, 1);
  assert.deepEqual(asked[0], {
    id: "id-1",
    appId: "garden",
    appName: "Garden",
    capability: "capture.screen",
  });
  assert.equal(broker.resolve(launcher, { id: "id-1", decision: "allow" }), true);
  assert.equal(await pending, "allow");
});

test("resolves deny", async () => {
  const { broker, launcher } = setup();
  const pending = broker.request("garden", "Garden", "capture.screen");
  assert.equal(broker.resolve(launcher, { id: "id-1", decision: "deny" }), true);
  assert.equal(await pending, "deny");
});

test("a forged sender cannot resolve the request", async () => {
  const { broker, launcher } = setup();
  const forged = {};
  const pending = broker.request("garden", "Garden", "capture.screen");

  assert.equal(broker.resolve(forged, { id: "id-1", decision: "allow" }), false);

  // The real launcher still decides, so the forged grant did not take.
  assert.equal(broker.resolve(launcher, { id: "id-1", decision: "deny" }), true);
  assert.equal(await pending, "deny");
});

test("rejects an unknown decision and leaves the request pending", async () => {
  const { broker, launcher } = setup();
  const pending = broker.request("garden", "Garden", "capture.screen");
  assert.equal(broker.resolve(launcher, { id: "id-1", decision: "maybe" }), false);
  assert.equal(broker.resolve(launcher, { id: "id-1", decision: "allow" }), true);
  assert.equal(await pending, "allow");
});

test("ignores an unknown request id", () => {
  const { broker, launcher } = setup();
  assert.equal(broker.resolve(launcher, { id: "missing", decision: "allow" }), false);
});

test("denyAll resolves every pending request as dismiss", async () => {
  const { broker } = setup();
  const first = broker.request("a", "A", "capture.screen");
  const second = broker.request("b", "B", "capture.screen");
  broker.denyAll();
  assert.equal(await first, "dismiss");
  assert.equal(await second, "dismiss");
});
// d~end(+capability_consent_test)
