const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

function rootDir() {
  return path.join(app.getPath("userData"), "apps");
}

function appDir(id) {
  return path.join(rootDir(), id);
}

function manifestPath(id) {
  return path.join(appDir(id), "homestead.json");
}

function readManifest(id) {
  try {
    const record = JSON.parse(fs.readFileSync(manifestPath(id), "utf-8"));
    if (record && typeof record.id === "string" && typeof record.name === "string") {
      return record;
    }
  } catch {
    // Not a Homestead application folder.
  }
  return null;
}

// d~start(+app_list, :store.app_list)
function listApps() {
  const root = rootDir();
  if (!fs.existsSync(root)) return [];

  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => readManifest(entry.name))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}
// d~end(+app_list)

function getApp(id) {
  if (!isSafeId(id)) return null;
  return readManifest(id);
}

// d~start(+app_create, :store.app_create)
function createApp(name) {
  const clean = String(name || "").trim();
  if (!clean) throw new Error("Enter a name for your application.");

  const id = uniqueId(slugify(clean));
  const dir = appDir(id);
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });

  const record = { id, name: clean, createdAt: new Date().toISOString() };
  fs.writeFileSync(manifestPath(id), `${JSON.stringify(record, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, "index.html"), starterPage(clean));

  return record;
}
// d~end(+app_create)

function slugify(name) {
  const slug = String(name)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "app";
}

function uniqueId(base) {
  if (!fs.existsSync(appDir(base))) return base;
  let n = 2;
  while (fs.existsSync(appDir(`${base}-${n}`))) n += 1;
  return `${base}-${n}`;
}

function isSafeId(id) {
  return typeof id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(id);
}

function starterPage(name) {
  const safe = String(name).replace(/[&<>"]/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  }[c]));

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${safe}</title>
    <style>
      :root { color-scheme: dark; }
      body {
        margin: 0; min-height: 100vh; display: grid; place-items: center;
        font-family: system-ui, sans-serif; color: #e6edf3;
        background: radial-gradient(circle at 30% 20%, #17324a, #0d1117 70%);
      }
      main { text-align: center; padding: 2rem; }
      h1 { margin: 0 0 .5rem; font-size: 2rem; }
      p { color: #9da7b3; }
      code { background: #161b22; padding: .15rem .4rem; border-radius: 6px; }
    </style>
  </head>
  <body>
    <main>
      <h1>${safe}</h1>
      <p>This is your new Homestead application.</p>
      <p>Edit <code>index.html</code> in this application's folder to make it yours.</p>
    </main>
  </body>
</html>
`;
}

module.exports = { listApps, createApp, getApp, appDir, rootDir };
