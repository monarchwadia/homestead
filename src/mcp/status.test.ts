import test from "node:test";
import assert from "node:assert/strict";
import { deriveAgentState } from "./status.ts";

test("while a bind is in flight the state is attaching", () => {
  assert.equal(deriveAgentState({ attaching: true, attached: false, errored: false }), "attaching");
  assert.equal(deriveAgentState({ attaching: true, attached: false, errored: true }), "attaching");
});

test("a bound server is attached", () => {
  assert.equal(deriveAgentState({ attaching: false, attached: true, errored: false }), "attached");
});

test("a failed bind is errored", () => {
  assert.equal(deriveAgentState({ attaching: false, attached: false, errored: true }), "errored");
});

test("no bind and no error is unattached", () => {
  assert.equal(deriveAgentState({ attaching: false, attached: false, errored: false }), "unattached");
});
