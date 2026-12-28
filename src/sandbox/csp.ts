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
