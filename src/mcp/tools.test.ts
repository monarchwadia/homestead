import { tempDir } from "../testing/temp.ts";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createTools } from "./tools.ts";

function fixture() {
  const root = tempDir("homestead-mcp-");
  const app = path.join(root, "garden-planner");
  const code = path.join(app, "app");
  fs.mkdirSync(code, { recursive: true });
  fs.writeFileSync(
    path.join(app, "manifest.json"),
    JSON.stringify({ id: "garden-planner", name: "Garden Planner", createdAt: "2026-01-01T00:00:00.000Z" })
  );
  fs.writeFileSync(
    path.join(code, "homestead.json"),
    JSON.stringify({ id: "garden-planner", name: "Garden Planner", actions: { hello: { description: "Say hello." } } })
  );
  fs.writeFileSync(path.join(code, "index.html"), "<h1>Hello</h1>\n<p>world</p>\n");
  return { root, app, code };
}

test("list_apps returns manifests sorted by name", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  const apps = tools.list_apps.call({}) as Array<{ name: string }>;
  assert.deepEqual(apps.map((a) => a.name), ["Garden Planner"]);
});

test("read_app_file returns contents and honors a line range", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  assert.match(tools.read_app_file.call({ app: "garden-planner", path: "index.html" }) as string, /Hello/);
  const range = tools.read_app_file.call({ app: "garden-planner", path: "index.html", offset: 2, limit: 1 }) as string;
  assert.equal(range.trim(), "<p>world</p>");
});

// d~start(+mcp_read_app_file_test, :mcp.read_app_file)
test("read_app_file returns an audio file as a binary resource with its uri", () => {
  const { root, code } = fixture();
  fs.writeFileSync(path.join(code, "clip.wav"), Buffer.from([0, 1, 2, 3]));
  const tools = createTools({ root });
  const result = tools.read_app_file.call({ app: "garden-planner", path: "clip.wav" }) as {
    mimeType: string;
    data: string;
    uri: string;
  };
  assert.equal(result.mimeType, "audio/wav");
  assert.equal(result.data, Buffer.from([0, 1, 2, 3]).toString("base64"));
  assert.equal(result.uri, "homestead://garden-planner/clip.wav");
});

test("read_app_file returns a video file as a binary resource", () => {
  const { root, code } = fixture();
  fs.writeFileSync(path.join(code, "take.mp4"), Buffer.from([9, 8, 7]));
  const tools = createTools({ root });
  const result = tools.read_app_file.call({ app: "garden-planner", path: "take.mp4" }) as { mimeType: string; uri: string };
  assert.equal(result.mimeType, "video/mp4");
  assert.match(result.uri, /\.mp4$/);
});

test("read_app_file still returns text for a text file", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  assert.equal(typeof tools.read_app_file.call({ app: "garden-planner", path: "index.html" }), "string");
});
// d~end(+mcp_read_app_file_test)

test("write_app_file creates parent folders", () => {
  const { root, code } = fixture();
  const tools = createTools({ root });
  tools.write_app_file.call({ app: "garden-planner", path: "assets/app.js", content: "console.log(1)" });
  assert.equal(fs.readFileSync(path.join(code, "assets/app.js"), "utf-8"), "console.log(1)");
});

test("edit_app_file replaces a unique span and rejects an ambiguous or absent one", () => {
  const { root, code } = fixture();
  const tools = createTools({ root });
  tools.edit_app_file.call({ app: "garden-planner", path: "index.html", old_text: "Hello", new_text: "Hi" });
  assert.match(fs.readFileSync(path.join(code, "index.html"), "utf-8"), /Hi/);
  assert.throws(() => tools.edit_app_file.call({ app: "garden-planner", path: "index.html", old_text: "<", new_text: "x" }));
  assert.throws(() => tools.edit_app_file.call({ app: "garden-planner", path: "index.html", old_text: "nope", new_text: "x" }));
});

test("search_app_files returns path and line for each match", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  const hits = tools.search_app_files.call({ app: "garden-planner", query: "world" }) as Array<{ path: string; line: number }>;
  assert.ok(hits.some((h) => h.path === "index.html" && h.line === 2));
});

test("list_app_files returns app-relative paths", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  const files = tools.list_app_files.call({ app: "garden-planner" }) as string[];
  assert.ok(files.includes("index.html"));
  assert.ok(files.includes("homestead.json"));
});

test("reload_app and screenshot_app delegate to the host", () => {
  const { root } = fixture();
  const calls: Array<[string, string]> = [];
  const tools = createTools({
    root,
    reloadApp: (id) => calls.push(["reload", id]),
    screenshotApp: () => ({ mimeType: "image/png", data: "AAA" }),
  });
  tools.reload_app.call({ app: "garden-planner" });
  assert.deepEqual(calls, [["reload", "garden-planner"]]);
  const shot = tools.screenshot_app.call({ app: "garden-planner" }) as { mimeType: string };
  assert.equal(shot.mimeType, "image/png");
});

test("app_invoke delegates to the host and returns its result", () => {
  const { root } = fixture();
  const calls: Array<[string, string, unknown]> = [];
  const tools = createTools({
    root,
    invokeApp: (app, action, input) => {
      calls.push([app, action, input]);
      return { ok: true };
    },
  });
  const result = tools.app_invoke.call({ app: "garden-planner", action: "hello", input: { name: "x" } });
  assert.deepEqual(calls, [["garden-planner", "hello", { name: "x" }]]);
  assert.deepEqual(result, { ok: true });
});

