// d~start(+server_database, :server.database)
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AppCard } from "../store/card.ts";

export type Visibility = "public" | "link" | "private";

export type AppMeta = {
  id: string;
  name: string;
  owner: string;
  createdAt: string;
  card?: AppCard;
  visibility?: Visibility;
  hidden?: boolean;
  manifestId: string;
};

export type CapabilityRecord = { granted: string[]; denied: string[] };

export type Store = {
  getUserHash(username: string): string | undefined;
  putUser(username: string, hash: string): void;
  listApps(): AppMeta[];
  getApp(id: string): AppMeta | undefined;
  getAppByAddress(owner: string, manifestId: string): AppMeta | undefined;
  putApp(meta: AppMeta): void;
  deleteApp(id: string): void;
  hideApp(id: string): void;
  clapCount(id: string): number;
  hasClapped(id: string, username: string): boolean;
  toggleClap(id: string, username: string): { count: number; clapped: boolean };
  getState(username: string, id: string): Record<string, unknown>;
  putState(username: string, id: string, state: Record<string, unknown>): void;
  getCapabilities(username: string, id: string): CapabilityRecord;
  putCapabilities(username: string, id: string, record: CapabilityRecord): void;
  close(): void;
};

function readJson(file: string, fallback: unknown): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch {
    return fallback;
  }
}

function importLegacy(db: DatabaseSync, dataDir: string): void {
  const users = readJson(path.join(dataDir, "users.json"), {}) as Record<string, unknown>;
  const insertUser = db.prepare("INSERT OR IGNORE INTO users (username, password_hash) VALUES (?, ?)");
  if (users && typeof users === "object") {
    for (const [username, hash] of Object.entries(users)) {
      if (typeof hash === "string") insertUser.run(username, hash);
    }
  }
  const apps = readJson(path.join(dataDir, "apps.json"), {}) as Record<string, unknown>;
  const insertApp = db.prepare(
    "INSERT OR IGNORE INTO apps (id, name, owner, created_at, card_json, visibility) VALUES (?, ?, ?, ?, ?, ?)",
  );
  if (apps && typeof apps === "object") {
    for (const meta of Object.values(apps)) {
      if (!meta || typeof meta !== "object") continue;
      const app = meta as Record<string, unknown>;
      if (typeof app.id !== "string" || typeof app.name !== "string" || typeof app.owner !== "string") continue;
      insertApp.run(
        app.id,
        app.name,
        app.owner,
        typeof app.createdAt === "string" ? app.createdAt : new Date().toISOString(),
        app.card ? JSON.stringify(app.card) : null,
        app.visibility === "link" || app.visibility === "private" ? app.visibility : "public",
      );
    }
  }
  const insertState = db.prepare("INSERT OR IGNORE INTO states (username, app_id, state_json) VALUES (?, ?, ?)");
  const statesRoot = path.join(dataDir, "states");
  if (fs.existsSync(statesRoot)) {
    for (const username of fs.readdirSync(statesRoot)) {
      const dir = path.join(statesRoot, username);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith(".json")) continue;
        const state = readJson(path.join(dir, file), {});
        if (state && typeof state === "object" && !Array.isArray(state)) {
          insertState.run(username, file.slice(0, -5), JSON.stringify(state));
        }
      }
    }
  }
  const insertCaps = db.prepare(
    "INSERT OR IGNORE INTO capabilities (username, app_id, granted_json, denied_json) VALUES (?, ?, ?, ?)",
  );
  const capsRoot = path.join(dataDir, "capabilities");
  if (fs.existsSync(capsRoot)) {
    for (const username of fs.readdirSync(capsRoot)) {
      const dir = path.join(capsRoot, username);
      if (!fs.statSync(dir).isDirectory()) continue;
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith(".json")) continue;
        const record = readJson(path.join(dir, file), {}) as { granted?: unknown; denied?: unknown } | null;
        if (!record || typeof record !== "object" || Array.isArray(record)) continue;
        const granted = Array.isArray(record.granted) ? record.granted.filter((v): v is string => typeof v === "string") : [];
        const denied = Array.isArray(record.denied) ? record.denied.filter((v): v is string => typeof v === "string") : [];
        insertCaps.run(username, file.slice(0, -5), JSON.stringify(granted), JSON.stringify(denied));
      }
    }
  }
}

