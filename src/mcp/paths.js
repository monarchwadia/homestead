const fs = require("node:fs");
const path = require("node:path");

const APP_ID = /^[a-z0-9][a-z0-9-]*$/;

function isSafeAppId(id) {
  return typeof id === "string" && APP_ID.test(id);
}

// d~start(+mcp_path_guard, :mcp.server)
function resolveAppPath(root, appId, relativePath) {
  if (!isSafeAppId(appId)) {
    throw new Error(`Unknown application: ${JSON.stringify(appId)}`);
  }
  if (typeof relativePath !== "string") {
    throw new Error("Path must be a relative string.");
  }
  if (path.isAbsolute(relativePath)) {
    throw new Error("Path must be relative to the application folder.");
  }

  const appDir = path.resolve(root, appId);
  const target = path.resolve(appDir, relativePath);
  if (target !== appDir && !target.startsWith(appDir + path.sep)) {
    throw new Error("Path escapes the application folder.");
  }

  assertWithinApp(appDir, target);
  return target;
}
// d~end(+mcp_path_guard)

function assertWithinApp(appDir, target) {
  const realAppDir = realpathOrSelf(nearestExisting(appDir));
  const realTarget = realpathOrSelf(nearestExisting(target));
  if (realTarget !== realAppDir && !realTarget.startsWith(realAppDir + path.sep)) {
    throw new Error("Path escapes the application folder.");
  }
}

function realpathOrSelf(target) {
  try {
    return fs.realpathSync(target);
  } catch {
    return target;
  }
}

function nearestExisting(target) {
  let current = target;
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) return current;
    current = parent;
  }
  return current;
}

module.exports = { resolveAppPath, isSafeAppId };
