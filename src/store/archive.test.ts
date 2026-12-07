import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { packArchive, unpackArchive } from "./archive.ts";
import type { ArchiveEntry } from "./archive.ts";

const file = (path: string, text: string): ArchiveEntry => ({ path, type: "file", data: Buffer.from(text) });
const dir = (path: string): ArchiveEntry => ({ path, type: "dir", data: Buffer.alloc(0) });

test("an egg round-trips every entry", () => {
  const entries = [dir("app/"), file("manifest.json", "{}"), file("app/index.html", "<h1>hi</h1>")];
  const unpacked = unpackArchive(packArchive(entries));
  assert.deepEqual(
    unpacked.map((entry) => [entry.path, entry.type, entry.data.toString()]),
    [
      ["app/", "dir", ""],
      ["app/index.html", "file", "<h1>hi</h1>"],
      ["manifest.json", "file", "{}"],
    ]
  );
});

test("the same entries make the same bytes, in sorted order", () => {
  const a = packArchive([file("b.txt", "b"), file("a.txt", "a")]);
  const b = packArchive([file("a.txt", "a"), file("b.txt", "b")]);
  assert.deepEqual(a, b);
  assert.deepEqual(
    unpackArchive(a).map((entry) => entry.path),
    ["a.txt", "b.txt"]
  );
});

test("an empty folder survives the round trip", () => {
  const unpacked = unpackArchive(packArchive([dir("app/assets/")]));
  assert.deepEqual(unpacked, [{ path: "app/assets/", type: "dir", data: Buffer.alloc(0) }]);
});

test("packing refuses a path that escapes the root", () => {
  assert.throws(() => packArchive([file("../secret", "x")]), /escape|relative|\.\./i);
  assert.throws(() => packArchive([file("/etc/passwd", "x")]), /absolute|relative/i);
});

test("unpacking refuses bytes that are not an egg", () => {
  assert.throws(() => unpackArchive(Buffer.from("not an egg")), /gzip|egg|archive/i);
});

test("unpacking refuses a tar header with a bad checksum", () => {
  const tar = zlib.gunzipSync(packArchive([file("a.txt", "hello")]));
  tar[148] = "9".charCodeAt(0); // corrupt the checksum field
  const corrupt = zlib.gzipSync(tar);
  assert.throws(() => unpackArchive(corrupt), /checksum/i);
});

test("unpacking refuses a truncated entry", () => {
  const tar = zlib.gunzipSync(packArchive([file("a.txt", "hello")]));
  const corrupt = zlib.gzipSync(tar.subarray(0, 512 + 3));
  assert.throws(() => unpackArchive(corrupt), /truncated|archive/i);
});
