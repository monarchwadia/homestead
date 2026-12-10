import fs from "node:fs";
import path from "node:path";
import { resolveAppPath, isSafeAppId } from "./paths.ts";
import { writeFileAtomic } from "./atomic.ts";
import { appHealth } from "../store/health.ts";
import { normalizeCardPatch, resolveCard } from "../store/card.ts";
import type { AppCard } from "../store/card.ts";
import type { Tool, ToolMap, ToolAnnotations, ToolArgs } from "./server.ts";

type Manifest = { id: string; name: string; card?: Partial<AppCard>; broken?: boolean; archived?: boolean };

function allowDataFor(root: string, app: string): boolean {
  return appHealth(path.join(root, app)).broken;
}

type ToolContext = {
  root: string;
  reloadApp?: (app: string) => void;
  screenshotApp?: (app: string) => unknown;
  evalApp?: (app: string, code: string) => unknown;
  debugLog?: (app: string, limit?: number) => unknown;
  invokeApp?: (app: string, action: string, input: unknown) => unknown;
  readState?: (app: string, key: string) => unknown;
  lastError?: (app: string) => string | undefined;
  isOpen?: (app: string) => boolean;
  appsChanged?: () => void;
};

type ReadAppFileArgs = { app: string; path: string; offset?: number; limit?: number };
type ListAppFilesArgs = { app: string; path?: string; glob?: string };
type SearchAppFilesArgs = { app: string; query: string; glob?: string };
type WriteAppFileArgs = { app: string; path: string; content: string };
type EditAppFileArgs = { app: string; path: string; old_text: string; new_text: string };
type AppOnlyArgs = { app: string };
type InvokeAppArgs = { app: string; action: string; input?: unknown };
type AppReadStateArgs = { app: string; key: string };
type AppEvalArgs = { app: string; code: string };
type AppDebugArgs = { app: string; limit?: number };
type SetAppCardArgs = {
  app: string;
  title?: string;
  emoji?: string;
  textColor?: string;
  bgColor?: string;
  borderColor?: string;
};

const MEDIA_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".weba": "audio/webm",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".ogv": "video/ogg",
};

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

// d~start(+mcp_server, :mcp.server)
function createTools(context: ToolContext): ToolMap {
  return {
    list_apps: make("list_apps", "List the applications in Homestead.", READ_ONLY, {
      type: "object",
      properties: {},
      additionalProperties: false,
    }, () => listApps(context.root)),

    CALL_ME_FIRST_homestead_mcp_skill: make(
      "CALL_ME_FIRST_homestead_mcp_skill",
      "Read Homestead's agent guide first, before any other tool.",
      READ_ONLY,
      { type: "object", properties: {}, additionalProperties: false },
      () => readSkill()
    ),

    homestead_docs: make("homestead_docs", "Read Homestead's documentation of its screens.", READ_ONLY, {
      type: "object",
      properties: {},
      additionalProperties: false,
    }, () => readDocs()),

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
    }, (args: ReadAppFileArgs) => readAppFile(context.root, args)),

    list_app_files: make("list_app_files", "List the files inside an application.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" }, path: { type: "string" }, glob: { type: "string" } },
      required: ["app"],
      additionalProperties: false,
    }, (args: ListAppFilesArgs) => listAppFiles(context.root, args)),

    search_app_files: make("search_app_files", "Find matching lines across an application.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" }, query: { type: "string" }, glob: { type: "string" } },
      required: ["app", "query"],
      additionalProperties: false,
    }, (args: SearchAppFilesArgs) => searchAppFiles(context.root, args)),

    write_app_file: make("write_app_file", "Create or overwrite one file inside an application.", DESTRUCTIVE, {
      type: "object",
      properties: { app: { type: "string" }, path: { type: "string" }, content: { type: "string" } },
      required: ["app", "path", "content"],
      additionalProperties: false,
    }, (args: WriteAppFileArgs) => writeAppFile(context, args)),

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
    }, (args: EditAppFileArgs) => editAppFile(context, args)),

    app_describe: make("app_describe", "Describe one application's homestead.json.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" } },
      required: ["app"],
      additionalProperties: false,
    }, (args: AppOnlyArgs) => describeApp(context, args)),

    app_invoke: make("app_invoke", "Call one action on an open application.", DESTRUCTIVE, {
      type: "object",
      properties: {
        app: { type: "string" },
        action: { type: "string" },
        input: { type: "object" },
      },
      required: ["app", "action"],
      additionalProperties: false,
    }, (args: InvokeAppArgs) => invokeApp(context, args)),

    set_app_card: make("set_app_card", "Set an application's tray card.", DESTRUCTIVE, {
      type: "object",
      properties: {
        app: { type: "string" },
        title: { type: "string" },
        emoji: { type: "string" },
        textColor: { type: "string" },
        bgColor: { type: "string" },
        borderColor: { type: "string" },
      },
      required: ["app"],
      additionalProperties: false,
    }, (args: SetAppCardArgs) => setAppCard(context, args)),

    app_read_state: make("app_read_state", "Read one key from an open application's state.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" }, key: { type: "string" } },
      required: ["app", "key"],
      additionalProperties: false,
    }, (args: AppReadStateArgs) => readAppState(context, args)),

    app_eval: make("app_eval", "Run JavaScript inside an open application and return the result.", DESTRUCTIVE, {
      type: "object",
      properties: { app: { type: "string" }, code: { type: "string" } },
      required: ["app", "code"],
      additionalProperties: false,
    }, (args: AppEvalArgs) => evalApplication(context, args)),

    app_debug: make("app_debug", "Read the recent debug stream of an open application.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" }, limit: { type: "number" } },
      required: ["app"],
      additionalProperties: false,
    }, (args: AppDebugArgs) => readDebugLog(context, args)),

    reload_app: make("reload_app", "Ask Homestead to reload the application's window.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" } },
      required: ["app"],
      additionalProperties: false,
    }, (args: AppOnlyArgs) => reloadApplication(context, args)),

    screenshot_app: make("screenshot_app", "Return an image of the rendered application.", READ_ONLY, {
      type: "object",
      properties: { app: { type: "string" } },
      required: ["app"],
      additionalProperties: false,
    }, (args: AppOnlyArgs) => screenshotApplication(context, args)),
  };
}
// d~end(+mcp_server)

