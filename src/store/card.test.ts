import test from "node:test";
import assert from "node:assert/strict";
import { defaultCard, isEmoji, isHexColor, normalizeCardPatch } from "./card.ts";

test("defaults a card from the app name", () => {
  const card = defaultCard("Garden Planner");
  assert.equal(card.title, "Garden Planner");
  assert.ok(isEmoji(card.emoji));
  assert.ok(isHexColor(card.bgColor));
});

test("accepts a single emoji", () => {
  assert.equal(isEmoji("🌱"), true);
  assert.equal(isEmoji("👍"), true);
});

test("rejects text, digits, punctuation, and multiple emoji", () => {
  for (const bad of ["a", "1", "!", "ab", "🌱🌱", "", " 🌱 "]) {
    assert.equal(isEmoji(bad), false, `should reject ${JSON.stringify(bad)}`);
  }
});

test("accepts hex colors only", () => {
  assert.equal(isHexColor("#161b22"), true);
  assert.equal(isHexColor("#fff"), true);
  assert.equal(isHexColor("161b22"), false);
  assert.equal(isHexColor("red"), false);
  assert.equal(isHexColor("#12"), false);
});

test("normalizes a valid patch", () => {
  const { card, error } = normalizeCardPatch({ title: "  Trader  ", emoji: "🚀", bgColor: "#112233" });
  assert.equal(error, undefined);
  assert.deepEqual(card, { title: "Trader", emoji: "🚀", bgColor: "#112233" });
});

test("rejects an invalid emoji and leaves it out", () => {
  const { card, error } = normalizeCardPatch({ emoji: "x" });
  assert.match(error ?? "", /emoji/i);
  assert.equal(card, undefined);
});

test("rejects an invalid color", () => {
  assert.match(normalizeCardPatch({ textColor: "blue" }).error ?? "", /color/i);
});

test("rejects an empty or over-long title", () => {
  assert.match(normalizeCardPatch({ title: "   " }).error ?? "", /title/i);
  assert.match(normalizeCardPatch({ title: "x".repeat(41) }).error ?? "", /title/i);
});
