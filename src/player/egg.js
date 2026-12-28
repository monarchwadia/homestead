// d~start(+egg_decode, :web.egg_decode)
// Browser egg decoder. Gzipped tar in, files out.
const BLOCK = 512;
const MAX_UNPACKED = 200 * 1024 * 1024;

function readString(bytes, offset, length) {
  let end = offset;
  const limit = offset + length;
  while (end < limit && bytes[end] !== 0) end += 1;
  return new TextDecoder().decode(bytes.subarray(offset, end));
}

function readOctal(bytes, offset, length) {
  const text = readString(bytes, offset, length).trim();
  return /^[0-7]+$/.test(text) ? parseInt(text, 8) : 0;
}

function checksumOf(block) {
  let sum = 0;
  for (let i = 0; i < BLOCK; i += 1) {
    sum += i >= 148 && i < 156 ? 0x20 : block[i];
  }
  return sum;
}

function normalizePath(raw) {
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

async function gunzip(bytes) {
  const source = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const reader = source.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_UNPACKED) {
      await reader.cancel();
      throw new Error("That egg unpacks to more than the size limit.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function unpackEgg(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let tar;
  try {
    tar = await gunzip(bytes);
  } catch (error) {
    if (String(error?.message || "").includes("size limit")) throw error;
    throw new Error("That file is not a valid egg archive.", { cause: error });
  }

  const entries = [];
  let offset = 0;
  while (offset + BLOCK <= tar.length) {
    const block = tar.subarray(offset, offset + BLOCK);
    if (block.every((byte) => byte === 0)) break;
    if (readOctal(block, 148, 8) !== checksumOf(block)) {
      throw new Error("An egg entry has a bad checksum.");
    }

    const name = readString(block, 0, 100);
    const prefix = readString(block, 345, 155);
    const full = prefix ? `${prefix}/${name}` : name;
    const isDir = String.fromCharCode(block[156]) === "5" || full.endsWith("/");
    const size = readOctal(block, 124, 12);

    offset += BLOCK;
    if (size > MAX_UNPACKED || offset + size > tar.length) {
      throw new Error("An egg entry is truncated.");
    }
    const data = isDir ? new Uint8Array(0) : tar.slice(offset, offset + size);
    offset += Math.ceil(size / BLOCK) * BLOCK;

    entries.push({ path: normalizePath(full), type: isDir ? "dir" : "file", data });
  }

  if (entries.length === 0) throw new Error("That file is not a valid egg archive.");
  return entries;
}
// d~end(+egg_decode)