export type Migration = (db: DatabaseSync, dataDir: string) => void;

const MIGRATIONS: Migration[] = [
  (db, dataDir) => {
    db.exec(`
      CREATE TABLE users (
        username TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL
      );
      CREATE TABLE apps (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        owner TEXT NOT NULL,
        created_at TEXT NOT NULL,
        card_json TEXT,
        visibility TEXT NOT NULL DEFAULT 'public'
      );
      CREATE TABLE states (
        username TEXT NOT NULL,
        app_id TEXT NOT NULL,
        state_json TEXT NOT NULL,
        PRIMARY KEY (username, app_id)
      );
      CREATE TABLE capabilities (
        username TEXT NOT NULL,
        app_id TEXT NOT NULL,
        granted_json TEXT NOT NULL,
        denied_json TEXT NOT NULL,
        PRIMARY KEY (username, app_id)
      );
    `);
    importLegacy(db, dataDir);
  },
  (db) => {
    db.exec("ALTER TABLE apps ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0");
  },
  (db, dataDir) => {
    db.exec("ALTER TABLE apps ADD COLUMN manifest_id TEXT");
    const idPattern = /^[a-z0-9][a-z0-9-]{0,47}$/;
    const rows = db.prepare("SELECT id, owner FROM apps ORDER BY created_at, id").all() as Array<{ id: string; owner: string }>;
    const used = new Map<string, Set<string>>();
    const set = db.prepare("UPDATE apps SET manifest_id = ? WHERE id = ?");
    for (const row of rows) {
      let manifestId = "";
      try {
        const contract = JSON.parse(fs.readFileSync(path.join(dataDir, "apps", row.id, "app", "homestead.json"), "utf-8")) as { id?: unknown };
        if (typeof contract.id === "string" && idPattern.test(contract.id)) manifestId = contract.id;
      } catch {
        // An unreadable contract falls back to the internal id below.
      }
      if (!manifestId) {
        const fallback = String(row.id).replace(/[^a-z0-9-]/g, "").replace(/^-+/, "").slice(0, 48);
        manifestId = idPattern.test(fallback) ? fallback : "app";
      }
      const taken = used.get(row.owner) ?? new Set<string>();
      used.set(row.owner, taken);
      let candidate = manifestId;
      let n = 2;
      while (taken.has(candidate)) {
        const suffix = `-${n}`;
        candidate = `${manifestId.slice(0, 48 - suffix.length)}${suffix}`;
        n += 1;
      }
      taken.add(candidate);
      set.run(candidate, row.id);
    }
    db.exec("CREATE UNIQUE INDEX idx_apps_owner_manifest ON apps(owner, manifest_id)");
  },
  (db) => {
    db.exec(`
      CREATE TABLE claps (
        app_id TEXT NOT NULL,
        username TEXT NOT NULL,
        PRIMARY KEY (app_id, username)
      );
    `);
  },
];

