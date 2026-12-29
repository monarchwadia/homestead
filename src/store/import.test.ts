import { tempDir } from "../testing/temp.ts";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { exportApp, importApp, packArchive, unpackArchive } from "./archive.ts";
import type { ArchiveEntry } from "./archive.ts";

function makeRoot(): string {
  return tempDir("homestead-import-");
}

function makeApp(root: string, id: string, name: string) {
  const base = path.join(root, id);
  fs.mkdirSync(path.join(base, "app", "assets"), { recursive: true });
  fs.mkdirSync(path.join(base, "data"), { recursive: true });
  fs.writeFileSync(path.join(base, "manifest.json"), JSON.stringify({ id, name }));
  fs.writeFileSync(path.join(base, "app", "homestead.json"), JSON.stringify({ id, actions: {} }));
  fs.writeFileSync(path.join(base, "app", "index.html"), "<h1>garden</h1>");
  fs.writeFileSync(path.join(base, "data", "state.json"), JSON.stringify({ count: 3 }));
  return exportApp(root, id);
}

const file = (p: string, text: string): ArchiveEntry => ({ path: p, type: "file", data: Buffer.from(text) });

test("import creates a brand-new app from an exported egg", () => {
  const source = makeRoot();
  const egg = makeApp(source, "garden-planner", "Garden Planner");

  const target = makeRoot();
  const record = importApp(target, egg);

  assert.equal(record.id, "garden-planner");
  assert.equal(record.name, "Garden Planner");
  assert.match(record.createdAt ?? "", /^\d{4}-\d{2}-\d{2}T/);

  const base = path.join(target, "garden-planner");
  assert.equal(fs.readFileSync(path.join(base, "app", "index.html"), "utf-8"), "<h1>garden</h1>");
  assert.equal(JSON.parse(fs.readFileSync(path.join(base, "data", "state.json"), "utf-8")).count, 3);
  assert.equal(fs.existsSync(path.join(base, "app", "assets")), true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(base, "manifest.json"), "utf-8")).id, "garden-planner");
});

test("import never overwrites an existing app", () => {
  const source = makeRoot();
  const egg = makeApp(source, "garden-planner", "Garden Planner");

  const target = makeRoot();
  const first = importApp(target, egg);
  const second = importApp(target, egg);

  assert.equal(first.id, "garden-planner");
  assert.equal(second.id, "garden-planner-2");
  assert.equal(fs.existsSync(path.join(target, "garden-planner-2")), true);
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(target, "garden-planner-2", "app", "homestead.json"), "utf-8")).id,
    "garden-planner-2"
  );
});

test("import remembers the egg manifest id as the published id and export keeps it", () => {
  const egg = packArchive([
    file("manifest.json", JSON.stringify({ id: "garden", name: "Garden Planner" })),
    file("app/homestead.json", JSON.stringify({ id: "garden" })),
    file("app/index.html", "<h1>garden</h1>"),
  ]);
  const target = makeRoot();
  const record = importApp(target, egg);
  assert.equal(record.id, "garden-planner");
  const local = JSON.parse(fs.readFileSync(path.join(target, record.id, "manifest.json"), "utf-8"));
  assert.equal(local.id, "garden-planner");
  assert.equal(local.publishedId, "garden");
  assert.equal(JSON.parse(fs.readFileSync(path.join(target, record.id, "app", "homestead.json"), "utf-8")).id, "garden-planner");
  const exported = unpackArchive(exportApp(target, record.id));
  const manifest = JSON.parse(exported.find((entry) => entry.path === "manifest.json")!.data.toString("utf-8"));
  assert.equal(manifest.id, "garden");
  assert.equal(manifest.publishedId, undefined);
});

test("import leaves an unreadable contract untouched", () => {
  const target = makeRoot();
  const egg = packArchive([
    file("manifest.json", JSON.stringify({ name: "X" })),
    file("app/homestead.json", "not json"),
  ]);
  const record = importApp(target, egg);
  assert.equal(fs.readFileSync(path.join(target, record.id, "app", "homestead.json"), "utf-8"), "not json");
});

test("import rejects an egg with no manifest.json and writes nothing", () => {
  const target = makeRoot();
  const egg = packArchive([file("app/index.html", "<h1>hi</h1>")]);
  assert.throws(() => importApp(target, egg), /manifest/i);
  assert.deepEqual(fs.readdirSync(target), []);
});

test("import rejects a manifest without a name and writes nothing", () => {
  const target = makeRoot();
  const egg = packArchive([file("manifest.json", "{}"), file("app/homestead.json", "{}")]);
  assert.throws(() => importApp(target, egg), /name/i);
  assert.deepEqual(fs.readdirSync(target), []);
});

test("import rejects a missing homestead.json and writes nothing", () => {
  const target = makeRoot();
  const egg = packArchive([file("manifest.json", JSON.stringify({ name: "X" }))]);
  assert.throws(() => importApp(target, egg), /homestead\.json/i);
  assert.deepEqual(fs.readdirSync(target), []);
});

test("import rejects an entry outside the app folder and writes nothing", () => {
  const target = makeRoot();
  const egg = packArchive([
    file("manifest.json", JSON.stringify({ name: "X" })),
    file("app/homestead.json", "{}"),
    file("secrets.txt", "nope"),
  ]);
  assert.throws(() => importApp(target, egg), /outside|escape/i);
  assert.deepEqual(fs.readdirSync(target), []);
});

test("import rejects an invalid card and writes nothing", () => {
  const target = makeRoot();
  const egg = packArchive([
    file("manifest.json", JSON.stringify({ name: "X", card: { emoji: "ab" } })),
    file("app/homestead.json", "{}"),
  ]);
  assert.throws(() => importApp(target, egg), /emoji/i);
  assert.deepEqual(fs.readdirSync(target), []);
});

test("import rejects bytes that are not an egg and writes nothing", () => {
  const target = makeRoot();
  assert.throws(() => importApp(target, Buffer.from("not an egg")), /egg|gzip/i);
  assert.deepEqual(fs.readdirSync(target), []);
});

test("an exported egg can be unpacked and re-packed without loss", () => {
  const source = makeRoot();
  const egg = makeApp(source, "garden-planner", "Garden Planner");
  const again = packArchive(unpackArchive(egg));
  assert.deepEqual(unpackArchive(again), unpackArchive(egg));
});
