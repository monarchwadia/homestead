import test from "node:test";
import assert from "node:assert/strict";
import { actionRequiresConfirmation } from "./confirmation.ts";

test("a gated action requires confirmation", () => {
  const contract = { actions: { reset: { description: "Reset.", confirm: true } } };
  assert.equal(actionRequiresConfirmation(contract, "reset"), true);
});

test("an ungated action does not", () => {
  const contract = { actions: { count: { description: "Count." } } };
  assert.equal(actionRequiresConfirmation(contract, "count"), false);
});

test("an unknown action does not", () => {
  assert.equal(actionRequiresConfirmation({ actions: {} }, "nope"), false);
});

test("a missing contract does not", () => {
  assert.equal(actionRequiresConfirmation(null, "reset"), false);
});
