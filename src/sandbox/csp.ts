import crypto from "node:crypto";

// d~start(+app_content_policy_hash, :sandbox.app_content_policy)
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;

export function inlineScriptHashes(html: string): string[] {
  const hashes: string[] = [];
  for (const match of html.matchAll(SCRIPT)) {
    if (/\bsrc\s*=/i.test(match[1])) continue;
    const body = match[2].replace(/\r\n?/g, "\n");
    const digest = crypto.createHash("sha256").update(body, "utf8").digest("base64");
    hashes.push(`'sha256-${digest}'`);
  }
  return hashes;
}

export function cspWithInlineScripts(base: string, html: string): string {
  const hashes = inlineScriptHashes(html);
  if (hashes.length === 0) return base;
  return base.replace("script-src 'self'", `script-src 'self' ${hashes.join(" ")}`);
}
// d~end(+app_content_policy_hash)

// d~start(+connect_policy, :sandbox.connect_policy)
const CONNECT_DIRECTIVES = new Set([
  "script-src",
  "style-src",
  "font-src",
  "img-src",
  "media-src",
  "connect-src",
]);

export function cspWithOrigins(base: string, origins: string[]): string {
  const valid = [...new Set(origins)].filter((origin) => /^https:\/\/[^/*?#@\s]+$/i.test(origin));
  if (valid.length === 0) return base;
  const suffix = ` ${valid.join(" ")}`;
  const directives = base.split(";").map((part) => part.trim()).filter(Boolean);
  let hasFont = false;
  const updated = directives.map((directive) => {
    const name = directive.split(/\s+/)[0];
    if (!CONNECT_DIRECTIVES.has(name)) return directive;
    if (name === "font-src") hasFont = true;
    return directive + suffix;
  });
  if (!hasFont) updated.push(`font-src 'self'${suffix}`);
  return updated.join("; ");
}
// d~end(+connect_policy)
