import fs from "node:fs";
import path from "node:path";

export type AppHealth = { broken: boolean; reason?: string };

// d~start(+app_health, :store.broken, :store.schema_compat)
export function appHealth(appDir: string): AppHealth {
  let contract: { dataSchema?: unknown };
  try {
    contract = JSON.parse(fs.readFileSync(path.join(appDir, "app", "homestead.json"), "utf-8"));
  } catch {
    return { broken: true, reason: "homestead.json is missing or unreadable." };
  }

  let data: { dataSchema?: unknown };
  try {
    data = JSON.parse(fs.readFileSync(path.join(appDir, "data", "state.json"), "utf-8"));
  } catch {
    data = {};
  }

  if (contract.dataSchema !== undefined && data.dataSchema !== undefined && contract.dataSchema !== data.dataSchema) {
    return { broken: true, reason: "state.json does not match the app's dataSchema." };
  }
  return { broken: false };
}
// d~end(+app_health)
