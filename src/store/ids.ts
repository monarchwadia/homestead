import fs from "node:fs";
import path from "node:path";

export function slugify(name: string): string {
  const slug = String(name)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "app";
}

export function uniqueId(root: string, base: string): string {
  if (!fs.existsSync(path.join(root, base))) return base;
  let n = 2;
  while (fs.existsSync(path.join(root, `${base}-${n}`))) n += 1;
  return `${base}-${n}`;
}
