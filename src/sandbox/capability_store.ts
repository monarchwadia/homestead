import fs from "node:fs";
import path from "node:path";
import { isCapability } from "./capability.ts";
import type { Capability } from "./capability.ts";

const APP_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

// d~start(+capability_store, :sandbox.capability_registry)
export function readCapabilities(file: string): Record<string, Capability[]> {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch {
    return {};
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};

  const grants: Record<string, Capability[]> = {};
  for (const [app, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!APP_ID.test(app) || !Array.isArray(value)) continue;
    const capabilities = [...new Set(value.filter(isCapability))];
    if (capabilities.length > 0) grants[app] = capabilities;
  }
  return grants;
}

export function writeCapabilities(file: string, grants: Record<string, Capability[]>): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, `${JSON.stringify(grants, null, 2)}\n`);
  fs.renameSync(temp, file);
}
// d~end(+capability_store)
