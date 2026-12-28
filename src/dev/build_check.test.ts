import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const SCRIPT = path.resolve("scripts/build-check.mjs");

function git(cwd: string, args: string[]): void {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
}

function check(cwd: string, target: string, base: string, head = "HEAD") {
  const result = spawnSync(process.execPath, [SCRIPT, target, base, head], { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const changed = /changed=(true|false)/.exec(result.stdout)?.[1] === "true";
  const hash = /hash=([a-f0-9]+)/.exec(result.stdout)?.[1];
  return { changed, hash };
}

// d~start(+main_release_builds_test, :main.release_builds)
test("build checksums skip unchanged targets and ignore the version bump", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-build-check-"));
  try {
    const write = (file: string, content: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), content);
    };
    git(dir, ["init", "-q"]);
    git(dir, ["config", "user.email", "test@example.test"]);
    git(dir, ["config", "user.name", "Test"]);
    write("package.json", JSON.stringify({ name: "x", version: "1.0.0", type: "module", scripts: { test: "true" } }));
    write("package-lock.json", JSON.stringify({ name: "x", version: "1.0.0", packages: { "": { name: "x", version: "1.0.0" } } }));
    write("Dockerfile", "FROM node:26-slim\n");
    write("fly.toml", "app = \"x\"\n");
    write(".dockerignore", "node_modules\n");
    write("electron-builder.yml", "files:\n  - src/**/*\n");
    write("build/icon.png", "icon");
    write("src/server/main.ts", "import { createServer } from \"./server.ts\";\ncreateServer();\n");
    write("src/server/server.ts", "import { helper } from \"../store/card.ts\";\nimport { title } from \"./posts.ts\";\nexport function createServer() { return helper() + title; }\n");
    write("src/server/posts.ts", "export const title = \"one\";\n");
    write("src/server/site.js", "document.title = 'x';\n");
    write("src/server/site.css", "body { color: white; }\n");
    write("src/ui/theme.css", ":root {}\n");
    write("src/player/player.js", "export function createPlayer() {}\n");
    write("src/player/guard.js", "/* guard */\n");
    write("src/sdk/sdk.js", "/* sdk */\n");
    write("src/assets/icon.png", "icon");
    write("src/main.ts", "import { run } from \"./app.ts\";\nimport \"./store/card.ts\";\nrun();\n");
    write("src/app.ts", "import { helper } from \"./store/card.ts\";\nexport function run() { return helper(); }\n");
    write("src/store/card.ts", "export function helper() { return 1; }\n");
    write("src/shell/index.html", "<html></html>\n");
    write("src/splash/splash.js", "document.title = 'one';\n");
    write("src/mcp/skill.md", "# skill\n");
    write("src/mcp/docs.md", "# docs\n");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", "one"]);
    git(dir, ["tag", "v1"]);

    write("src/server/posts.ts", "export const title = \"two\";\n");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", "web only"]);
    git(dir, ["tag", "v2"]);
    assert.equal(check(dir, "web", "v1").changed, true);
    assert.equal(check(dir, "desktop", "v1").changed, false);

    write("package.json", JSON.stringify({ name: "x", version: "1.0.1", type: "module", scripts: { test: "true" } }));
    write("package-lock.json", JSON.stringify({ name: "x", version: "1.0.1", packages: { "": { name: "x", version: "1.0.1" } } }));
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", "version only"]);
    git(dir, ["tag", "v3"]);
    assert.equal(check(dir, "web", "v2").changed, false);
    assert.equal(check(dir, "desktop", "v2").changed, false);

    write("src/splash/splash.js", "document.title = 'two';\n");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", "desktop only"]);
    git(dir, ["tag", "v4"]);
    assert.equal(check(dir, "web", "v3").changed, false);
    assert.equal(check(dir, "desktop", "v3").changed, true);

    write("src/store/card.ts", "export function helper() { return 2; }\n");
    git(dir, ["add", "-A"]);
    git(dir, ["commit", "-q", "-m", "shared"]);
    assert.equal(check(dir, "web", "v4").changed, true);
    assert.equal(check(dir, "desktop", "v4").changed, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+main_release_builds_test)
