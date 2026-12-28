import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { EXPECTED } from "../expectations.ts";

// d~start(+contract_web_test, :app-contract.platform_support)
test("app contract: web homepage and embed outcomes match the matrix", { timeout: 90000 }, async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-contract-web-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(electron, ["app-contract/platforms/web.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"], {
      env: { ...process.env, HOMESTEAD_TEST_DIR: root },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += String(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { output += String(chunk); });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("CONTRACT_WEB="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("CONTRACT_WEB=".length));
    assert.equal(result.error, undefined);
    assert.equal(result.homeStatePersisted, true);
    assert.equal(result.embedStateUnchanged, true);
    assert.deepEqual(result.webHome, EXPECTED.webHome);
    assert.deepEqual(result.webEmbed, EXPECTED.webEmbed);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
// d~end(+contract_web_test)
