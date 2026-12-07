import path from "node:path";

const UTF8_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".css",
  ".js",
  ".mjs",
  ".json",
  ".map",
  ".svg",
  ".txt",
  ".md",
  ".xml",
  ".csv",
]);

// d~start(+utf8_content_type, :sandbox.content_protocol)
export function utf8ContentType(filePath: string, current: string | null): string | null {
  if (!UTF8_EXTENSIONS.has(path.extname(filePath).toLowerCase())) return null;
  const base = (current || "").split(";")[0].trim() || "text/plain";
  return `${base}; charset=utf-8`;
}
// d~end(+utf8_content_type)