export function openDatabase(dataDir: string, migrations: Migration[] = MIGRATIONS): Store {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, "homestead.sqlite"));
  db.exec("PRAGMA journal_mode = WAL");
  const version = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  try {
    for (let index = version; index < migrations.length; index += 1) {
      db.exec("BEGIN");
      try {
        migrations[index](db, dataDir);
        db.exec(`PRAGMA user_version = ${index + 1}`);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  } catch (error) {
    db.close();
    throw error;
  }

  const appFromRow = (row: Record<string, unknown>): AppMeta => ({
    id: String(row.id),
    name: String(row.name),
    owner: String(row.owner),
    createdAt: String(row.created_at),
    ...(typeof row.card_json === "string" ? { card: JSON.parse(row.card_json) as AppCard } : {}),
    ...(row.visibility === "link" || row.visibility === "private" ? { visibility: row.visibility } : {}),
    ...(row.hidden === 1 ? { hidden: true } : {}),
    manifestId: typeof row.manifest_id === "string" ? row.manifest_id : String(row.id),
  });

  return {
    getUserHash(username) {
      const row = db.prepare("SELECT password_hash FROM users WHERE username = ?").get(username) as { password_hash?: string } | undefined;
      return row?.password_hash;
    },
    putUser(username, hash) {
      db.prepare("INSERT INTO users (username, password_hash) VALUES (?, ?)").run(username, hash);
    },
    listApps() {
      return (db.prepare("SELECT * FROM apps ORDER BY created_at, id").all() as Record<string, unknown>[]).map(appFromRow);
    },
    getApp(id) {
      const row = db.prepare("SELECT * FROM apps WHERE id = ?").get(id) as Record<string, unknown> | undefined;
      return row ? appFromRow(row) : undefined;
    },
    getAppByAddress(owner, manifestId) {
      const row = db.prepare("SELECT * FROM apps WHERE owner = ? AND manifest_id = ?").get(owner, manifestId) as Record<string, unknown> | undefined;
      return row ? appFromRow(row) : undefined;
    },
    putApp(meta) {
      db.prepare(
        `INSERT INTO apps (id, name, owner, created_at, card_json, visibility, hidden, manifest_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, owner = excluded.owner, created_at = excluded.created_at,
           card_json = excluded.card_json, visibility = excluded.visibility, hidden = excluded.hidden, manifest_id = excluded.manifest_id`,
      ).run(meta.id, meta.name, meta.owner, meta.createdAt, meta.card ? JSON.stringify(meta.card) : null, meta.visibility ?? "public", meta.hidden ? 1 : 0, meta.manifestId);
    },
    deleteApp(id) {
      db.exec("BEGIN");
      try {
        db.prepare("DELETE FROM apps WHERE id = ?").run(id);
        db.prepare("DELETE FROM states WHERE app_id = ?").run(id);
        db.prepare("DELETE FROM claps WHERE app_id = ?").run(id);
        db.prepare("DELETE FROM capabilities WHERE app_id = ?").run(id);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    hideApp(id) {
      db.prepare("UPDATE apps SET hidden = 1 WHERE id = ?").run(id);
    },
    clapCount(id) {
      return (db.prepare("SELECT COUNT(*) AS n FROM claps WHERE app_id = ?").get(id) as { n: number }).n;
    },
    hasClapped(id, username) {
      return Boolean(db.prepare("SELECT 1 AS one FROM claps WHERE app_id = ? AND username = ?").get(id, username));
    },
    toggleClap(id, username) {
      if (this.hasClapped(id, username)) db.prepare("DELETE FROM claps WHERE app_id = ? AND username = ?").run(id, username);
      else db.prepare("INSERT INTO claps (app_id, username) VALUES (?, ?)").run(id, username);
      return { count: this.clapCount(id), clapped: this.hasClapped(id, username) };
    },
    getState(username, id) {
      const row = db.prepare("SELECT state_json FROM states WHERE username = ? AND app_id = ?").get(username, id) as { state_json?: string } | undefined;
      return row?.state_json ? (JSON.parse(row.state_json) as Record<string, unknown>) : {};
    },
    putState(username, id, state) {
      db.prepare(
        `INSERT INTO states (username, app_id, state_json) VALUES (?, ?, ?)
         ON CONFLICT(username, app_id) DO UPDATE SET state_json = excluded.state_json`,
      ).run(username, id, JSON.stringify(state));
    },
    getCapabilities(username, id) {
      const row = db.prepare("SELECT granted_json, denied_json FROM capabilities WHERE username = ? AND app_id = ?").get(username, id) as { granted_json?: string; denied_json?: string } | undefined;
      const granted = row?.granted_json ? (JSON.parse(row.granted_json) as unknown[]) : [];
      const denied = row?.denied_json ? (JSON.parse(row.denied_json) as unknown[]) : [];
      return {
        granted: granted.filter((v): v is string => typeof v === "string"),
        denied: denied.filter((v): v is string => typeof v === "string"),
      };
    },
    putCapabilities(username, id, record) {
      db.prepare(
        `INSERT INTO capabilities (username, app_id, granted_json, denied_json) VALUES (?, ?, ?, ?)
         ON CONFLICT(username, app_id) DO UPDATE SET granted_json = excluded.granted_json, denied_json = excluded.denied_json`,
      ).run(username, id, JSON.stringify(record.granted), JSON.stringify(record.denied));
    },
    close() {
      db.close();
    },
  };
}
// d~end(+server_database)
