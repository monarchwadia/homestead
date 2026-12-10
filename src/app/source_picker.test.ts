import test from "node:test";
import assert from "node:assert/strict";
import { SourcePicker } from "./source_picker.ts";

const sources = [
  { id: "screen:1", name: "Screen 1", kind: "screen" as const, thumbnail: "data:image/png;base64,AAAA" },
];

function setup() {
  const launcher = {};
  const asked: Array<{ id: string; sources: unknown[] }> = [];
  const picker = new SourcePicker({
    isTrusted: (sender) => sender === launcher,
    ask: (request) => asked.push(request),
    makeId: () => `id-${asked.length + 1}`,
  });
  return { picker, launcher, asked };
}

test("asks the launcher and resolves the chosen source", async () => {
  const { picker, launcher, asked } = setup();
  const pending = picker.pick(sources);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].id, "id-1");
  assert.equal(picker.resolve(launcher, { id: "id-1", sourceId: "screen:1" }), true);
  assert.equal(await pending, "screen:1");
});

test("a forged sender cannot choose the source", async () => {
  const { picker, launcher } = setup();
  const forged = {};
  const pending = picker.pick(sources);

  assert.equal(picker.resolve(forged, { id: "id-1", sourceId: "screen:1" }), false);

  assert.equal(picker.resolve(launcher, { id: "id-1", sourceId: null }), true);
  assert.equal(await pending, null);
});

test("cancel resolves null", async () => {
  const { picker, launcher } = setup();
  const pending = picker.pick(sources);
  assert.equal(picker.resolve(launcher, { id: "id-1", sourceId: null }), true);
  assert.equal(await pending, null);
});

test("ignores an unknown id", () => {
  const { picker, launcher } = setup();
  assert.equal(picker.resolve(launcher, { id: "missing", sourceId: "screen:1" }), false);
});

test("cancelAll resolves every pending pick null", async () => {
  const { picker } = setup();
  const first = picker.pick(sources);
  const second = picker.pick(sources);
  picker.cancelAll();
  assert.equal(await first, null);
  assert.equal(await second, null);
});
