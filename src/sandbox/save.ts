const UNSAFE = /[\\/:*?"<>|]/g;

// d~start(+write_file, :sandbox.write_file)
export function sanitizeFileName(name: unknown): string {
  const base = String(name ?? "")
    .split(/[\\/]/)
    .pop();
  const clean = Array.from((base ?? "").replace(UNSAFE, ""))
    .filter((char) => (char.codePointAt(0) ?? 0) >= 0x20)
    .join("")
    .trim();
  if (!clean || clean === "." || clean === "..") return "export";
  return clean.slice(0, 120);
}

export function toBytes(data: unknown): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  throw new Error("File data must be bytes.");
}
// d~end(+write_file)
