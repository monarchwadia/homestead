import fs from "node:fs";
import path from "node:path";

function statePath(dir: string): string {
  return path.join(dir, "state.json");
}

export function readState(dir: string): Record<string, unknown> {
  try {
    const raw = JSON.parse(fs.readFileSync(statePath(dir), "utf-8"));
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// d~start(+state_write, :store.persistence_atomic)
export function writeState(dir: string, state: Record<string, unknown>): void {
  fs.mkdirSync(dir, { recursive: true });
  const file = statePath(dir);
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, `${JSON.stringify(state, null, 2)}\n`);
  if (fs.existsSync(file)) {
    fs.copyFileSync(file, `${file}.bak`);
  }
  fs.renameSync(temp, file);
}
// d~end(+state_write)
