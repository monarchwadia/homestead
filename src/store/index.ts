import { app } from "electron";
import fs from "node:fs";
import path from "node:path";
import { appHealth } from "./health.ts";
import { resolveCard, normalizeCardPatch } from "./card.ts";
import type { AppCard } from "./card.ts";

type AppRecord = { id: string; name: string; createdAt?: string; broken?: boolean; archived?: boolean; card?: AppCard };

function rootDir(): string {
  return path.join(app.getPath("userData"), "apps");
}

function appDir(id: string): string {
  return path.join(rootDir(), id);
}

// d~start(+app_layout, :store.layout)
function manifestPath(id: string): string {
  return path.join(appDir(id), "manifest.json");
}

function codeDir(id: string): string {
  return path.join(appDir(id), "app");
}

function dataDir(id: string): string {
  return path.join(appDir(id), "data");
}
// d~end(+app_layout)

function readManifest(id: string): AppRecord | null {
  try {
    const record = JSON.parse(fs.readFileSync(manifestPath(id), "utf-8"));
    if (record && typeof record.id === "string" && typeof record.name === "string") {
      return { ...record, card: resolveCard(record), archived: record.archived === true };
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
    .filter((record): record is AppRecord => record !== null)
    .map((record) => ({ ...record, broken: appHealth(appDir(record.id)).broken }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
// d~end(+app_list)

function getApp(id: string): AppRecord | null {
  if (!isSafeId(id)) return null;
  return readManifest(id);
}

// d~start(+app_create, :store.app_create)
function createApp(name: string): AppRecord {
  const clean = String(name || "").trim();
  if (!clean) throw new Error("Enter a name for your application.");

  const id = uniqueId(slugify(clean));
  const code = codeDir(id);
  fs.mkdirSync(path.join(code, "assets"), { recursive: true });
  fs.mkdirSync(dataDir(id), { recursive: true });

  const record = { id, name: clean, createdAt: new Date().toISOString() };
  fs.writeFileSync(manifestPath(id), `${JSON.stringify(record, null, 2)}\n`);
  fs.writeFileSync(
    path.join(code, "homestead.json"),
    `${JSON.stringify(
      {
        id,
        name: clean,
        actions: {
          hello: { description: "Return a greeting." },
          count: { description: "Increment and return the saved count." },
          reset: { description: "Clear the saved count.", confirm: true },
          set_count: {
            description: "Set the saved count.",
            input: {
              type: "object",
              properties: { value: { type: "number" } },
              required: ["value"],
              additionalProperties: false,
            },
          },
        },
      },
      null,
      2
    )}\n`
  );
  fs.writeFileSync(path.join(code, "index.html"), starterPage(clean));

  return record;
}
// d~end(+app_create)

function slugify(name: string): string {
  const slug = String(name)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "app";
}

function uniqueId(base: string): string {
  if (!fs.existsSync(appDir(base))) return base;
  let n = 2;
  while (fs.existsSync(appDir(`${base}-${n}`))) n += 1;
  return `${base}-${n}`;
}

function isSafeId(id: unknown): boolean {
  return typeof id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(id);
}

function starterPage(name: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
  };
  const safe = String(name).replace(/[&<>"]/g, (c) => entities[c]);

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
        background: #0d1117;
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
    <script src="homestead://sdk/sdk.js"></script>
    <script>
      homestead.action("hello", () => "hello from the app");
      homestead.action("count", () => {
        const next = (homestead.state.get("count") || 0) + 1;
        homestead.state.set("count", next);
        return next;
      });
      homestead.action("reset", async () => {
        await homestead.confirm("Reset count", "Clear the saved count?");
        homestead.state.set("count", 0);
        return 0;
      });
      homestead.action("set_count", (input) => {
        homestead.state.set("count", input.value);
        return input.value;
      });
    </script>
  </body>
</html>
`;
}

// d~start(+app_archive_host, :store.app_archive)
function archiveApp(id: string, archived: boolean): AppRecord {
  if (!isSafeId(id)) throw new Error("Unknown application.");
  const record = JSON.parse(fs.readFileSync(manifestPath(id), "utf-8"));
  record.archived = archived === true;
  fs.writeFileSync(manifestPath(id), `${JSON.stringify(record, null, 2)}\n`);
  return { ...record, card: resolveCard(record), archived: record.archived };
}
// d~end(+app_archive_host)

// d~start(+set_app_card_host, :store.app_card)
function setAppCard(id: string, patch: Partial<AppCard>): AppCard {
  if (!isSafeId(id)) throw new Error("Unknown application.");
  const record = JSON.parse(fs.readFileSync(manifestPath(id), "utf-8"));
  const { card, error } = normalizeCardPatch(patch);
  if (error) throw new Error(error);
  record.card = { ...(record.card ?? {}), ...card };
  fs.writeFileSync(manifestPath(id), `${JSON.stringify(record, null, 2)}\n`);
  return resolveCard(record);
}
// d~end(+set_app_card_host)

export { listApps, createApp, getApp, setAppCard, archiveApp, appDir, codeDir, dataDir, rootDir };
export type { AppRecord };
