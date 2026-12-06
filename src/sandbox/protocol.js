const { session, net } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { appDir } = require("../store");

const SRC_DIR = path.join(__dirname, "..");

// d~start(+content_protocol, :sandbox.content_protocol)
function registerContentProtocols(targetSession) {
  const target = targetSession || session.defaultSession;

  // app://<id>/<path> serves one application's own files.
  target.protocol.handle("app", (request) => {
    const id = new URL(request.url).hostname;
    return serveFile(appDir(id), request.url);
  });

  // homestead://<area>/<path> serves Homestead's own interface (splash, shell).
  target.protocol.handle("homestead", (request) => {
    const area = new URL(request.url).hostname;
    return serveFile(path.join(SRC_DIR, area), request.url);
  });
}
// d~end(+content_protocol)

function serveFile(baseDir, rawUrl) {
  const url = new URL(rawUrl);
  let relative = decodeURIComponent(url.pathname);
  if (relative.endsWith("/")) relative += "index.html";

  const base = path.normalize(baseDir);
  const target = path.normalize(path.join(base, relative));

  // Reject anything that escapes the base folder.
  if (target !== base && !target.startsWith(base + path.sep)) {
    return new Response("Not found", { status: 404 });
  }

  return net.fetch(pathToFileURL(target).toString());
}

module.exports = { registerContentProtocols };
