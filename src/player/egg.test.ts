import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { packArchive } from "../store/archive.ts";
import { unpackEgg } from "./egg.js";
// d~start(+web_egg_decode_test, :web.egg_decode)

function octal(buf: Buffer, offset: number, length: number, value: number) {
  buf.write(value.toString(8).padStart(length - 1, "0").slice(-(length - 1)), offset, length - 1, "ascii");
  buf[offset + length - 1] = 0;
}

function tarEntry(
  name: string,
  data: Buffer,
  options: { dir?: boolean; size?: number; prefix?: string; corruptChecksum?: boolean } = {},
): Buffer {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100, "utf8");
  octal(block, 100, 8, options.dir ? 0o755 : 0o644);
  octal(block, 124, 12, options.size ?? data.length);
  block.fill(0x20, 148, 156);
  block[156] = options.dir ? 0x35 : 0x30;
  block.write("ustar", 257, "ascii");
  if (options.prefix) block.write(options.prefix, 345, "utf8");
  let sum = 0;
  for (const byte of block) sum += byte;
  if (options.corruptChecksum) sum += 1;
  block.write(`${sum.toString(8).padStart(6, "0")}`, 148, "ascii");
  block[154] = 0;
  block[155] = 0x20;
  const pad = (512 - (data.length % 512)) % 512;
  return Buffer.concat([block, data, Buffer.alloc(pad)]);
}

function rawEgg(entries: Buffer[]): Buffer {
  return zlib.gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));
}

test("decodes a packed egg into its files and folders", async () => {
  const egg = packArchive([
    { path: "app/index.html", type: "file", data: Buffer.from("<h1>hi</h1>") },
    { path: "app/assets/", type: "dir", data: Buffer.alloc(0) },
    { path: "app/data.bin", type: "file", data: Buffer.from([0, 1, 2, 3]) },
  ]);
  const entries = await unpackEgg(egg);
  assert.deepEqual(
    entries.map((entry: any) => entry.path),
    ["app/assets/", "app/data.bin", "app/index.html"],
  );
  const index = entries.find((entry: any) => entry.path === "app/index.html");
  assert.ok(index);
  assert.equal(index.type, "file");
  assert.equal(Buffer.from(index.data).toString("utf-8"), "<h1>hi</h1>");
  const dir = entries.find((entry: any) => entry.path === "app/assets/");
  assert.ok(dir);
  assert.equal(dir.type, "dir");
  assert.equal(dir.data.length, 0);
  const bin = entries.find((entry: any) => entry.path === "app/data.bin");
  assert.ok(bin);
  assert.deepEqual([...bin.data], [0, 1, 2, 3]);
});

test("accepts an ArrayBuffer as well as a Uint8Array", async () => {
  const egg = packArchive([{ path: "app/index.html", type: "file", data: Buffer.from("hi") }]);
  const buffer = egg.buffer.slice(egg.byteOffset, egg.byteOffset + egg.byteLength);
  const entries = await unpackEgg(buffer);
  assert.equal(entries.length, 1);
});

test("rejects bytes that are not gzip", async () => {
  await assert.rejects(() => unpackEgg(new Uint8Array([1, 2, 3, 4])), /not a valid egg/i);
});

test("rejects a tar header with a bad checksum", async () => {
  const egg = rawEgg([tarEntry("app/index.html", Buffer.from("hi"), { corruptChecksum: true })]);
  await assert.rejects(() => unpackEgg(egg), /bad checksum/i);
});

test("rejects an entry whose data is truncated", async () => {
  const egg = rawEgg([tarEntry("app/index.html", Buffer.from("short"), { size: 4096 })]);
  await assert.rejects(() => unpackEgg(egg), /truncated/i);
});

test("rejects a path that escapes with ..", async () => {
  const egg = rawEgg([tarEntry("../evil.txt", Buffer.from("x"))]);
  await assert.rejects(() => unpackEgg(egg), /escapes/i);
});

test("rejects an absolute path", async () => {
  const egg = rawEgg([tarEntry("/evil.txt", Buffer.from("x"))]);
  await assert.rejects(() => unpackEgg(egg), /absolute/i);
});

test("rejects an entry with no name", async () => {
  const egg = rawEgg([tarEntry("", Buffer.from("x"))]);
  await assert.rejects(() => unpackEgg(egg), /needs a name/i);
});

test("rejects an empty tar", async () => {
  await assert.rejects(() => unpackEgg(zlib.gzipSync(Buffer.alloc(1024))), /not a valid egg/i);
});

test("joins a ustar prefix to the name", async () => {
  const egg = rawEgg([
    tarEntry("index.html", Buffer.from("hi"), { prefix: "app/some/very/long/folder/that/needs/a/prefix/to/fit/the/tar/header/limit" }),
  ]);
  const entries = await unpackEgg(egg);
  assert.equal(
    entries[0].path,
    "app/some/very/long/folder/that/needs/a/prefix/to/fit/the/tar/header/limit/index.html",
  );
});
// d~end(+web_egg_decode_test)
