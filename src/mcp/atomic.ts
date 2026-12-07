import fs from "node:fs";
import path from "node:path";

// d~start(+atomic_write, :mcp.write_app_file, :mcp.edit_app_file)
export function writeFileAtomic(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temp, content);
  fs.renameSync(temp, file);
}
// d~end(+atomic_write)
