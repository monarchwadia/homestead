import { tempDir } from "../testing/temp.ts";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { exportApp, unpackArchive } from "./archive.ts";

function makeRoot(): string {
  return tempDir("homestead-export-");
}

function makeApp(root: string, id: string) {
  const base = path.join(root, id);
  fs.mkdirSync(path.join(base, "app", "assets"), { recursive: true });
  fs.mkdirSync(path.join(base, "data"), { recursive: true });
  fs.writeFileSync(
    path.join(base, "manifest.json"),
    JSON.stringify({ id, name: "Garden Planner", createdAt: "2026-01-01T00:00:00.000Z" })
  );
  fs.writeFileSync(path.join(base, "app", "homestead.json"), JSON.stringify({ id, actions: {} }));
  fs.writeFileSync(path.join(base, "app", "index.html"), "<h1>garden</h1>");
  fs.writeFileSync(path.join(base, "data", "state.json"), JSON.stringify({ count: 3 }));
}

test("export packs the manifest, the app, and the data", () => {
  const root = makeRoot();
  makeApp(root, "garden-planner");

  const paths = unpackArchive(exportApp(root, "garden-planner")).map((entry) => entry.path);
  assert.deepEqual(paths, [
    "app/",
    "app/assets/",
    "app/homestead.json",
    "app/index.html",
    "data/",
    "data/state.json",
    "manifest.json",
  ]);
});

// d~start(+capability_registry_export_test, :sandbox.capability_registry)
test("export never includes the machine-local grant store", () => {
  const root = makeRoot();
  makeApp(root, "garden-planner");
  fs.writeFileSync(path.join(root, "capabilities.json"), JSON.stringify({ "garden-planner": ["capture.screen"] }));

  const paths = unpackArchive(exportApp(root, "garden-planner")).map((entry) => entry.path);
  assert.equal(paths.includes("capabilities.json"), false);
  assert.equal(paths.some((entry) => entry.includes("capture")), false);
});

// d~end(+capability_registry_export_test)

test("export writes the remembered published id as the egg manifest id", () => {
  const root = makeRoot();
  makeApp(root, "garden-planner");
  const manifestFile = path.join(root, "garden-planner", "manifest.json");
  fs.writeFileSync(manifestFile, JSON.stringify({ id: "garden-planner", name: "Garden Planner", publishedId: "garden" }));
  const exported = unpackArchive(exportApp(root, "garden-planner"));
  const manifest = JSON.parse(exported.find((entry) => entry.path === "manifest.json")!.data.toString("utf-8"));
  assert.equal(manifest.id, "garden");
  assert.equal(manifest.publishedId, undefined);
  assert.equal(JSON.parse(fs.readFileSync(manifestFile, "utf-8")).id, "garden-planner");
});

test("export rejects an unknown application", () => {
  assert.throws(() => exportApp(makeRoot(), "nope"), /unknown|not found/i);
});

test("export rejects an unsafe id", () => {
  assert.throws(() => exportApp(makeRoot(), "../escape"), /unknown|safe/i);
});