test("app_eval delegates to the host and requires an open app", () => {
  const { root } = fixture();
  const calls: Array<[string, string]> = [];
  const tools = createTools({
    root,
    isOpen: () => true,
    evalApp: (app, code) => {
      calls.push([app, code]);
      return { answer: 42 };
    },
  });
  const result = tools.app_eval.call({ app: "garden-planner", code: "1 + 1" });
  assert.deepEqual(calls, [["garden-planner", "1 + 1"]]);
  assert.deepEqual(result, { answer: 42 });
});

test("app_eval rejects a closed app", () => {
  const { root } = fixture();
  const tools = createTools({ root, isOpen: () => false, evalApp: () => 1 });
  assert.throws(() => tools.app_eval.call({ app: "garden-planner", code: "1" }), /[Oo]pen/);
});

test("app_eval reports a missing host", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  assert.throws(() => tools.app_eval.call({ app: "garden-planner", code: "1" }), /available/);
});

test("app_debug delegates to the host and requires an open app", () => {
  const { root } = fixture();
  const calls: Array<[string, number | undefined]> = [];
  const tools = createTools({
    root,
    isOpen: () => true,
    debugLog: (app, limit) => {
      calls.push([app, limit]);
      return [{ kind: "console", text: "hi" }];
    },
  });
  const result = tools.app_debug.call({ app: "garden-planner", limit: 5 });
  assert.deepEqual(calls, [["garden-planner", 5]]);
  assert.deepEqual(result, [{ kind: "console", text: "hi" }]);
});

test("app_debug rejects a closed app", () => {
  const { root } = fixture();
  const tools = createTools({ root, isOpen: () => false, debugLog: () => [] });
  assert.throws(() => tools.app_debug.call({ app: "garden-planner" }), /[Oo]pen/);
});

test("list_apps includes a resolved card", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  const apps = tools.list_apps.call({}) as Array<{ card: { title: string; emoji: string } }>;
  assert.equal(apps[0].card.title, "Garden Planner");
  assert.ok(apps[0].card.emoji);
});

test("list_apps reports the archived flag", () => {
  const { root, app } = fixture();
  const file = path.join(app, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(file, "utf-8"));
  manifest.archived = true;
  fs.writeFileSync(file, JSON.stringify(manifest));
  const tools = createTools({ root });
  const apps = tools.list_apps.call({}) as Array<{ archived: boolean }>;
  assert.equal(apps[0].archived, true);
});

test("archived defaults to false", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  const apps = tools.list_apps.call({}) as Array<{ archived: boolean }>;
  assert.equal(apps[0].archived, false);
});

test("set_app_card writes the card to the manifest", () => {
  const { root, app } = fixture();
  const tools = createTools({ root });
  const card = tools.set_app_card.call({ app: "garden-planner", emoji: "🌱", bgColor: "#112233" }) as {
    emoji: string;
    bgColor: string;
  };
  assert.equal(card.emoji, "🌱");
  assert.equal(card.bgColor, "#112233");
  const saved = JSON.parse(fs.readFileSync(path.join(app, "manifest.json"), "utf-8"));
  assert.equal(saved.card.emoji, "🌱");
});

test("set_app_card rejects a bad emoji and does not write", () => {
  const { root, app } = fixture();
  const tools = createTools({ root });
  assert.throws(() => tools.set_app_card.call({ app: "garden-planner", emoji: "x" }), /emoji/i);
  const saved = JSON.parse(fs.readFileSync(path.join(app, "manifest.json"), "utf-8"));
  assert.equal(saved.card, undefined);
});

test("app_read_state delegates to the host", () => {
  const { root } = fixture();
  const tools = createTools({ root, readState: (app, key) => ({ app, key }) });
  const value = tools.app_read_state.call({ app: "garden-planner", key: "count" });
  assert.deepEqual(value, { app: "garden-planner", key: "count" });
});

test("app_describe returns one app's homestead.json", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  const described = tools.app_describe.call({ app: "garden-planner" }) as { actions: Record<string, unknown> };
  assert.ok(described.actions.hello);
});

test("write_app_file refuses a closed app", () => {
  const { root } = fixture();
  const tools = createTools({ root, isOpen: () => false });
  assert.throws(() => tools.write_app_file.call({ app: "garden-planner", path: "x.txt", content: "hi" }), /open/i);
});

test("edit_app_file refuses a closed app", () => {
  const { root } = fixture();
  const tools = createTools({ root, isOpen: () => false });
  assert.throws(
    () => tools.edit_app_file.call({ app: "garden-planner", path: "index.html", old_text: "Hello", new_text: "Hi" }),
    /open/i
  );
});

test("app_describe includes the last reported error", () => {
  const { root } = fixture();
  const tools = createTools({ root, lastError: (app) => (app === "garden-planner" ? "boom" : undefined) });
  const described = tools.app_describe.call({ app: "garden-planner" }) as { lastError?: string };
  assert.equal(described.lastError, "boom");
});

test("the skill tool returns the agent guide", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  assert.match(tools.CALL_ME_FIRST_homestead_mcp_skill.call({}) as string, /agent guide/i);
});

test("homestead_docs returns screen documentation", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  assert.match(tools.homestead_docs.call({}) as string, /screen/i);
});

test("annotations mark reads read-only and writes destructive", () => {
  const { root } = fixture();
  const tools = createTools({ root });
  assert.equal(tools.read_app_file.annotations.readOnlyHint, true);
  assert.equal(tools.list_apps.annotations.readOnlyHint, true);
  assert.equal(tools.write_app_file.annotations.readOnlyHint, false);
  assert.equal(tools.write_app_file.annotations.destructiveHint, true);
});
