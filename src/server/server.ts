import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { packArchive, unpackArchive } from "../store/archive.ts";
import type { ArchiveEntry } from "../store/archive.ts";
import { slugify, uniqueId } from "../store/ids.ts";
import { normalizeCardPatch, resolveCard } from "../store/card.ts";
import type { AppCard } from "../store/card.ts";
import { cspWithInlineScripts, cspWithOrigins } from "../sandbox/csp.ts";
import {
  connectOrigins,
  declaredCapabilities,
  isCapability,
  permissionRows,
} from "../sandbox/capability.ts";
import type { Capability } from "../sandbox/capability.ts";
import { POSTS, renderPost, renderPostList } from "./posts.ts";
import { escapeHtml, safeNext, siteErrorPage, siteHeader } from "./site.ts";
import { EDIT_PANEL_CSS, editAppPanel } from "./edit_panel.ts";
import { openDatabase, type AppMeta, type Store, type Visibility } from "./database.ts";

const PASSWORD_MIN = 8;
const MAX_BODY = 300 * 1024 * 1024;
const RELEASES_REPO = "monarchwadia/homestead";
const RELEASES_URL = `https://api.github.com/repos/${RELEASES_REPO}/releases?per_page=10`;
// d~start(+server_download_files, :server.releases)
const INSTALLERS = new Map([
  ["windows", "Homestead-Setup.exe"],
  ["mac", "Homestead-arm64.dmg"],
  ["linux", "Homestead.AppImage"],
]);
// d~end(+server_download_files)
let releasesCache: { at: number; data: unknown } | null = null;
const WEB_APP_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'; worker-src 'none'; frame-src 'none'";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".wav": "audio/wav",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
};

// d~start(+server_accounts, :server.accounts)
const USERNAME = /^[a-z0-9_]{3,32}$/;
export const RESERVED_USERNAMES = new Set(["a", "api", "by", "posts"]);

