import test from "node:test";
import assert from "node:assert/strict";
import { validateActionInput } from "./input.ts";

const contract = {
  actions: {
    add: {
      input: {
        type: "object",
        properties: { amount: { type: "number" } },
        required: ["amount"],
        additionalProperties: false,
      },
    },
    hello: { description: "No input." },
  },
};

test("accepts input that matches the schema", () => {
  assert.equal(validateActionInput(contract, "add", { amount: 2 }), null);
});

test("rejects a missing required property", () => {
  assert.match(validateActionInput(contract, "add", {}) ?? "", /amount/);
});

test("rejects a wrong type", () => {
  assert.match(validateActionInput(contract, "add", { amount: "two" }) ?? "", /number/);
});

test("rejects an extra property when additionalProperties is false", () => {
  assert.match(validateActionInput(contract, "add", { amount: 2, extra: 1 }) ?? "", /extra/);
});

test("accepts any input when the action declares none", () => {
  assert.equal(validateActionInput(contract, "hello", { anything: true }), null);
});

test("accepts any input for an unknown action", () => {
  assert.equal(validateActionInput(contract, "nope", 42), null);
});
