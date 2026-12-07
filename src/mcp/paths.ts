import fs from "node:fs";
import path from "node:path";

const APP_ID = /^[a-z0-9][a-z0-9-]*$/;

function isSafeAppId(id: unknown): boolean {
  return typeof id === "string" && APP_ID.test(id);
}

// d~start(+mcp_path_guard, :mcp.server)
function resolveAppPath(root: string, appId: string, relativePath: string, allowData = false): string {
  if (!isSafeAppId(appId)) {
    throw new Error(`Unknown application: ${JSON.stringify(appId)}`);
  }
  if (typeof relativePath !== "string") {
    throw new Error("Path must be a relative string.");
  }
  if (path.isAbsolute(relativePath)) {
    throw new Error("Path must be relative to the application folder.");
  }

  const baseDir = allowData ? path.resolve(root, appId) : path.resolve(root, appId, "app");
  const target = path.resolve(baseDir, relativePath);
  if (target !== baseDir && !target.startsWith(baseDir + path.sep)) {
    throw new Error("Path escapes the application folder.");
  }

  assertWithinApp(baseDir, target);
  return target;
}
// d~end(+mcp_path_guard)

function assertWithinApp(appDir: string, target: string): void {
  const realAppDir = realpathOrSelf(nearestExisting(appDir));
  const realTarget = realpathOrSelf(nearestExisting(target));
  if (realTarget !== realAppDir && !realTarget.startsWith(realAppDir + path.sep)) {
    throw new Error("Path escapes the application folder.");
  }
}

function realpathOrSelf(target: string): string {
  try {
    return fs.realpathSync(target);
  } catch {
    return target;
  }
}

function nearestExisting(target: string): string {
  let current = target;
  while (!fs.existsSync(current)) {
    const parent = path.dirname(current);
    if (parent === current) return current;
    current = parent;
  }
  return current;
}

export { resolveAppPath, isSafeAppId };
