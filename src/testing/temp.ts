import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const roots = new Set<string>();

// d~start(+test_temp, :main.test_isolation)
export function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  roots.add(dir);
  return dir;
}

process.on("exit", () => {
  for (const dir of roots) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // Best effort: the process is exiting.
    }
  }
});
// d~end(+test_temp)
