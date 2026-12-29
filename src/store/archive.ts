import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { normalizeCardPatch } from "./card.ts";
import { slugify, uniqueId } from "./ids.ts";
import type { AppCard } from "./card.ts";

export type ArchiveEntry = { path: string; type: "file" | "dir"; data: Buffer };
export type ImportedApp = { id: string; name: string; createdAt: string; card?: Partial<AppCard> };

const BLOCK = 512;
const NAME_MAX = 100;
const PREFIX_MAX = 155;
const CHECKSUM_START = 148;
const CHECKSUM_END = 156;

// d~start(+app_bundle, :store.app_bundle)
function normalizeEntryPath(raw: string): string {
  if (typeof raw !== "string" || raw.length === 0) throw new Error("An egg entry needs a name.");
  if (raw.startsWith("/") || /^[a-zA-Z]:[\\/]/.test(raw)) throw new Error(`Egg entry "${raw}" is absolute.`);
  const isDir = raw.endsWith("/");
  const parts = raw.split("/").filter((part) => part.length > 0);
  if (parts.length === 0) throw new Error(`Egg entry "${raw}" is empty.`);
  if (parts.some((part) => part === "." || part === "..")) {
    throw new Error(`Egg entry "${raw}" escapes the application folder.`);
  }
  return `${parts.join("/")}${isDir ? "/" : ""}`;
}

function splitTarPath(path: string): { name: string; prefix: string } {
  if (Buffer.byteLength(path) <= NAME_MAX) return { name: path, prefix: "" };
  for (let i = path.length - 1; i > 0; i -= 1) {
    if (path[i] !== "/") continue;
    const prefix = path.slice(0, i);
    const name = path.slice(i + 1);
    if (Buffer.byteLength(name) <= NAME_MAX && Buffer.byteLength(prefix) <= PREFIX_MAX) {
      return { name, prefix };
    }
  }
  throw new Error(`Egg entry "${path}" is too long for a tar header.`);
}

function writeString(buf: Buffer, offset: number, length: number, value: string): void {
  Buffer.from(value, "utf8").copy(buf, offset, 0, length);
}

function writeOctal(buf: Buffer, offset: number, length: number, value: number): void {
  writeString(buf, offset, length, value.toString(8).padStart(length - 1, "0"));
}

function header(entry: ArchiveEntry): Buffer {
  const isDir = entry.type === "dir";
  const { name, prefix } = splitTarPath(entry.path);
  const buf = Buffer.alloc(BLOCK);
  writeString(buf, 0, 100, name);
  writeOctal(buf, 100, 8, isDir ? 0o755 : 0o644);
  writeOctal(buf, 108, 8, 0);
  writeOctal(buf, 116, 8, 0);
  writeOctal(buf, 124, 12, isDir ? 0 : entry.data.length);
  writeOctal(buf, 136, 12, 0);
  buf.fill(0x20, CHECKSUM_START, CHECKSUM_END);
  buf[156] = isDir ? "5".charCodeAt(0) : "0".charCodeAt(0);
  writeString(buf, 257, 6, "ustar");
  writeString(buf, 263, 2, "00");
  writeString(buf, 345, 155, prefix);

  let sum = 0;
  for (let i = 0; i < BLOCK; i += 1) sum += buf[i];
  writeString(buf, CHECKSUM_START, 6, sum.toString(8).padStart(6, "0"));
  buf[CHECKSUM_START + 6] = 0;
  buf[CHECKSUM_START + 7] = 0x20;
  return buf;
}