export function isValidUsername(username: unknown): username is string {
  return typeof username === "string" && USERNAME.test(username) && !RESERVED_USERNAMES.has(username);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const expected = Buffer.from(parts[2], "hex");
  const actual = crypto.scryptSync(password, parts[1], 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

export function signToken(
  payload: { username: string },
  secret: string,
  ttlSeconds = 7 * 24 * 60 * 60,
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  const signature = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

export function verifyToken(
  token: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): { username: string } | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  let decodedHeader: { alg?: string };
  let decodedBody: { username?: unknown; exp?: unknown };
  try {
    decodedHeader = JSON.parse(Buffer.from(header, "base64url").toString("utf-8"));
    decodedBody = JSON.parse(Buffer.from(body, "base64url").toString("utf-8"));
  } catch {
    return null;
  }
  if (decodedHeader.alg !== "HS256") return null;
  const expected = crypto.createHmac("sha256", secret).update(`${header}.${body}`).digest("base64url");
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  if (typeof decodedBody.username !== "string" || typeof decodedBody.exp !== "number") return null;
  if (decodedBody.exp <= nowSeconds) return null;
  return { username: decodedBody.username };
}
// d~end(+server_accounts)

function appVisibility(meta: AppMeta): Visibility {
  return meta.visibility === "link" || meta.visibility === "private" ? meta.visibility : "public";
}

// d~start(+server_moderation, :server.moderation)
const CURATOR = "monarchwadia";

export function isCurator(user: { username: string } | null): boolean {
  return user?.username === CURATOR;
}

function isListed(app: AppMeta): boolean {
  return Boolean(app.owner) && appVisibility(app) === "public" && !app.hidden;
}

function canSeeApp(app: AppMeta, user: { username: string } | null): boolean {
  if (appVisibility(app) === "private" && user?.username !== app.owner) return false;
  if (app.hidden && user?.username !== app.owner) return false;
  return true;
}

function needsAccessToken(app: AppMeta): boolean {
  return appVisibility(app) === "private" || Boolean(app.hidden);
}

function hideControl(user: { username: string } | null, hidden: boolean): string {
  return isCurator(user) && !hidden
    ? `<button id="hide-app" class="hide-app" type="button" title="Hide from the arcade">Hide</button>`
    : "";
}

function hiddenNotice(hidden: boolean): string {
  return hidden ? `<p class="hidden-note">This app is hidden from the arcade. Only you can see it.</p>` : "";
}

function curatorHideScript(): string {
  return `const hideButton = document.getElementById("hide-app");
if (hideButton) hideButton.addEventListener("click", async () => {
  if (!window.confirm("Hide this app from the arcade? Its owner will still see it, and visitors will not.")) return;
  try {
    const response = await fetch("/api/apps/" + id + "/hide", { method: "POST" });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Could not hide this app.");
    window.location.href = "/";
  } catch (error) {
    window.alert(String(error && error.message ? error.message : error));
  }
});
`;
}
// d~end(+server_moderation)

// d~start(+server_claps_helper, :server.claps)
function clapControl(user: { username: string } | null, count: number, clapped: boolean): string {
  const shown = count > 0 ? ` · <span id="clap-count">${count}</span>` : "";
  if (!user) return count > 0 ? `<span class="clap-count">👏 <span id="clap-count">${count}</span></span>` : "";
  return `<button id="clap" class="clap" type="button" aria-pressed="${clapped}">👏 Nice${shown}</button>`;
}

function clapScript(): string {
  return `const clapButton = document.getElementById("clap");
if (clapButton) clapButton.addEventListener("click", async () => {
  try {
    const response = await fetch("/api/apps/" + id + "/clap", { method: "POST" });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Could not record that clap.");
    const data = await response.json();
    clapButton.setAttribute("aria-pressed", String(Boolean(data.clapped)));
    clapButton.replaceChildren(document.createTextNode("👏 Nice"));
    if (data.count > 0) {
      const count = document.createElement("span");
      count.id = "clap-count";
      count.textContent = String(data.count);
      clapButton.append(" · ", count);
    }
  } catch (error) {
    window.alert(String(error && error.message ? error.message : error));
  }
});
`;
}
// d~end(+server_claps_helper)

type ServerOptions = {
  dataDir: string;
  siteHost: string;
  appDomain: string;
  secret: string;
  secureCookies?: boolean;
  scheme?: string;
  publicPort?: number;
};

function readBody(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error("Request body is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff", ...headers });
  res.end(JSON.stringify(value));
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of String(header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    out[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

// d~start(+server_publish, :server.publish)
type EggContents = { name: string; manifestId: string; card?: AppCard; appEntries: ReturnType<typeof unpackArchive> };
const MANIFEST_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;

function unpackEgg(egg: Buffer): EggContents {
  const entries = unpackArchive(egg);
  const manifestEntry = entries.find((entry) => entry.path === "manifest.json" && entry.type === "file");
  if (!manifestEntry) throw new Error("That egg has no manifest.json.");
  let manifest: { id?: unknown; name?: unknown; card?: unknown };
  try {
    manifest = JSON.parse(manifestEntry.data.toString("utf-8"));
  } catch {
    throw new Error("That egg's manifest.json is not valid JSON.");
  }
  if (!manifest || typeof manifest.name !== "string" || manifest.name.trim().length === 0) {
    throw new Error("That egg's manifest.json has no name.");
  }
  if (typeof manifest.id !== "string" || !MANIFEST_ID.test(manifest.id)) {
    throw new Error("That egg's manifest.json needs an id of lowercase letters, digits, and hyphens, up to 48 characters.");
  }
  const name = manifest.name.trim();
  const manifestId = manifest.id;
  let card: AppCard | undefined;
  if (manifest.card !== undefined) {
    if (typeof manifest.card !== "object" || manifest.card === null || Array.isArray(manifest.card)) {
      throw new Error("That egg's card is invalid.");
    }
    const normalized = normalizeCardPatch(manifest.card as Partial<AppCard>);
    if (normalized.error) throw new Error(`That egg's card is invalid: ${normalized.error}`);
    card = resolveCard({ name, card: normalized.card });
  }
  const contract = entries.find((entry) => entry.path === "app/homestead.json" && entry.type === "file");
  if (!contract) throw new Error("That egg has no app/homestead.json.");
  return { name, manifestId, ...(card ? { card } : {}), appEntries: entries.filter((entry) => entry.path.startsWith("app/")) };
}

function writeAppEntries(base: string, appEntries: EggContents["appEntries"]): void {
  fs.mkdirSync(base, { recursive: true });
  for (const entry of appEntries) {
    const relative = entry.path.slice(4);
    if (entry.path.endsWith("/")) {
      fs.mkdirSync(path.join(base, relative), { recursive: true });
      continue;
    }
    const target = path.normalize(path.join(base, relative));
    if (target !== base && !target.startsWith(base + path.sep)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, entry.data);
  }
}

function replaceAppDir(appDirBase: string, appEntries: EggContents["appEntries"]): void {
  const temp = `${appDirBase}.tmp-${process.pid}-${Date.now()}-${crypto.randomUUID()}`;
  fs.rmSync(temp, { recursive: true, force: true });
  try {
    writeAppEntries(temp, appEntries);
    fs.rmSync(appDirBase, { recursive: true, force: true });
    fs.renameSync(temp, appDirBase);
  } catch (error) {
    fs.rmSync(temp, { recursive: true, force: true });
    throw error;
  }
}

function publishApp(
  appsRoot: string,
  store: Store,
  owner: string,
  egg: Buffer,
  visibility: Visibility = "public",
): { id: string; name: string; manifestId: string; updated: boolean; visibility: Visibility } {
  const contents = unpackEgg(egg);
  const existing = store.getAppByAddress(owner, contents.manifestId);
  if (existing) {
    replaceAppDir(path.join(appsRoot, existing.id, "app"), contents.appEntries);
    store.putApp({
      ...existing,
      name: contents.name,
      card: contents.card,
    });
    return { id: existing.id, name: contents.name, manifestId: contents.manifestId, updated: true, visibility: appVisibility(existing) };
  }
  const id = uniqueId(appsRoot, slugify(contents.manifestId));
  const base = path.join(appsRoot, id, "app");
  replaceAppDir(base, contents.appEntries);
  store.putApp({
    id,
    name: contents.name,
    manifestId: contents.manifestId,
    owner,
    createdAt: new Date().toISOString(),
    visibility,
    ...(contents.card ? { card: contents.card } : {}),
  });
  return { id, name: contents.name, manifestId: contents.manifestId, updated: false, visibility };
}
// d~end(+server_publish)

type Release = { version: string; tag: string; publishedAt: string; assets: Array<{ name: string; label: string; url: string }> };

export function mapReleases(raw: unknown): Release[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const tag = typeof item.tag_name === "string" ? item.tag_name : "";
      const version = tag.replace(/^v/, "");
      const assets = Array.isArray(item.assets)
        ? item.assets
            .filter((asset): asset is Record<string, unknown> => Boolean(asset && typeof asset === "object"))
            .flatMap((asset) => {
              const name = typeof asset.name === "string" ? asset.name : "";
              const url = typeof asset.browser_download_url === "string" ? asset.browser_download_url : "";
              if (!name || !url || /\.(blockmap|yml|yaml)$/i.test(name)) return [];
              const label = name.endsWith(".exe") ? "Windows installer" : name.endsWith(".dmg") ? "macOS" : name.endsWith(".AppImage") ? "Linux AppImage" : name;
              return [{ name, label, url }];
            })
        : [];
      return {
        version,
        tag,
        publishedAt: typeof item.published_at === "string" ? item.published_at : "",
        assets,
      };
    })
    .filter((release) => release.version && release.assets.length > 0);
}

async function fetchReleases(): Promise<Release[]> {
  if (releasesCache && Date.now() - releasesCache.at < 5 * 60 * 1000) return releasesCache.data as Release[];
  const response = await fetch(RELEASES_URL, { headers: { accept: "application/vnd.github+json", "user-agent": "homestead-server" }, signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`GitHub releases returned ${response.status}.`);
  const data = mapReleases(await response.json());
  releasesCache = { at: Date.now(), data };
  return data;
}

function appCsp(html: string | undefined, origins: string[] = []): string {
  const base = cspWithInlineScripts(cspWithOrigins(WEB_APP_CSP, origins), html ?? "");
  return base;
}

function signAccessToken(id: string, secret: string): string {
  const payload = Buffer.from(JSON.stringify({ id, kind: "access", exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function verifyAccessToken(token: string, secret: string, id: string): boolean {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as { id?: unknown; kind?: unknown; exp?: unknown };
    return data.id === id && data.kind === "access" && typeof data.exp === "number" && data.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function signConnectToken(id: string, origins: string[], secret: string): string {
  const payload = Buffer.from(JSON.stringify({ id, origins, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function verifyConnectToken(token: string, secret: string, id: string): string[] {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return [];
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return [];
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8")) as { id?: unknown; origins?: unknown; exp?: unknown };
    if (data.id !== id) return [];
    if (typeof data.exp !== "number" || data.exp <= Math.floor(Date.now() / 1000)) return [];
    if (!Array.isArray(data.origins) || !data.origins.every((origin) => typeof origin === "string")) return [];
    return data.origins;
  } catch {
    return [];
  }
}

// d~start(+server_serving, :server.serving,
// d~      :server.homepage,
// d~      :server.accounts)
export function createServer(options: ServerOptions): http.Server {
  const { dataDir, siteHost, appDomain, secret } = options;
  const secure = options.secureCookies === true;
  const scheme = options.scheme ?? "http";
  const portSuffix = options.publicPort ? `:${options.publicPort}` : "";
  const siteOrigin = `${scheme}://${siteHost}${portSuffix}`;
  const appsRoot = path.join(dataDir, "apps");
  fs.mkdirSync(dataDir, { recursive: true });
  const store = openDatabase(dataDir);

  function appOrigin(id: string): string {
    return `${scheme}://${id}.${appDomain}${portSuffix}`;
  }

  function appContract(id: string): unknown {
    try {
      return JSON.parse(fs.readFileSync(path.join(appsRoot, id, "app", "homestead.json"), "utf-8"));
    } catch {
      return null;
    }
  }

  function appDescription(contract: unknown): string {
    if (!contract || typeof contract !== "object") return "";
    const value = (contract as { description?: unknown }).description;
    return typeof value === "string" ? value.trim().slice(0, 240) : "";
  }

  // d~start(+server_published_egg_pack, :server.app_egg, :manage-apps.edit_app)
  function packPublishedEgg(meta: AppMeta): Buffer | null {
    const appDir = path.join(appsRoot, meta.id, "app");
    if (!fs.existsSync(appDir)) return null;
    const entries: ArchiveEntry[] = [
      {
        path: "manifest.json",
        type: "file",
        data: Buffer.from(
          `${JSON.stringify({ id: meta.manifestId, name: meta.name, ...(meta.card ? { card: meta.card } : {}) }, null, 2)}\n`,
        ),
      },
    ];
    const walk = (dir: string, relative: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        const full = path.join(dir, entry.name);
        const rel = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          entries.push({ path: `app/${rel}/`, type: "dir", data: Buffer.alloc(0) });
          walk(full, rel);
        } else if (entry.isFile()) {
          entries.push({ path: `app/${rel}`, type: "file", data: fs.readFileSync(full) });
        }
      }
    };
    walk(appDir, "");
    return packArchive(entries);
  }
  // d~end(+server_published_egg_pack)

  const temporaryGrants = new Map<string, { capabilities: Capability[]; expiresAt: number }>();
  const TEMPORARY_TTL_MS = 60 * 60 * 1000;
  const temporaryKey = (username: string, id: string) => `${username}:${id}`;
  const temporaryFor = (username: string, id: string) => {
    const key = temporaryKey(username, id);
    const entry = temporaryGrants.get(key);
    if (!entry) return [];
    if (entry.expiresAt <= Date.now()) {
      temporaryGrants.delete(key);
      return [];
    }
    return entry.capabilities;
  };
  const setTemporary = (username: string, id: string, list: Capability[]) => {
    const key = temporaryKey(username, id);
    if (list.length) temporaryGrants.set(key, { capabilities: list, expiresAt: Date.now() + TEMPORARY_TTL_MS });
    else temporaryGrants.delete(key);
  };

  function session(req: http.IncomingMessage): { username: string } | null {
    const auth = String(req.headers.authorization ?? "");
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : parseCookies(req.headers.cookie).sid;
    return token ? verifyToken(token, secret) : null;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const host = String(req.headers.host ?? "").split(":")[0];
      const url = new URL(req.url ?? "/", `http://${host || "localhost"}`);
      const method = req.method ?? "GET";

      const siteNotFound = () => {
        res.writeHead(404, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; frame-ancestors 'self'",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(siteErrorPage(session(req)));
      };


      if (appDomain && host.endsWith(`.${appDomain}`)) {
        const id = host.slice(0, -(appDomain.length + 1));
        if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || method !== "GET") return sendJson(res, 404, { error: "Not found." });
        const originMeta = store.getApp(id);
        if (!originMeta) return sendJson(res, 404, { error: "Not found." });
        const isPrivateOrigin = needsAccessToken(originMeta);
        let privateCookie = "";
        if (isPrivateOrigin) {
          const supplied = url.searchParams.get("__access") ?? parseCookies(req.headers.cookie).__access ?? "";
          if (!verifyAccessToken(supplied, secret, id)) return sendJson(res, 404, { error: "Not found." });
          if (url.searchParams.has("__access")) {
            privateCookie = `__access=${supplied}; HttpOnly; SameSite=None; Path=/${secure ? "; Secure" : ""}`;
          }
        }
        const privateHeaders = privateCookie ? { "Set-Cookie": privateCookie } : {};
        if (url.pathname === "/__guard.js") {
          const guard = fs.readFileSync(path.join(import.meta.dirname, "..", "player", "guard.js"));
          res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "X-Content-Type-Options": "nosniff" });
          res.end(guard);
          return;
        }
        if (url.pathname === "/__sdk.js") {
          const sdk = fs.readFileSync(path.join(import.meta.dirname, "..", "sdk", "sdk.js"));
          res.writeHead(200, {
            "Content-Type": "text/javascript; charset=utf-8",
            "Content-Security-Policy": appCsp(undefined),
            "X-Content-Type-Options": "nosniff",
            ...privateHeaders,
          });
          res.end(sdk);
          return;
        }
        const base = path.join(appsRoot, id, "app");
        let relative = decodeURIComponent(url.pathname);
        if (relative.endsWith("/")) relative += "index.html";
        const target = path.normalize(path.join(base, relative));
        if (target !== base && !target.startsWith(base + path.sep)) return sendJson(res, 404, { error: "Not found." });
        let data: Buffer;
        try {
          data = fs.readFileSync(target);
        } catch {
          return sendJson(res, 404, { error: "Not found." });
        }
        const type = TYPES[path.extname(target).toLowerCase()] ?? "application/octet-stream";
        let html: string | undefined;
        let body = data;
        if (type.startsWith("text/html")) {
          html = data.toString("utf-8").replaceAll("homestead://sdk/sdk.js", "/__sdk.js");
          const tag = '<script src="/__guard.js"></script>';
          if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (head) => head + tag);
          else html = tag + html;
          body = Buffer.from(html);
        }
        const token = url.searchParams.get("__connect");
        const origins = token ? verifyConnectToken(token, secret, id) : [];
        const csp = appCsp(html, origins);
        res.writeHead(200, {
          "Content-Type": type,
          "Content-Security-Policy": csp,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
          ...privateHeaders,
        });
        res.end(body);
        return;
      }

      const cookieHeader = (token: string) =>
        `sid=${token}; HttpOnly; SameSite=Lax; Path=/${secure ? "; Secure" : ""}`;
      const clearCookieHeader = () =>
        `sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? "; Secure" : ""}`;

      if (method === "POST" && url.pathname === "/signout") {
        res.writeHead(303, { Location: "/", "Set-Cookie": clearCookieHeader() });
        res.end();
        return;
      }

      if (method === "GET" && url.pathname === "/api/explore") {
        const list = store.listApps();
        return sendJson(
          res,
          200,
          list
            .filter(isListed)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
            .map((app) => ({
              id: app.id,
              name: app.name,
              owner: app.owner,
              url: `${siteOrigin}/${app.owner}/${app.manifestId}`,
              card: resolveCard(app),
              description: appDescription(appContract(app.id)),
            })),
        );
      }

      if (method === "GET" && url.pathname === "/api/releases") {
        try {
          return sendJson(res, 200, { releases: await fetchReleases() });
        } catch (error) {
          return sendJson(res, 200, { releases: [], error: String((error as { message?: string })?.message || error) });
        }
      }

      // d~start(+server_download_route, :server.releases)
      if (method === "GET" && url.pathname.startsWith("/api/download/")) {
        const file = INSTALLERS.get(url.pathname.slice("/api/download/".length));
        if (!file) return sendJson(res, 404, { error: "Unknown platform. Use windows, mac, or linux." });
        res.writeHead(302, { Location: `https://github.com/${RELEASES_REPO}/releases/latest/download/${file}` });
        res.end();
        return;
      }
      // d~end(+server_download_route)

      if (method === "POST" && url.pathname === "/api/signup") {
        const body = JSON.parse((await readBody(req)).toString("utf-8") || "{}") as { username?: unknown; password?: unknown };
        if (!isValidUsername(body.username)) {
          return sendJson(res, 400, { error: "Username must be 3-32 lowercase letters, digits, or _, and not a reserved word." });
        }
        if (typeof body.password !== "string" || body.password.length < PASSWORD_MIN) {
          return sendJson(res, 400, { error: `Password must be at least ${PASSWORD_MIN} characters.` });
        }
        if (store.getUserHash(body.username)) return sendJson(res, 409, { error: "That username is taken." });
        store.putUser(body.username, hashPassword(body.password));
        const token = signToken({ username: body.username }, secret);
        return sendJson(res, 201, { username: body.username, token }, { "Set-Cookie": cookieHeader(token) });
      }

      if (method === "POST" && url.pathname === "/api/login") {
        const body = JSON.parse((await readBody(req)).toString("utf-8") || "{}") as { username?: unknown; password?: unknown };
        const storedHash = typeof body.username === "string" ? store.getUserHash(body.username) : undefined;
        if (typeof body.username !== "string" || typeof body.password !== "string" || !storedHash || !verifyPassword(body.password, storedHash)) {
          return sendJson(res, 401, { error: "Wrong username or password." });
        }
        const token = signToken({ username: body.username }, secret);
        return sendJson(res, 200, { username: body.username, token }, { "Set-Cookie": cookieHeader(token) });
      }

      if (method === "GET" && url.pathname === "/api/me") {
        const user = session(req);
        if (!user) return sendJson(res, 401, { error: "Sign in first." });
        return sendJson(res, 200, { username: user.username });
      }

      if (method === "GET" && url.pathname === "/api/apps") {
        const user = session(req);
        if (!user) return sendJson(res, 401, { error: "Sign in first." });
        const list = store.listApps();
        return sendJson(
          res,
          200,
          list
            .filter((app) => app.owner === user.username)
            .map((app) => ({
              id: app.id,
              name: app.name,
              url: `${siteOrigin}/${app.owner}/${app.manifestId}`,
              card: resolveCard(app),
              description: appDescription(appContract(app.id)),
              visibility: appVisibility(app),
              claps: store.clapCount(app.id),
              ...(app.hidden ? { hidden: true } : {}),
            })),
        );
      }

      if (method === "POST" && url.pathname === "/api/apps") {
        const user = session(req);
        if (!user) return sendJson(res, 401, { error: "Sign in first." });
        const egg = await readBody(req);
        const mode = url.searchParams.get("visibility") ?? "public";
        if (mode !== "public" && mode !== "link" && mode !== "private") {
          return sendJson(res, 400, { error: "Visibility must be public, link, or private." });
        }
        try {
          const published = publishApp(appsRoot, store, user.username, egg, mode);
          return sendJson(res, published.updated ? 200 : 201, {
            id: published.id,
            name: published.name,
            url: `${siteOrigin}/${user.username}/${published.manifestId}`,
            visibility: published.visibility,
            ...(published.updated ? { updated: true } : {}),
          });
        } catch (error) {
          return sendJson(res, 400, { error: String((error as { message?: string })?.message || error) });
        }
      }

      const updateMatch = /^\/api\/apps\/([a-z0-9][a-z0-9-]*)$/.exec(url.pathname);
      // d~start(+server_claps_route, :server.claps)
      const clapMatch = /^\/api\/apps\/([a-z0-9][a-z0-9-]*)\/clap$/.exec(url.pathname);
      if (method === "POST" && clapMatch) {
        const user = session(req);
        if (!user) return sendJson(res, 401, { error: "Sign in first." });
        const id = clapMatch[1];
        const app = store.getApp(id);
        if (!app || !canSeeApp(app, user)) return sendJson(res, 404, { error: "Unknown application." });
        return sendJson(res, 200, store.toggleClap(id, user.username));
      }
      // d~end(+server_claps_route)

      // d~start(+server_moderation_route, :server.moderation)
      const hideMatch = /^\/api\/apps\/([a-z0-9][a-z0-9-]*)\/hide$/.exec(url.pathname);
      if (method === "POST" && hideMatch) {
        const user = session(req);
        if (!user) return sendJson(res, 401, { error: "Sign in first." });
        if (!isCurator(user)) return sendJson(res, 403, { error: "Only the curator can hide apps." });
        const id = hideMatch[1];
        if (!store.getApp(id)) return sendJson(res, 404, { error: "Unknown application." });
        store.hideApp(id);
        return sendJson(res, 200, { ok: true, hidden: true });
      }
      // d~end(+server_moderation_route)

      // d~start(+server_delete, :server.delete)
      if (method === "DELETE" && updateMatch) {
        const user = session(req);
        if (!user) return sendJson(res, 401, { error: "Sign in first." });
        const id = updateMatch[1];
        const existing = store.getApp(id);
        if (!existing || existing.owner !== user.username) {
          return sendJson(res, 404, { error: "Unknown application." });
        }
        store.deleteApp(id);
        fs.rmSync(path.join(appsRoot, id), { recursive: true, force: true });
        for (const key of temporaryGrants.keys()) {
          if (key.endsWith(`:${id}`)) temporaryGrants.delete(key);
        }
        return sendJson(res, 200, { ok: true });
      }
      // d~end(+server_delete)

      const capMatch = /^\/api\/apps\/([a-z0-9][a-z0-9-]*)\/capabilities$/.exec(url.pathname);
      if ((method === "GET" || method === "POST") && capMatch) {
        const user = session(req);
        if (!user) return sendJson(res, 401, { error: "Sign in first." });
        const id = capMatch[1];
        if (!store.getApp(id)) return sendJson(res, 404, { error: "Unknown application." });
        const capRecord = store.getCapabilities(user.username, id);
        const capStore = {
          granted: [...new Set(capRecord.granted.filter(isCapability))],
          denied: [...new Set(capRecord.denied.filter(isCapability))],
        };
        if (method === "POST") {
          const body = JSON.parse((await readBody(req)).toString("utf-8") || "{}") as { capability?: unknown; action?: unknown };
          if (!isCapability(body.capability)) return sendJson(res, 400, { error: "Unknown capability." });
          if (body.action !== "grant" && body.action !== "grant-once" && body.action !== "deny" && body.action !== "revoke" && body.action !== "reset") {
            return sendJson(res, 400, { error: "Unknown capability action." });
          }
          const capability = body.capability;
          const temporary = temporaryFor(user.username, id);
          if (body.action === "reset") {
            capStore.granted = capStore.granted.filter((item) => item !== capability);
            capStore.denied = capStore.denied.filter((item) => item !== capability);
            setTemporary(user.username, id, temporary.filter((item) => item !== capability));
          } else if (body.action === "grant-once") {
            capStore.denied = capStore.denied.filter((item) => item !== capability);
            if (!temporary.includes(capability)) temporary.push(capability);
            setTemporary(user.username, id, temporary);
            store.putCapabilities(user.username, id, capStore);
          } else if (body.action === "deny" || body.action === "revoke") {
            capStore.granted = capStore.granted.filter((item) => item !== capability);
            setTemporary(user.username, id, temporary.filter((item) => item !== capability));
            if (!capStore.denied.includes(capability)) capStore.denied.push(capability);
            store.putCapabilities(user.username, id, capStore);
          } else {
            capStore.denied = capStore.denied.filter((item) => item !== capability);
            setTemporary(user.username, id, temporary.filter((item) => item !== capability));
            if (!capStore.granted.includes(capability)) capStore.granted.push(capability);
            store.putCapabilities(user.username, id, capStore);
          }
          store.putCapabilities(user.username, id, capStore);
        }
        const contract = appContract(id);
        return sendJson(res, 200, {
          rows: permissionRows(declaredCapabilities(contract), capStore.granted, capStore.denied, temporaryFor(user.username, id)),
          origins: connectOrigins(contract),
          description: appDescription(contract),
        });
      }

      const connectTokenMatch = /^\/api\/apps\/([a-z0-9][a-z0-9-]*)\/connect-token$/.exec(url.pathname);
      if (method === "POST" && connectTokenMatch) {
        if (String(req.headers["x-homestead-connect"] ?? "") !== "1") {
          return sendJson(res, 403, { error: "Connect consent is required." });
        }
        const id = connectTokenMatch[1];
        if (!store.getApp(id)) return sendJson(res, 404, { error: "Unknown application." });
        const origins = connectOrigins(appContract(id));
        return sendJson(res, 200, { token: origins.length ? signConnectToken(id, origins, secret) : "" });
      }
      const stateMatch = /^\/api\/apps\/([a-z0-9][a-z0-9-]*)\/state$/.exec(url.pathname);
      if ((method === "GET" || method === "PUT") && stateMatch) {
        const user = session(req);
        if (!user) return sendJson(res, 401, { error: "Sign in first." });
        const id = stateMatch[1];
        if (!store.getApp(id)) return sendJson(res, 404, { error: "Unknown application." });
        if (method === "GET") {
          return sendJson(res, 200, { state: store.getState(user.username, id) });
        }
        const body = JSON.parse((await readBody(req)).toString("utf-8") || "{}") as { state?: unknown };
        if (!body || typeof body.state !== "object" || Array.isArray(body.state) || body.state === null) {
          return sendJson(res, 400, { error: "State must be an object." });
        }
        const state = body.state as Record<string, unknown>;
        store.putState(user.username, id, state);
        return sendJson(res, 200, { state });
      }
      // d~start(+server_published_egg_route, :server.app_egg, :manage-apps.edit_app)
      const eggMatch = /^\/([a-zA-Z0-9_-]{3,32})\/([a-z0-9][a-z0-9-]{0,47})\/egg$/.exec(url.pathname);
      if (method === "GET" && eggMatch && !RESERVED_USERNAMES.has(eggMatch[1])) {
        const appMeta = store.getAppByAddress(eggMatch[1], eggMatch[2]);
        if (!appMeta) return sendJson(res, 404, { error: "Not found." });
        const viewer = session(req);
        const access = url.searchParams.get("__access") ?? "";
        const allowed = canSeeApp(appMeta, viewer) || (needsAccessToken(appMeta) && verifyAccessToken(access, secret, appMeta.id));
        const egg = allowed ? packPublishedEgg(appMeta) : null;
        if (!egg) return sendJson(res, 404, { error: "Not found." });
        res.writeHead(200, {
          "Content-Type": "application/octet-stream",
          "Content-Disposition": `attachment; filename="${appMeta.manifestId}.egg"`,
          "Content-Length": String(egg.length),
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store",
        });
        res.end(egg);
        return;
      }
      // d~end(+server_published_egg_route)

      const appMatch = /^\/a\/([a-z0-9][a-z0-9-]*)$/.exec(url.pathname);
      const addressMatch = /^\/([a-zA-Z0-9_-]{3,32})\/([a-z0-9][a-z0-9-]{0,47})$/.exec(url.pathname);
      if (method === "GET" && (appMatch || (addressMatch && !RESERVED_USERNAMES.has(addressMatch[1])))) {
        const userForApp = session(req);
        let appMeta: AppMeta | undefined;
        if (appMatch) {
          appMeta = store.getApp(appMatch[1]);
          if (!appMeta || !canSeeApp(appMeta, userForApp)) return siteNotFound();
          res.writeHead(302, { Location: `/${appMeta.owner}/${appMeta.manifestId}` });
          res.end();
          return;
        }
        appMeta = store.getAppByAddress(addressMatch![1], addressMatch![2]);
        if (!appMeta || !canSeeApp(appMeta, userForApp)) return siteNotFound();
        const id = appMeta.id;
        // d~start(+server_app_page, :server.homepage_state, :server.makers, :server.posts, :server.claps,
        // d~      :server.app_egg, :manage-apps.edit_app)
        const origin = appOrigin(id);
        const frame = `<iframe id="app" class="frame" sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock" allowfullscreen allow="display-capture; microphone" style="flex:1;min-height:0;width:100%;border:0"></iframe>`;
        const accessQuery = needsAccessToken(appMeta) ? `?__access=${encodeURIComponent(signAccessToken(id, secret))}` : "";
        const eggUrl = `${siteOrigin}/${encodeURIComponent(appMeta.owner)}/${encodeURIComponent(appMeta.manifestId)}/egg${accessQuery}`;
        const openInHomestead = `homestead://import?url=${encodeURIComponent(eggUrl)}`;
        const clapCount = store.clapCount(id);
        const clapped = userForApp ? store.hasClapped(id, userForApp.username) : false;
        const rawCapabilities = userForApp ? store.getCapabilities(userForApp.username, id) : { granted: [], denied: [] };
        const capStore = {
          granted: [...new Set(rawCapabilities.granted.filter(isCapability))],
          denied: [...new Set(rawCapabilities.denied.filter(isCapability))],
        };
        const tempForApp = userForApp ? temporaryFor(userForApp.username, id) : [];
        const contractForApp = appContract(id);
        const grantedOrigins = capStore.granted.includes("connect") || tempForApp.includes("connect") ? connectOrigins(contractForApp) : [];
        const connectQuery = grantedOrigins.length ? `?__connect=${encodeURIComponent(signConnectToken(id, grantedOrigins, secret))}` : "";
        const appOrigins = connectOrigins(contractForApp);
        const signedIn = userForApp;
        const anonRows = signedIn ? [] : permissionRows(declaredCapabilities(contractForApp), [], []);
        const appScript = `<script type="module">
import { createPlayer } from "/player.js";
const id = ${JSON.stringify(id)};
const appName = ${JSON.stringify(appMeta.name)};
const anonymous = ${!signedIn};
const anonRows = ${JSON.stringify(anonRows)};
const anonGrants = new Set();
const anonDenied = new Set();
const origin = ${JSON.stringify(origin)};
let connectQuery = ${JSON.stringify(connectQuery)};
const accessQuery = ${JSON.stringify(accessQuery)};
const connectOrigins = ${JSON.stringify(appOrigins)};
const capabilityPhrases = {"capture.screen":"record your screen","capture.mic":"use your microphone","capture.audio.system":"hear your computer's audio","storage.persist":"keep saved files",connect:"use other websites"};
const actionsMenu = document.getElementById("app-actions");
actionsMenu?.addEventListener("click", (event) => {
  if (event.target.closest("button")) actionsMenu.open = false;
});
const editDialog = document.getElementById("edit-dialog");
document.getElementById("edit-this-app")?.addEventListener("click", () => { if (editDialog && !editDialog.open) editDialog.showModal(); });
document.getElementById("edit-close")?.addEventListener("click", () => editDialog?.close());
document.getElementById("copy-edit-url")?.addEventListener("click", async () => {
  const button = document.getElementById("copy-edit-url");
  try { await navigator.clipboard.writeText(${JSON.stringify(eggUrl)}); if (button) button.textContent = "Copied!"; }
  catch { if (button) button.textContent = "Copy failed"; }
});
${curatorHideScript()}${clapScript()}let permissionQueue = Promise.resolve();
const tabKey = "homestead:progress:" + id;
function readTabState() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(tabKey) || "null");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch { return {}; }
}
function clearTabState() { try { sessionStorage.removeItem(tabKey); } catch {} }
let state = {};
if (anonymous) {
  state = readTabState();
  if (Object.keys(state).length) document.getElementById("progress-notice").hidden = false;
} else {
  try {
    const response = await fetch("/api/apps/" + id + "/state");
    if (response.ok) {
      const saved = (await response.json()).state;
      state = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
      if (Object.keys(state).length === 0) {
        const tab = readTabState();
        if (Object.keys(tab).length) {
          state = tab;
          await fetch("/api/apps/" + id + "/state", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ state }) }).catch(() => {});
        }
      }
      clearTabState();
    }
  } catch {}
}
function askPermission(row, origins) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);display:grid;place-items:center;z-index:20;font-family:system-ui,sans-serif";
    const sheet = document.createElement("div");
    sheet.style.cssText = "width:min(430px,90vw);box-sizing:border-box;padding:1.25rem 1.5rem;border-radius:16px;background:#161b22;color:#e6edf3;box-shadow:0 20px 60px rgba(0,0,0,.45)";
    const heading = document.createElement("h2");
    heading.textContent = "Allow this app?";
    heading.style.cssText = "margin:0 0 1rem;font-size:1.1rem";
    const line = document.createElement("p");
    line.textContent = appName + " wants to " + (capabilityPhrases[row.name] || row.label.toLowerCase()) + ".";
    line.style.cssText = "margin:0 0 .5rem;color:#9da7b3;font-size:.9rem";
    const detail = document.createElement("p");
    detail.textContent = row.description;
    detail.style.cssText = "margin:0 0 .5rem;color:#9da7b3;font-size:.9rem";
    const rowEl = document.createElement("div");
    rowEl.style.cssText = "display:flex;flex-wrap:wrap;gap:.5rem;justify-content:flex-end;margin-top:1rem";
    const button = (label, value, primary) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText = "border:0;border-radius:8px;padding:.5rem .9rem;background:" + (primary ? "#238636" : "#21262d") + ";color:#e6edf3;cursor:pointer;font:inherit";
      b.addEventListener("click", () => finish(value));
      return b;
    };
    const denyOnce = button(anonymous ? "Deny for this visit" : "Deny once", "deny", false);
    const denyForever = anonymous ? null : button("Never allow", "deny-forever", false);
    const allowOnce = button(anonymous ? "Allow for this visit" : "Allow once", "allow-once", false);
    const allow = anonymous ? null : button("Always allow", "allow", true);
    const finish = (value) => { overlay.remove(); resolve(value); };
    sheet.append(heading, line, detail);
    if (anonymous) {
      const why = document.createElement("p");
      why.textContent = "You're visiting without an account. We can't save permissions or tie them to you, so this choice applies only to this visit. Sign in to remember and enforce it.";
      why.style.cssText = "margin:0 0 .5rem;color:#f0b72f;font-size:.85rem";
      sheet.append(why);
    }
    if (row.name === "connect" && origins && origins.length) {
      const list = document.createElement("ul");
      list.style.cssText = "margin:.5rem 0 0;padding-left:1.25rem;color:#9da7b3;font-size:.85rem";
      for (const origin of origins) {
        const item = document.createElement("li");
        item.textContent = origin;
        list.append(item);
      }
      sheet.append(list);
    }
    rowEl.append(...[denyOnce, denyForever, allowOnce, allow].filter(Boolean));
    sheet.append(rowEl);
    overlay.append(sheet);
    document.body.append(overlay);
  });
}
function openPermissions() {
  if (anonymous) return;
  const overlay = document.createElement("div");
  overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);display:grid;place-items:center;z-index:20;font-family:system-ui,sans-serif";
  const sheet = document.createElement("div");
  sheet.style.cssText = "width:min(520px,92vw);max-height:80vh;overflow:auto;box-sizing:border-box;padding:1.25rem 1.5rem;border-radius:16px;background:#161b22;color:#e6edf3;box-shadow:0 20px 60px rgba(0,0,0,.45)";
  const heading = document.createElement("h2");
  heading.textContent = "Permissions — " + appName;
  heading.style.cssText = "margin:0 0 1rem;font-size:1.1rem";
  const list = document.createElement("div");
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "Close";
  close.style.cssText = "border:0;border-radius:8px;padding:.5rem .9rem;background:#21262d;color:#e6edf3;cursor:pointer;font:inherit;margin-top:1rem";
  close.addEventListener("click", () => overlay.remove());
  overlay.addEventListener("click", (event) => { if (event.target === overlay) overlay.remove(); });
  const render = async () => {
    const data = await fetch("/api/apps/" + id + "/capabilities").then((r) => r.json());
    list.replaceChildren();
    if (!(data.rows || []).length) {
      const empty = document.createElement("p");
      empty.textContent = "This app has not asked for any permissions.";
      empty.style.color = "#9da7b3";
      list.append(empty);
      return;
    }
    for (const row of data.rows) {
      const item = document.createElement("div");
      item.style.cssText = "display:flex;gap:.75rem;align-items:flex-start;padding:.75rem 0;border-bottom:1px solid #30363d";
      const icon = document.createElement("span");
      icon.textContent = row.icon;
      const text = document.createElement("div");
      text.style.flex = "1";
      const title = document.createElement("strong");
      title.textContent = row.label;
      const desc = document.createElement("p");
      desc.textContent = row.description;
      desc.style.cssText = "margin:.25rem 0;color:#9da7b3;font-size:.9rem";
      text.append(title, desc);
      if (row.name === "connect" && data.origins && data.origins.length) {
        const origins = document.createElement("ul");
        origins.style.cssText = "margin:.35rem 0 0;padding-left:1.25rem;color:#9da7b3;font-size:.85rem";
        for (const origin of data.origins) {
          const li = document.createElement("li");
          li.textContent = origin;
          origins.append(li);
        }
        text.append(origins);
      }
      const actions = document.createElement("div");
      const reset = document.createElement("button");
      reset.type = "button";
      reset.textContent = "Reset";
      reset.style.cssText = "border:0;border-radius:8px;padding:.35rem .6rem;background:#21262d;color:#e6edf3;cursor:pointer;font:inherit;font-size:.85rem;margin-left:.25rem";
      reset.addEventListener("click", async () => {
        await fetch("/api/apps/" + id + "/capabilities", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ capability: row.name, action: "reset" }) });
        window.location.reload();
      });
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.textContent = row.granted ? "Allowed" : "Off";
      toggle.style.cssText = "border:0;border-radius:8px;padding:.35rem .6rem;background:" + (row.granted ? "#238636" : "#21262d") + ";color:#e6edf3;cursor:pointer;font:inherit;font-size:.85rem;margin-left:.25rem";
      toggle.addEventListener("click", async () => {
        await fetch("/api/apps/" + id + "/capabilities", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ capability: row.name, action: row.granted ? "revoke" : "grant" }) });
        window.location.reload();
      });
      actions.append(reset, toggle);
      item.append(icon, text, actions);
      list.append(item);
    }
  };
  sheet.append(heading, list, close);
  overlay.append(sheet);
  document.body.append(overlay);
  render().catch((error) => { list.textContent = String(error); });
}
const host = {
  getState: async () => state,
  getCapabilities: async () => ({}),
  setState: (key, value) => {
    state[key] = value;
    if (anonymous) {
      try {
        sessionStorage.setItem(tabKey, JSON.stringify(state));
        document.getElementById("progress-notice").hidden = false;
      } catch {}
    } else {
      fetch("/api/apps/" + id + "/state", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ state }) }).catch(() => {});
    }
  },
  confirm: async (title, content) => ({ ok: window.confirm(title + "\\n\\n" + content) }),
  requestCapability: (name) => {
    const run = async () => {
      const rows = anonymous ? { rows: anonRows } : await fetch("/api/apps/" + id + "/capabilities").then((r) => r.json());
      const row = rows.rows && rows.rows.find((item) => item.name === name);
      if (!row) throw new Error("Unknown or undeclared capability.");
      if (anonymous ? anonGrants.has(name) : row.granted) return "approved";
      if (anonymous ? anonDenied.has(name) : row.denied) return "permanently-denied";
      const decision = await askPermission(row, connectOrigins);
      if (decision === null || decision === "deny") return "denied";
      if (anonymous) {
        if (decision === "allow-once" || decision === "allow") { anonGrants.add(name); return "approved"; }
        anonDenied.add(name);
        return "permanently-denied";
      }
      const action = decision === "allow-once" ? "grant-once" : decision === "allow" ? "grant" : "deny";
      await fetch("/api/apps/" + id + "/capabilities", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ capability: name, action }),
      });
      window.location.reload();
      return action === "deny" ? "permanently-denied" : "approved";
    };
    const result = permissionQueue.then(run);
    permissionQueue = result.catch(() => {});
    return result;
  },
  saveFile: async () => { throw new Error("Saving files is not available here."); },
  onError: (message) => console.error(String(message)),
};
const permissionsButton = document.getElementById("permissions");
if (permissionsButton) permissionsButton.addEventListener("click", openPermissions);
async function start() {
  const data = anonymous ? { rows: anonRows } : await fetch("/api/apps/" + id + "/capabilities").then((r) => r.json());
  const unresolved = (data.rows || []).filter((row) => row.declared && !row.granted && !row.denied);
  let changed = false;
  for (const row of unresolved) {
    const decision = await askPermission(row, connectOrigins);
    if (decision === "allow-once" || decision === "allow" || decision === "deny-forever") {
      if (anonymous) {
        if (decision === "deny-forever") anonDenied.add(row.name);
        else anonGrants.add(row.name);
        if (decision === "allow-once" && row.name === "connect") {
          const token = await fetch("/api/apps/" + id + "/connect-token", { method: "POST", headers: { "x-homestead-connect": "1" } }).then((r) => r.json());
          if (token.token) connectQuery = "?__connect=" + encodeURIComponent(token.token);
        }
      } else {
        const action = decision === "allow-once" ? "grant-once" : decision === "allow" ? "grant" : "deny";
        await fetch("/api/apps/" + id + "/capabilities", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ capability: row.name, action }),
        });
        changed = true;
      }
    } else if (decision === "deny") {
      if (anonymous) anonDenied.add(row.name);
    }
  }
  if (changed) { window.location.reload(); return; }
  const player = createPlayer(document.getElementById("app"), { host, allowSameOrigin: false, app: { id, name: ${JSON.stringify(appMeta.name)} }, appOrigin: origin });
  window.__player = player;
  player.load(origin + "/index.html" + accessQuery + (connectQuery ? (accessQuery ? "&" : "?") + connectQuery.slice(1) : ""));
}
start().catch((error) => console.error(String(error)));
</script>`;
        const script = appScript;
        const user = userForApp;
        const mentionedBy = POSTS.filter((candidate) => candidate.app === `${appMeta.owner}/${appMeta.manifestId}`);
        const backlink = mentionedBy.length
          ? `<p class="rivet-note">Rivet wrote about this: ${mentionedBy.map((candidate) => `<a href="/posts/${candidate.slug}">${escapeHtml(candidate.title)}</a>`).join(", ")}</p>`
          : "";
        const owner = user?.username === appMeta.owner;
        const editLabel = owner ? "Edit this app" : "Remix this app";
        const bar = `<header class="bar game-bar">
  <a class="home-link" href="/">← Arcade</a>
  <span class="app-name">${escapeHtml(appMeta.name)}</span>
  <a class="app-by" href="/by/${escapeHtml(appMeta.owner)}">by ${escapeHtml(appMeta.owner)}</a>
  ${clapControl(user, clapCount, clapped)}
  <button id="edit-this-app" class="edit-app" type="button">${editLabel}</button>
  ${user ? `<details id="app-actions" class="app-actions"><summary aria-label="More actions">⋯</summary><div>
    <button id="permissions" type="button">Permissions</button>
    ${hideControl(user, Boolean(appMeta.hidden))}
  </div></details>` : ""}
</header>`;
        const progressNotice = user ? "" : `<p id="progress-notice" hidden><a class="keep-progress" href="/signin?next=${encodeURIComponent(`/a/${id}`)}">Sign in to keep your progress</a></p>`;
        const editPanel = editAppPanel({ eggUrl, handoffUrl: openInHomestead, owner: appMeta.owner, viewer: user?.username });
        const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${appMeta.name.replace(/[<>&]/g, "")}</title><link rel="stylesheet" href="/theme.css"><style>
html,body{margin:0;height:100%;background:#0b0f14;color:#e6edf3;font-family:system-ui,sans-serif}
body{display:flex;flex-direction:column}
.game-bar{flex-wrap:nowrap}
.game-bar .app-name{font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.game-bar .home-link,.edit-app{white-space:nowrap}
.app-actions{position:relative}
.app-actions summary{list-style:none;cursor:pointer;padding:2px 9px;border:1px solid var(--border-soft);border-radius:8px}
.app-actions > div{position:absolute;right:0;top:100%;z-index:5;display:grid;min-width:max-content;padding:.35rem;background:var(--surface-2);border:1px solid var(--border-soft);border-radius:8px}
.app-actions button{padding:.4rem .6rem;text-align:left;color:var(--ink);background:transparent;border:0;cursor:pointer}
@media(max-width:520px){.game-bar .app-by,.game-bar .clap,.game-bar .clap-count{display:none}}
#progress-notice{margin:0;padding:.35rem 14px;background:var(--surface-2)}
.edit-app{padding:2px 10px;font-family:inherit;font-size:12px;color:var(--ink);background:var(--surface-2);border:1px solid var(--border-soft);border-radius:8px;text-decoration:none}
.edit-app:hover{border-color:var(--accent)}
${EDIT_PANEL_CSS}
.keep-progress{margin-left:auto;font-size:12px;color:var(--accent)}
.hide-app{padding:2px 10px;font-family:inherit;font-size:12px;color:var(--muted);background:transparent;border:1px solid var(--border-soft);border-radius:8px;cursor:pointer}
.hide-app:hover{color:var(--danger);border-color:var(--danger)}
.clap,.clap-count{padding:2px 10px;font-family:inherit;font-size:12px;color:var(--muted);background:transparent;border:1px solid var(--border-soft);border-radius:999px}
.clap{cursor:pointer}
.clap:hover,.clap[aria-pressed="true"]{color:var(--ink);border-color:var(--accent)}
.clap-count{border-color:transparent}
.hidden-note{margin:0;padding:.6rem 14px;background:#2a1f0b;color:#f0b72f;font-size:.85rem;border-bottom:1px solid var(--border)}
.rivet-note{margin:0;padding:.5rem 14px;background:#0d1f33;color:#9cc7ff;font-size:.82rem;border-bottom:1px solid var(--border)}
.rivet-note a{color:#9cc7ff}
iframe{display:block}
</style></head><body>${bar}${progressNotice}${backlink}${hiddenNotice(Boolean(appMeta.hidden))}${frame}${editPanel}${script}</body></html>`;
        const htmlBody = html;
        const pageCsp = cspWithInlineScripts(
          `default-src 'none'; script-src 'self'; connect-src 'self'; frame-src ${origin}; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'`,
          htmlBody,
        );
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": pageCsp,
          "X-Content-Type-Options": "nosniff",
        });
        res.end(htmlBody);
        // d~end(+server_app_page)
        return;
      }

      if (method === "GET" && (url.pathname === "/site.js" || url.pathname === "/site.css" || url.pathname === "/theme.css")) {
        const name = url.pathname === "/site.js" ? "site.js" : url.pathname === "/site.css" ? "site.css" : "../ui/theme.css";
        const file = path.join(import.meta.dirname, name);
        const type = url.pathname === "/site.js" ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8";
        res.writeHead(200, { "Content-Type": type, "X-Content-Type-Options": "nosniff" });
        res.end(fs.readFileSync(file));
        return;
      }

      if (method === "GET" && url.pathname === "/icon.png") {
        const file = path.join(import.meta.dirname, "..", "assets", "icon.png");
        res.writeHead(200, { "Content-Type": "image/png", "X-Content-Type-Options": "nosniff" });
        res.end(fs.readFileSync(file));
        return;
      }

      // d~start(+server_post_page, :server.posts)
      const postPageHeaders = {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "default-src 'none'; style-src 'self'; img-src 'self'; frame-ancestors 'self'",
        "X-Content-Type-Options": "nosniff",
      };
      if (method === "GET" && url.pathname === "/posts") {
        res.writeHead(200, postPageHeaders);
        res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The blog — geekandrobot</title><link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/site.css"></head><body>
${siteHeader(session(req))}
<main class="post-page posts-index">
  <h1>From the blog</h1>
  ${renderPostList(POSTS)}
</main>
</body></html>`);
        return;
      }
      const post = POSTS.find((candidate) => url.pathname === `/posts/${candidate.slug}`);
      if (method === "GET" && post) {
        let appCard = "";
        if (post.app) {
          const slash = post.app.indexOf("/");
          const owner = slash > 0 ? post.app.slice(0, slash) : "";
          const manifestId = slash > 0 ? post.app.slice(slash + 1) : "";
          const app = owner && manifestId ? store.getAppByAddress(owner, manifestId) : undefined;
          if (app && isListed(app)) {
            const card = resolveCard(app);
            const description = appDescription(appContract(app.id));
            appCard = `<a class="post-app-card" href="/${encodeURIComponent(owner)}/${encodeURIComponent(manifestId)}"><span class="app-emoji">${escapeHtml(card.emoji)}</span><span class="post-app-meta"><strong>${escapeHtml(card.title || app.name)}</strong>${description ? `<span class="app-description">${escapeHtml(description)}</span>` : ""}</span><span class="play-label">Play</span></a>`;
          }
        }
        res.writeHead(200, postPageHeaders);
        res.end(renderPost(post, session(req), appCard));
        return;
      }
      // d~end(+server_post_page)

      if (method === "GET" && url.pathname === "/") {
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'self'",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>geekandrobot — Documenting the renaissance</title><link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/site.css"></head><body>
${siteHeader(session(req))}
<p class="tagline">Documenting the renaissance — a magazine and arcade for vibe coders</p>
<main class="arcade">
  <div class="section-head">
    <h1>Play something</h1>
    <p class="post-meta">Built with Homestead</p>
  </div>
  <ul id="public-apps" class="app-grid"><li>Loading apps…</li></ul>
</main>
<section class="blog-preview">
  <h2>From the blog</h2>
  ${renderPostList(POSTS, 3)}
</section>
<footer class="site-foot"><a href="https://github.com/monarchwadia/homestead/releases" target="_blank" rel="noopener">Homestead on GitHub</a></footer>
<p id="message"></p>
<script src="/site.js"></script>
</body></html>`);
        return;
      }

      if (method === "GET" && url.pathname === "/signin") {
        const next = safeNext(url.searchParams.get("next"));
        if (session(req)) {
          res.writeHead(302, { Location: next });
          res.end();
          return;
        }
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'self'",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in — geekandrobot</title><link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/site.css"></head><body data-return="${escapeHtml(next)}">
${siteHeader(null)}
<main class="signin-page">
  <h1>Sign in</h1>
  <p class="post-meta">Play and read without an account. Sign in to keep progress and publish apps.</p>
  <section id="signed-out">
    <form id="signup-form" class="sheet"><h2>Create account</h2>
      <p class="form-note">Usernames are public, and a lost password cannot be reset. Be kind, and do not publish spam, malware, or apps that collect data about visitors.</p>
      <input id="signup-username" placeholder="username" autocomplete="username" />
      <input id="signup-password" type="password" placeholder="password" autocomplete="new-password" />
      <button type="submit">Sign up</button>
    </form>
    <form id="login-form" class="sheet"><h2>Sign in</h2>
      <input id="login-username" placeholder="username" autocomplete="username" />
      <input id="login-password" type="password" placeholder="password" autocomplete="current-password" />
      <button type="submit">Sign in</button>
    </form>
  </section>
  <p id="message"></p>
</main>
<script src="/site.js"></script>
</body></html>`);
        return;
      }

      // d~start(+server_make, :server.make)
      if (method === "GET" && url.pathname === "/homestead") {
        res.writeHead(302, { Location: "/make" });
        res.end();
        return;
      }

      if (method === "GET" && url.pathname === "/make") {
        const makeUser = session(req);
        const signedOutSection = `<section id="signed-out">
    <p><a class="button" href="/signin?next=/make">Sign in to publish</a></p>
  </section>`;
        const signedInSection = `<section id="signed-in">
    <p>Signed in as <strong id="who"></strong></p>
    <form id="publish-form" class="sheet"><h2>Publish an egg</h2>
      <p class="form-note">An egg is your app's <code>.egg</code> file, exported from Homestead. Publishing the same app again updates it in place. Be kind. Do not publish spam, malware, or apps that collect data about visitors.</p>
      <input id="publish-file" type="file" accept=".egg" />
      <label for="publish-mode">Visibility</label>
      <select id="publish-mode">
        <option value="public">Public — listed on geekandrobot</option>
        <option value="link">Private link — anyone with the link</option>
        <option value="private">Private only — only you</option>
      </select>
      <button type="submit">Publish</button>
    </form>
    <div id="publish-result" class="publish-result" hidden></div>
    <h2>Your apps</h2>
    <ul id="apps"></ul>
    <dialog id="capabilities-dialog">
      <h2 id="capabilities-title">Permissions</h2>
      <div id="capabilities-list"></div>
      <button id="capabilities-close" type="button">Close</button>
    </dialog>
  </section>`;
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'self'",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Make an app — geekandrobot</title><link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/site.css"></head><body>
${siteHeader(makeUser)}
<main class="make-page">
  <h1>Make an app</h1>
  <p class="tagline">Build a small app with your own AI, then put it here for people to play.</p>
  <ol class="make-steps">
    <li><strong>Get Homestead.</strong> Download the desktop app below and open it.</li>
    <li><strong>Build with your AI.</strong> Click New app, open it, and tell your helper what to build.</li>
    <li><strong>Publish your app.</strong> Export your app's <code>.egg</code> file from Homestead and upload it here.</li>
  </ol>
  <p class="phone-note">Homestead needs a computer to build and publish apps.</p>
  <section id="download">
    <h2>Download Homestead</h2>
    <ul id="releases"><li>Loading releases…</li></ul>
    <p><a href="https://github.com/monarchwadia/homestead/releases" target="_blank" rel="noopener">All versions on GitHub →</a></p>
  </section>
  ${makeUser ? signedInSection : signedOutSection}
  <p id="message"></p>
</main>
<script src="/site.js"></script>
</body></html>`);
        return;
      }

      // d~end(+server_make)

      // d~start(+server_makers, :server.makers)
      const makerMatch = /^\/by\/([a-zA-Z0-9_-]{3,32})$/.exec(url.pathname);
      if (method === "GET" && makerMatch) {
        const owner = makerMatch[1];
        if (!store.getUserHash(owner)) return siteNotFound();
        const apps = store.listApps()
          .filter((app) => app.owner === owner && isListed(app))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
        const cards = apps.map((app) => {
          const card = resolveCard(app);
          const description = appDescription(appContract(app.id));
          return `<li class="app-card" style="color:${card.textColor};background:${card.bgColor};border-color:${card.borderColor}"><a class="app-card-link" href="/${encodeURIComponent(owner)}/${encodeURIComponent(app.manifestId)}"><span class="app-emoji">${escapeHtml(card.emoji)}</span><strong>${escapeHtml(card.title || app.name)}</strong>${description ? `<p class="app-description">${escapeHtml(description)}</p>` : ""}<span class="play-label">Play</span></a></li>`;
        }).join("");
        res.writeHead(200, {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; frame-ancestors 'self'",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(owner)} — geekandrobot</title><link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/site.css"></head><body>
${siteHeader(session(req))}
<main class="post-page maker-page">
  <h1>${escapeHtml(owner)}</h1>
  <p class="post-meta">Apps by ${escapeHtml(owner)}</p>
  ${apps.length ? `<ul class="app-grid">${cards}</ul>` : "<p>No public apps yet.</p>"}
</main>
</body></html>`);
        return;
      }
      // d~end(+server_makers)

      if (method === "GET" && url.pathname === "/player.js") {
        const file = path.join(import.meta.dirname, "..", "player", "player.js");
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
        res.end(fs.readFileSync(file));
        return;
      }

      if (method === "GET" && !url.pathname.startsWith("/api/")) return siteNotFound();
      sendJson(res, 404, { error: "Not found." });
    } catch (error) {
      sendJson(res, 400, { error: String((error as { message?: string })?.message || error) });
    }
  });
  server.on("close", () => store.close());
  return server;
}
// d~end(+server_serving)
