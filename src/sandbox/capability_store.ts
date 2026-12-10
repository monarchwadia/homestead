import fs from "node:fs";
import path from "node:path";
import { isCapability } from "./capability.ts";
import type { Capability, CapabilitySnapshot } from "./capability.ts";

const APP_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const VERSION = 2;

function parseMap(value: unknown): Record<string, Capability[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, Capability[]> = {};
  for (const [app, capabilities] of Object.entries(value as Record<string, unknown>)) {
    if (!APP_ID.test(app) || !Array.isArray(capabilities)) continue;
    const valid = [...new Set(capabilities.filter(isCapability))];
    if (valid.length > 0) result[app] = valid;
  }
  return result;
}

// d~start(+capability_store, :sandbox.capability_registry)
export function readCapabilities(file: string): CapabilitySnapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf-8"));
  } catch {
    return { granted: {}, denied: {} };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { granted: {}, denied: {} };

  const record = raw as Record<string, unknown>;
  if (record.version === VERSION) {
    return { granted: parseMap(record.granted), denied: parseMap(record.denied) };
  }

  // Version 1 stored only grants: app id -> capabilities.
  return { granted: parseMap(record), denied: {} };
}

export function writeCapabilities(file: string, snapshot: CapabilitySnapshot): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  const body = JSON.stringify(
    { version: VERSION, granted: snapshot.granted, denied: snapshot.denied },
    null,
    2,
  );
  fs.writeFileSync(temp, `${body}\n`);
  fs.renameSync(temp, file);
}
// d~end(+capability_store)
