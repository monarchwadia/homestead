import test from "node:test";
import assert from "node:assert/strict";
import { cspWithInlineScripts, cspWithOrigins, inlineScriptHashes } from "./csp.ts";
// d~start(+app_content_policy_hash_test, :sandbox.app_content_policy)

test("hashes inline scripts and ignores external ones", () => {
  const html = '<script src="./sdk.js"></script><script>window.x = 1;</script>';
  const hashes = inlineScriptHashes(html);
  assert.equal(hashes.length, 1);
  assert.match(hashes[0], /^'sha256-[A-Za-z0-9+/=]+'$/);
});

test("normalises CRLF so a Windows file keeps the same hash", () => {
  const lf = "<script>\nwindow.x = 1;\n</script>";
  const crlf = lf.replace(/\n/g, "\r\n");
  assert.deepEqual(inlineScriptHashes(crlf), inlineScriptHashes(lf));
});

test("injects the hashes into the script-src directive", () => {
  const base = "default-src 'self'; script-src 'self'; img-src 'self'";
  const html = "<script>window.x = 1;</script>";
  const csp = cspWithInlineScripts(base, html);
  assert.match(csp, /script-src 'self' 'sha256-/);
  assert.match(csp, /img-src 'self'/);
});

test("leaves a policy without inline scripts unchanged", () => {
  const base = "default-src 'self'; script-src 'self'";
  assert.equal(cspWithInlineScripts(base, '<script src="./x.js"></script>'), base);
});
// d~end(+app_content_policy_hash_test)

// d~start(+connect_policy_test, :sandbox.connect_policy)

test("adds declared origins only to the allowed directives", () => {
  const base = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; format-action 'self'";
  const csp = cspWithOrigins(base, ["https://fonts.googleapis.com", "https://cdn.example.com"]);
  assert.match(csp, /script-src 'self' https:\/\/fonts\.googleapis\.com https:\/\/cdn\.example\.com/);
  assert.match(csp, /style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com https:\/\/cdn\.example\.com/);
  assert.match(csp, /font-src 'self' https:\/\/fonts\.googleapis\.com https:\/\/cdn\.example\.com/);
  assert.match(csp, /connect-src 'self' https:\/\/fonts\.googleapis\.com https:\/\/cdn\.example\.com/);
  assert.match(csp, /default-src 'self'($|;)/);
  assert.doesNotMatch(csp, /default-src[^;]+fonts\.googleapis/);
  assert.doesNotMatch(csp, /base-uri[^;]+fonts\.googleapis/);
});

test("an ungranted or empty origin list leaves the policy unchanged", () => {
  const base = "default-src 'self'; script-src 'self'";
  assert.equal(cspWithOrigins(base, []), base);
  assert.equal(cspWithOrigins(base, ["http://insecure.example.com"]), base);
});

// d~end(+connect_policy_test)
