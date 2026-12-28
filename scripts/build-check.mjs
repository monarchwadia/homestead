#!/usr/bin/env node
// d~start(+main_release_builds, :main.release_builds)
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB_EXTRA = [
  "Dockerfile",
  "fly.toml",
  ".dockerignore",
  "src/server/site.js",
  "src/server/site.css",
  "src/ui/theme.css",
  "src/player/player.js",
  "src/player/guard.js",
  "src/sdk/sdk.js",
  "src/assets/icon.png",
];
const DESKTOP_EXTRA = [
  "electron-builder.yml",
  "build/icon.png",
  "package.json",
  "package-lock.json",
  "src/mcp/skill.md",
  "src/mcp/docs.md",
];
const DESKTOP_DIRS = ["src/shell/", "src/splash/", "src/ui/", "src/assets/", "src/player/", "src/sdk/"];
const SKIP = /(?:\.test\.ts|\.drift\.md)$/;

function git(args) {
  const result = spawnSync("git", args, { maxBuffer: 200 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr?.toString("utf8") ?? ""}`);
  return result.stdout;
}

function readTree(ref) {
  const raw = git(["ls-tree", "-r", "--name-only", "-z", ref]).toString("utf8");
  const names = new Set(raw.split("\0").filter(Boolean));
  const cache = new Map();
  return {
    names,
    get(file) {
      if (!cache.has(file)) {
        if (!names.has(file)) throw new Error(`${ref} has no file ${file}`);
        cache.set(file, git(["show", `${ref}:${file}`]));
      }
      return cache.get(file);
    },
  };
}

function resolveRelative(from, spec, files) {
  if (!spec.startsWith(".")) return null;
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
  const candidates = [base, `${base}.ts`, `${base}.js`, `${base}/index.ts`, `${base}/index.js`];
  return candidates.find((candidate) => files.has(candidate)) ?? null;
}

function collect(tree, roots, extras, dirs = []) {
  const selected = new Set();
  const queue = [];
  const add = (file) => {
    if (!tree.names.has(file) || SKIP.test(file) || selected.has(file)) return;
    selected.add(file);
    if (/\.(?:ts|js)$/.test(file)) queue.push(file);
  };
  for (const root of roots) add(root);
  for (const file of extras) add(file);
  for (const dir of dirs) for (const file of tree.names) if (file.startsWith(dir)) add(file);
  while (queue.length) {
    const file = queue.shift();
    const text = tree.get(file).toString("utf8");
    const pattern = /(?:from\s+|import\s*\(\s*|import\s+)["'](\.[^"']+)["']/g;
    let match = pattern.exec(text);
    while (match) {
      const target = resolveRelative(file, match[1], tree.names);
      if (target) add(target);
      match = pattern.exec(text);
    }
  }
  return selected;
}

function normalizeContent(file, content) {
  if (file === "package.json" || file === "package-lock.json") {
    try {
      const data = JSON.parse(content.toString("utf8"));
      delete data.version;
      if (file === "package-lock.json" && data.packages && data.packages[""]) delete data.packages[""].version;
      return Buffer.from(JSON.stringify(data));
    } catch {
      return content;
    }
  }
  return content;
}

function hashTarget(ref, target) {
  const tree = readTree(ref);
  const selected = target === "web"
    ? collect(tree, ["src/server/main.ts"], WEB_EXTRA)
    : collect(tree, ["src/main.ts"], DESKTOP_EXTRA, DESKTOP_DIRS);
  if (target === "web" && tree.names.has("package.json")) {
    try {
      const pkg = JSON.parse(tree.get("package.json").toString("utf8"));
      selected.add("package.json");
      const hash = createHash("sha256");
      for (const file of [...selected].sort()) {
        const raw = file === "package.json" ? Buffer.from(JSON.stringify({ type: pkg.type })) : normalizeContent(file, tree.get(file));
        hash.update(file);
        hash.update("\0");
        hash.update(String(raw.length));
        hash.update("\0");
        hash.update(raw);
        hash.update("\0");
      }
      return hash.digest("hex");
    } catch {
      // Fall through to the normal content hash when package.json cannot be parsed.
    }
  }
  const hash = createHash("sha256");
  for (const file of [...selected].sort()) {
    const raw = normalizeContent(file, tree.get(file));
    hash.update(file);
    hash.update("\0");
    hash.update(String(raw.length));
    hash.update("\0");
    hash.update(raw);
    hash.update("\0");
  }
  return hash.digest("hex");
}

function main() {
  const [target, base, head = "HEAD"] = process.argv.slice(2);
  if (target !== "web" && target !== "desktop") {
    console.error("Usage: node scripts/build-check.mjs <web|desktop> <base-ref> [head-ref]");
    process.exit(2);
  }
  const hash = hashTarget(head, target);
  let changed = true;
  let baseHash = "";
  if (base) {
    try {
      baseHash = hashTarget(base, target);
      changed = hash !== baseHash;
    } catch {
      changed = true;
    }
  }
  const output = `changed=${changed}\nhash=${hash}\nbase=${baseHash}\n`;
  process.stdout.write(output);
  if (!base) process.stdout.write("no base tag: building\n");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
// d~end(+main_release_builds)
