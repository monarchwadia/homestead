const fs = require("node:fs");
const path = require("node:path");
const { resolveAppPath, isSafeAppId } = require("./paths");

const IMAGE_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

// d~start(+mcp_server, :mcp.server)
function createTools(context) {
  return {
    list_apps: make("list_apps", "List the applications in Homestead.", READ_ONLY, {
      type: "object",
      properties: {},
      additionalProperties: false,
    }, () => listApps(context.root)),

    read_app_file: make("read_app_file", "Read one file inside an application.", READ_ONLY, {
      type: "object",
      properties: {
        app: { type: "string" },
        path: { type: "string" },
        offset: { type: "number" },
        limit: { type: "number" },
      },
      required: ["app", "path"],
      additionalProperties: false,
    }, (args) => readAppFile(context.root, args)),

    list_app_files: make("list_app_files", "List the files inside an application.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" }, path: { type: "string" }, glob: { type: "string" } },
      required: ["app"],
      additionalProperties: false,
    }, (args) => listAppFiles(context.root, args)),

    search_app_files: make("search_app_files", "Find matching lines across an application.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" }, query: { type: "string" }, glob: { type: "string" } },
      required: ["app", "query"],
      additionalProperties: false,
    }, (args) => searchAppFiles(context.root, args)),

    write_app_file: make("write_app_file", "Create or overwrite one file inside an application.", DESTRUCTIVE, {
      type: "object",
      properties: { app: { type: "string" }, path: { type: "string" }, content: { type: "string" } },
      required: ["app", "path", "content"],
      additionalProperties: false,
    }, (args) => writeAppFile(context.root, args)),

    edit_app_file: make("edit_app_file", "Replace one unique span of text in an application file.", DESTRUCTIVE, {
      type: "object",
      properties: {
        app: { type: "string" },
        path: { type: "string" },
        old_text: { type: "string" },
        new_text: { type: "string" },
      },
      required: ["app", "path", "old_text", "new_text"],
      additionalProperties: false,
    }, (args) => editAppFile(context.root, args)),

    reload_app: make("reload_app", "Ask Homestead to reload the application's window.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" } },
      required: ["app"],
      additionalProperties: false,
    }, (args) => reloadApplication(context, args)),

    screenshot_app: make("screenshot_app", "Return an image of the rendered application.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" } },
      required: ["app"],
      additionalProperties: false,
    }, (args) => screenshotApplication(context, args)),
  };
}
// d~end(+mcp_server)

function make(name, description, annotations, inputSchema, call) {
  return { name, description, annotations, inputSchema, call };
}

// d~start(+mcp_list_apps, :mcp.list_apps)
function listApps(root) {
  if (!fs.existsSync(root)) return [];

  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isSafeAppId(entry.name))
    .map((entry) => readManifest(root, entry.name))
    .filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}
// d~end(+mcp_list_apps)

// d~start(+mcp_read_app_file, :mcp.read_app_file)
function readAppFile(root, args) {
  const file = resolveAppPath(root, args.app, args.path);
  const mimeType = IMAGE_TYPES[path.extname(file).toLowerCase()];

  if (mimeType) {
    return { mimeType, data: fs.readFileSync(file).toString("base64") };
  }

  const text = fs.readFileSync(file, "utf-8");
  if (args.offset === undefined && args.limit === undefined) return text;

  const lines = text.split("\n");
  const start = Math.max(0, (args.offset || 1) - 1);
  const end = args.limit === undefined ? lines.length : start + args.limit;
  return lines.slice(start, end).join("\n");
}
// d~end(+mcp_read_app_file)

// d~start(+mcp_list_app_files, :mcp.list_app_files)
function listAppFiles(root, args) {
  const appDir = resolveAppPath(root, args.app, "");
  let files = walk(appDir);

  if (args.path) {
    const prefix = String(args.path).replace(/\/+$/, "");
    files = files.filter((file) => file === prefix || file.startsWith(prefix + "/"));
  }
  if (args.glob) {
    files = files.filter((file) => matchGlob(args.glob, file));
  }
  return files;
}
// d~end(+mcp_list_app_files)

// d~start(+mcp_search_app_files, :mcp.search_app_files)
function searchAppFiles(root, args) {
  const appDir = resolveAppPath(root, args.app, "");
  const hits = [];

  for (const relative of walk(appDir)) {
    if (args.glob && !matchGlob(args.glob, relative)) continue;

    let text;
    try {
      text = fs.readFileSync(path.join(appDir, relative), "utf-8");
    } catch {
      continue;
    }
    text.split("\n").forEach((line, index) => {
      if (line.includes(args.query)) {
        hits.push({ path: relative, line: index + 1, text: line });
      }
    });
  }
  return hits;
}
// d~end(+mcp_search_app_files)

// d~start(+mcp_write_app_file, :mcp.write_app_file)
function writeAppFile(root, args) {
  const file = resolveAppPath(root, args.app, args.path);
  fs.mkdirSync(path.dirname(file), { recursive: true });

  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, args.content);
  fs.renameSync(temp, file);

  return { path: args.path, bytes: Buffer.byteLength(args.content) };
}
// d~end(+mcp_write_app_file)

// d~start(+mcp_edit_app_file, :mcp.edit_app_file)
function editAppFile(root, args) {
  const file = resolveAppPath(root, args.app, args.path);
  const text = fs.readFileSync(file, "utf-8");

  const occurrences = args.old_text ? text.split(args.old_text).length - 1 : 0;
  if (occurrences === 0) throw new Error("old_text was not found in the file.");
  if (occurrences > 1) throw new Error("old_text appears more than once; make it unique.");

  fs.writeFileSync(file, text.replace(args.old_text, args.new_text));
  return { path: args.path };
}
// d~end(+mcp_edit_app_file)

// d~start(+mcp_reload_app, :mcp.reload_app)
function reloadApplication(context, args) {
  if (typeof context.reloadApp !== "function") {
    throw new Error("reload_app is not available in this host.");
  }
  context.reloadApp(args.app);
  return { reloaded: args.app };
}
// d~end(+mcp_reload_app)

// d~start(+mcp_screenshot_app, :mcp.screenshot_app)
function screenshotApplication(context, args) {
  if (typeof context.screenshotApp !== "function") {
    throw new Error("screenshot_app is not available in this host.");
  }
  return context.screenshotApp(args.app);
}
// d~end(+mcp_screenshot_app)

function readManifest(root, id) {
  try {
    const record = JSON.parse(fs.readFileSync(path.join(root, id, "homestead.json"), "utf-8"));
    if (record && typeof record.id === "string" && typeof record.name === "string") return record;
  } catch {
    // Not a Homestead application folder.
  }
  return null;
}

function walk(dir, base = dir) {
  const result = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      result.push(...walk(full, base));
    } else if (entry.isFile()) {
      result.push(path.relative(base, full).split(path.sep).join("/"));
    }
  }
  return result.sort();
}

function matchGlob(pattern, file) {
  let source = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === "*") {
      if (pattern[i + 1] === "*") {
        source += ".*";
        i += 1;
        if (pattern[i + 1] === "/") i += 1;
      } else {
        source += "[^/]*";
      }
    } else if (char === "?") {
      source += "[^/]";
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${source}$`).test(file);
}

module.exports = { createTools };