// d~start(+mcp_skill, :mcp.skill)
function readSkill(): string {
  return fs.readFileSync(path.join(import.meta.dirname, "skill.md"), "utf-8");
}
// d~end(+mcp_skill)

// d~start(+mcp_docs, :mcp.docs)
function readDocs(): string {
  return fs.readFileSync(path.join(import.meta.dirname, "docs.md"), "utf-8");
}
// d~end(+mcp_docs)

function make<A extends ToolArgs>(
  name: string,
  description: string,
  annotations: ToolAnnotations,
  inputSchema: Record<string, unknown>,
  call: (args: A) => unknown
): Tool {
  return { name, description, annotations, inputSchema, call: call as (args: ToolArgs) => unknown };
}

// d~start(+mcp_list_apps, :mcp.list_apps)
function listApps(root: string): Manifest[] {
  if (!fs.existsSync(root)) return [];

  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && isSafeAppId(entry.name))
    .map((entry) => readManifest(root, entry.name))
    .filter((record): record is Manifest => record !== null)
    .map((record) => ({
      ...record,
      broken: appHealth(path.join(root, record.id)).broken,
      archived: record.archived === true,
      card: resolveCard(record),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
// d~end(+mcp_list_apps)

// d~start(+mcp_read_app_file, :mcp.read_app_file)
function readAppFile(
  root: string,
  args: ReadAppFileArgs,
): string | { mimeType: string; data: string; uri: string } {
  const file = resolveAppPath(root, args.app, args.path, allowDataFor(root, args.app));
  const mimeType = MEDIA_TYPES[path.extname(file).toLowerCase()];

  if (mimeType) {
    return {
      mimeType,
      data: fs.readFileSync(file).toString("base64"),
      uri: `homestead://${args.app}/${args.path}`,
    };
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
function listAppFiles(root: string, args: ListAppFilesArgs): string[] {
  const appDir = resolveAppPath(root, args.app, "", allowDataFor(root, args.app));
  let files = walk(appDir);

  const prefix = args.path ? String(args.path).replace(/\/+$/, "") : undefined;
  if (prefix) {
    files = files.filter((file) => file === prefix || file.startsWith(prefix + "/"));
  }
  const glob = args.glob;
  if (glob) {
    files = files.filter((file) => matchGlob(glob, file));
  }
  return files;
}
// d~end(+mcp_list_app_files)

// d~start(+mcp_search_app_files, :mcp.search_app_files)
function searchAppFiles(root: string, args: SearchAppFilesArgs): Array<{ path: string; line: number; text: string }> {
  const appDir = resolveAppPath(root, args.app, "", allowDataFor(root, args.app));
  const hits: Array<{ path: string; line: number; text: string }> = [];
  const glob = args.glob;

  for (const relative of walk(appDir)) {
    if (glob && !matchGlob(glob, relative)) continue;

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
function writeAppFile(context: ToolContext, args: WriteAppFileArgs): { path: string; bytes: number } {
  if (context.isOpen && !context.isOpen(args.app)) {
    throw new Error("Open the application before writing to it.");
  }
  const file = resolveAppPath(context.root, args.app, args.path, allowDataFor(context.root, args.app));
  writeFileAtomic(file, args.content);
  return { path: args.path, bytes: Buffer.byteLength(args.content) };
}
// d~end(+mcp_write_app_file)

// d~start(+mcp_edit_app_file, :mcp.edit_app_file)
function editAppFile(context: ToolContext, args: EditAppFileArgs): { path: string } {
  if (context.isOpen && !context.isOpen(args.app)) {
    throw new Error("Open the application before editing it.");
  }
  const file = resolveAppPath(context.root, args.app, args.path, allowDataFor(context.root, args.app));
  const text = fs.readFileSync(file, "utf-8");

  const occurrences = args.old_text ? text.split(args.old_text).length - 1 : 0;
  if (occurrences === 0) throw new Error("old_text was not found in the file.");
  if (occurrences > 1) throw new Error("old_text appears more than once; make it unique.");

  writeFileAtomic(file, text.replace(args.old_text, args.new_text));
  return { path: args.path };
}
// d~end(+mcp_edit_app_file)

// d~start(+mcp_app_describe, :mcp.app_describe)
function describeApp(context: ToolContext, args: AppOnlyArgs): unknown {
  const health = appHealth(path.join(context.root, args.app));
  if (health.broken) return { broken: true, reason: health.reason };
  const file = resolveAppPath(context.root, args.app, "homestead.json");
  const contract = JSON.parse(fs.readFileSync(file, "utf-8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(context.root, args.app, "manifest.json"), "utf-8"));
  const card = resolveCard(manifest);
  const archived = manifest.archived === true;
  const lastError = context.lastError?.(args.app);
  return lastError ? { ...contract, card, archived, lastError } : { ...contract, card, archived };
}
// d~end(+mcp_app_describe)

// d~start(+mcp_app_invoke, :mcp.app_invoke)
function invokeApp(context: ToolContext, args: InvokeAppArgs): unknown {
  if (typeof context.invokeApp !== "function") {
    throw new Error("app_invoke is not available in this host.");
  }
  return context.invokeApp(args.app, args.action, args.input);
}
// d~end(+mcp_app_invoke)

// d~start(+mcp_set_app_card, :mcp.set_app_card)
function setAppCard(context: ToolContext, args: SetAppCardArgs): unknown {
  if (!isSafeAppId(args.app)) throw new Error(`Unknown application: ${JSON.stringify(args.app)}`);
  const file = path.join(context.root, args.app, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(file, "utf-8"));
  const { card, error } = normalizeCardPatch({
    title: args.title,
    emoji: args.emoji,
    textColor: args.textColor,
    bgColor: args.bgColor,
    borderColor: args.borderColor,
  });
  if (error) throw new Error(error);
  manifest.card = { ...(manifest.card ?? {}), ...card };
  writeFileAtomic(file, `${JSON.stringify(manifest, null, 2)}\n`);
  context.appsChanged?.();
  return resolveCard(manifest);
}
// d~end(+mcp_set_app_card)

// d~start(+mcp_app_read_state, :mcp.app_read_state)
function readAppState(context: ToolContext, args: AppReadStateArgs): unknown {
  if (typeof context.readState !== "function") {
    throw new Error("app_read_state is not available in this host.");
  }
  return context.readState(args.app, args.key);
}
// d~end(+mcp_app_read_state)

// d~start(+mcp_app_eval, :mcp.app_eval)
function evalApplication(context: ToolContext, args: AppEvalArgs): unknown {
  if (typeof context.evalApp !== "function") {
    throw new Error("app_eval is not available in this host.");
  }
  if (context.isOpen && !context.isOpen(args.app)) {
    throw new Error("Open the application before evaluating code in it.");
  }
  return context.evalApp(args.app, args.code);
}
// d~end(+mcp_app_eval)

// d~start(+mcp_app_debug, :mcp.app_debug)
function readDebugLog(context: ToolContext, args: AppDebugArgs): unknown {
  if (typeof context.debugLog !== "function") {
    throw new Error("app_debug is not available in this host.");
  }
  if (context.isOpen && !context.isOpen(args.app)) {
    throw new Error("Open the application before reading its debug log.");
  }
  return context.debugLog(args.app, args.limit);
}
// d~end(+mcp_app_debug)

// d~start(+mcp_reload_app, :mcp.reload_app)
function reloadApplication(context: ToolContext, args: AppOnlyArgs): { reloaded: string } {
  if (typeof context.reloadApp !== "function") {
    throw new Error("reload_app is not available in this host.");
  }
  context.reloadApp(args.app);
  return { reloaded: args.app };
}
// d~end(+mcp_reload_app)

// d~start(+mcp_screenshot_app, :mcp.screenshot_app)
function screenshotApplication(context: ToolContext, args: AppOnlyArgs): unknown {
  if (typeof context.screenshotApp !== "function") {
    throw new Error("screenshot_app is not available in this host.");
  }
  return context.screenshotApp(args.app);
}
// d~end(+mcp_screenshot_app)

function readManifest(root: string, id: string): Manifest | null {
  try {
    const record = JSON.parse(fs.readFileSync(path.join(root, id, "manifest.json"), "utf-8"));
    if (record && typeof record.id === "string" && typeof record.name === "string") return record;
  } catch {
    // Not a Homestead application folder.
  }
  return null;
}

function walk(dir: string, base: string = dir): string[] {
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

function matchGlob(pattern: string, file: string): boolean {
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

export { createTools };
