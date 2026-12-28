import { session, net } from "electron";
import type { Session } from "electron";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { appDir } from "../store/index.ts";
import { utf8ContentType } from "./content_type.ts";

const SRC_DIR = path.join(import.meta.dirname, "..");

const registeredSessions = new WeakSet<Session>();

// d~start(+content_protocol, :sandbox.content_protocol)
function registerContentProtocols(targetSession?: Session) {
  const target = targetSession || session.defaultSession;
  if (registeredSessions.has(target)) return;
  registeredSessions.add(target);

  // app://<id>/<path> serves one application's own files.
  target.protocol.handle("app", (request: Request) => {
    const id = new URL(request.url).hostname;
    return serveFile(path.join(appDir(id), "app"), request.url);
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

function serveFile(baseDir: string, rawUrl: string): Response | Promise<Response> {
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
    return new Response(response.body, { status: response.status, headers });
  });
}

export { registerContentProtocols };
