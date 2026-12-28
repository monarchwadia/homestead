import { session, net } from "electron";
import type { Session } from "electron";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { appDir } from "../store/index.ts";
import { utf8ContentType } from "./content_type.ts";
import { cspWithInlineScripts, cspWithOrigins } from "./csp.ts";
import { connectOrigins } from "./capability.ts";

const SRC_DIR = path.join(import.meta.dirname, "..");

const registeredSessions = new WeakSet<Session>();

const APP_CSP_BASE =
  "default-src 'self'; script-src 'self' homestead://sdk/; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'; worker-src 'none'; frame-src 'none'";

function appCspFor(file: string, baseDir: string, origins: string[], overrideHtml?: string): string {
  const base = path.normalize(baseDir);
  const policy = cspWithOrigins(APP_CSP_BASE, origins);
  if (file !== base && !file.startsWith(base + path.sep)) return policy;
  if (!/\.html?$/i.test(file)) return policy;
  let html = overrideHtml;
  if (html === undefined) {
    try {
      html = fs.readFileSync(file, "utf-8");
    } catch {
      return policy;
    }
  }
  return cspWithInlineScripts(policy, html);
}

// d~start(+content_protocol, :sandbox.content_protocol,
// d~      :sandbox.app_content_policy)
type ProtocolOptions = {
  isGrantedFor?: (appId: string, capability: string) => boolean;
};

function connectOriginsFor(id: string, options: ProtocolOptions): string[] {
  if (!options.isGrantedFor?.(id, "connect")) return [];
  try {
    const contract = JSON.parse(fs.readFileSync(path.join(appDir(id), "app", "homestead.json"), "utf-8"));
    return connectOrigins(contract);
  } catch {
    return [];
  }
}

function registerContentProtocols(targetSession?: Session, options: ProtocolOptions = {}) {
  const target = targetSession || session.defaultSession;
  if (registeredSessions.has(target)) return;
  registeredSessions.add(target);

  // app://<id>/<path> serves one application's own files.
  target.protocol.handle("app", (request: Request) => {
    const id = new URL(request.url).hostname;
    const baseDir = path.join(appDir(id), "app");
    const url = new URL(request.url);
    if (url.pathname === "/__guard.js") {
      const guard = fs.readFileSync(path.join(SRC_DIR, "player", "guard.js"));
      return new Response(guard, { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
    }
    let relative = decodeURIComponent(url.pathname);
    if (relative.endsWith("/")) relative += "index.html";
    const target = path.normalize(path.join(path.normalize(baseDir), relative));
    const origins = connectOriginsFor(id, options);
    const csp = appCspFor(target, baseDir, origins);
    if (/\.html?$/i.test(target) && (target === path.normalize(baseDir) || target.startsWith(path.normalize(baseDir) + path.sep))) {
      let html: string;
      try {
        html = fs.readFileSync(target, "utf-8");
      } catch {
        return serveFile(baseDir, request.url, { "Content-Security-Policy": csp });
      }
      const tag = '<script src="/__guard.js"></script>';
      if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (head) => head + tag);
      else html = tag + html;
      return new Response(html, {
        headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": appCspFor(target, baseDir, origins, html) },
      });
    }
    return serveFile(baseDir, request.url, {
      "Content-Security-Policy": csp,
    });
  });

  // homestead://<area>/<path> serves Homestead's own interface (splash, shell).
  target.protocol.handle("homestead", (request: Request) => {
    const url = new URL(request.url);
    const area = url.hostname;
    if (area === "shell" && url.pathname === "/player.js") {
      return serveFile(path.join(SRC_DIR, "player"), "homestead://player/player.js");
    }
    return serveFile(path.join(SRC_DIR, area), request.url);
  });
}
// d~end(+content_protocol)

function serveFile(
  baseDir: string,
  rawUrl: string,
  extraHeaders: Record<string, string> = {},
): Response | Promise<Response> {
  const url = new URL(rawUrl);
  let relative = decodeURIComponent(url.pathname);
  if (relative.endsWith("/")) relative += "index.html";

  const base = path.normalize(baseDir);
  const target = path.normalize(path.join(base, relative));

  // Reject anything that escapes the base folder.
  if (target !== base && !target.startsWith(base + path.sep)) {
    return new Response("Not found", { status: 404 });
  }

  return net.fetch(pathToFileURL(target).toString()).then((response) => {
    const type = utf8ContentType(target, response.headers.get("content-type"));
    if (!type) return response;
    const headers = new Headers(response.headers);
    headers.set("Content-Type", type);
    for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
    return new Response(response.body, { status: response.status, headers });
  });
}

export { registerContentProtocols };