export function packArchive(entries: ArchiveEntry[]): Buffer {
  const normalized = entries
    .map((entry) => {
      const path = normalizeEntryPath(entry.path);
      const type = entry.type === "dir" || path.endsWith("/") ? "dir" : "file";
      return { path, type, data: type === "dir" ? Buffer.alloc(0) : entry.data } as ArchiveEntry;
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  const parts: Buffer[] = [];
  for (const entry of normalized) {
    parts.push(header(entry));
    if (entry.type === "file" && entry.data.length > 0) {
      parts.push(entry.data);
      const pad = (BLOCK - (entry.data.length % BLOCK)) % BLOCK;
      if (pad > 0) parts.push(Buffer.alloc(pad));
    }
  }
  parts.push(Buffer.alloc(BLOCK * 2));
  return zlib.gzipSync(Buffer.concat(parts));
}

function readString(buf: Buffer, offset: number, length: number): string {
  return buf.toString("utf8", offset, offset + length).replace(/\0[\s\S]*$/, "");
}

function readOctal(buf: Buffer, offset: number, length: number): number {
  const text = buf.toString("ascii", offset, offset + length).replace(/\0[\s\S]*$/, "").trim();
  return /^[0-7]+$/.test(text) ? parseInt(text, 8) : 0;
}

function checksumOf(block: Buffer): number {
  let sum = 0;
  for (let i = 0; i < BLOCK; i += 1) sum += i >= CHECKSUM_START && i < CHECKSUM_END ? 0x20 : block[i];
  return sum;
}

const MAX_UNPACKED_EGG_BYTES = 100 * 1024 * 1024;

export function unpackArchive(buffer: Buffer): ArchiveEntry[] {
  let tar: Buffer;
  try {
    tar = zlib.gunzipSync(buffer, { maxOutputLength: MAX_UNPACKED_EGG_BYTES });
  } catch {
    throw new Error("That file is not a valid egg archive.");
  }

  const entries: ArchiveEntry[] = [];
  let offset = 0;
  while (offset + BLOCK <= tar.length) {
    const block = tar.subarray(offset, offset + BLOCK);
    if (block.every((byte) => byte === 0)) break;
    if (readOctal(block, CHECKSUM_START, 8) !== checksumOf(block)) {
      throw new Error("An egg entry has a bad checksum.");
    }

    const name = readString(block, 0, 100);
    const prefix = readString(block, 345, 155);
    const full = prefix ? `${prefix}/${name}` : name;
    const isDir = String.fromCharCode(block[156]) === "5" || full.endsWith("/");
    const size = readOctal(block, 124, 12);

    offset += BLOCK;
    if (offset + size > tar.length) throw new Error("An egg entry is truncated.");
    const data = isDir ? Buffer.alloc(0) : Buffer.from(tar.subarray(offset, offset + size));
    offset += Math.ceil(size / BLOCK) * BLOCK;

    entries.push({ path: normalizeEntryPath(full), type: isDir ? "dir" : "file", data });
  }

  if (entries.length === 0) throw new Error("That file is not a valid egg archive.");
  return entries;
}
// d~end(+app_bundle)

function isSafeId(id: unknown): boolean {
  return typeof id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(id);
}

// d~start(+app_export_host, :store.app_export)
export function exportApp(root: string, id: string): Buffer {
  if (!isSafeId(id)) throw new Error("Unknown application.");
  const base = path.join(root, id);
  if (!fs.existsSync(path.join(base, "manifest.json"))) throw new Error("Unknown application.");
  const entries = readTree(base);
  const manifestEntry = entries.find((entry) => entry.path === "manifest.json");
  if (manifestEntry) {
    const manifest = JSON.parse(manifestEntry.data.toString("utf-8")) as Record<string, unknown>;
    if (typeof manifest.publishedId === "string" && /^[a-z0-9][a-z0-9-]{0,47}$/.test(manifest.publishedId)) {
      manifest.id = manifest.publishedId;
    }
    delete manifest.publishedId;
    manifestEntry.data = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  }
  return packArchive(entries);
}
// d~end(+app_export_host)

function readTree(base: string): ArchiveEntry[] {
  const entries: ArchiveEntry[] = [];
  const walk = (dir: string, prefix: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        entries.push({ path: `${relative}/`, type: "dir", data: Buffer.alloc(0) });
        walk(full, relative);
      } else if (entry.isFile()) {
        entries.push({ path: relative, type: "file", data: fs.readFileSync(full) });
      }
    }
  };
  walk(base, "");
  return entries;
}

// d~start(+app_import_host, :store.app_import)
export function importApp(root: string, buffer: Buffer): ImportedApp {
  const entries = unpackArchive(buffer);

  for (const entry of entries) {
    const allowed = entry.path === "manifest.json" || entry.path.startsWith("app/") || entry.path.startsWith("data/");
    if (!allowed) throw new Error(`An egg entry "${entry.path}" is outside the application folder.`);
  }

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

  const contractEntry = entries.find((entry) => entry.path === "app/homestead.json" && entry.type === "file");
  if (!contractEntry) throw new Error("That egg has no app/homestead.json.");

  let card: Partial<AppCard> | undefined;
  if (manifest.card !== undefined) {
    if (typeof manifest.card !== "object" || manifest.card === null || Array.isArray(manifest.card)) {
      throw new Error("That egg's card is invalid.");
    }
    const normalized = normalizeCardPatch(manifest.card as Partial<AppCard>);
    if (normalized.error) throw new Error(`That egg's card is invalid: ${normalized.error}`);
    card = normalized.card;
  }

  const name = manifest.name.trim();
  const publishedId = typeof manifest.id === "string" && /^[a-z0-9][a-z0-9-]{0,47}$/.test(manifest.id) ? manifest.id : undefined;
  const id = uniqueId(root, slugify(name));
  const base = path.join(root, id);
  fs.mkdirSync(base, { recursive: true });
  for (const entry of entries) {
    if (entry.path === "manifest.json") continue;
    const target = path.join(base, entry.path);
    if (entry.type === "dir") {
      fs.mkdirSync(target, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, entry.data);
    }
  }

  try {
    const contract = JSON.parse(contractEntry.data.toString("utf-8"));
    if (contract && typeof contract === "object" && !Array.isArray(contract)) {
      contract.id = id;
      fs.writeFileSync(path.join(base, "app", "homestead.json"), `${JSON.stringify(contract, null, 2)}\n`);
    }
  } catch {
    // An unreadable contract stays as it is; the app opens broken :-).
  }

  const record: ImportedApp & { publishedId?: string } = { id, name, createdAt: new Date().toISOString() };
  if (card !== undefined) record.card = card;
  if (publishedId !== undefined) record.publishedId = publishedId;
  fs.writeFileSync(path.join(base, "manifest.json"), `${JSON.stringify(record, null, 2)}\n`);
  return record;
}
// d~end(+app_import_host)
