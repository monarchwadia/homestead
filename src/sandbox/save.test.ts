import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeFileName, toBytes } from "./save.ts";
// d~start(+write_file_test, :sandbox.write_file)


test("strips path separators and control characters", () => {
  assert.equal(sanitizeFileName("../evil.webm"), "evil.webm");
  assert.equal(sanitizeFileName("..\\evil.webm"), "evil.webm");
  assert.equal(sanitizeFileName("a/b/c.mp4"), "c.mp4");
  assert.equal(sanitizeFileName("bad\u0000name.webm"), "badname.webm");
});

test("defaults empty or dot names", () => {
  assert.equal(sanitizeFileName(""), "export");
  assert.equal(sanitizeFileName(".."), "export");
  assert.equal(sanitizeFileName("."), "export");
  assert.equal(sanitizeFileName(null), "export");
});

test("bounds the name", () => {
  assert.equal(sanitizeFileName("x".repeat(500)).length, 120);
});

test("reads bytes from a typed array or a buffer", () => {
  assert.deepEqual([...toBytes(new Uint8Array([1, 2]))], [1, 2]);
  assert.deepEqual([...toBytes(new Uint8Array([3, 4]).buffer)], [3, 4]);
  assert.throws(() => toBytes("nope"));
});
// d~end(+write_file_test)
