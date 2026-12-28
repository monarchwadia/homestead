import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// d~start(+server_browser_test, :server.homepage_state, :server.embed_save_policy)
test("server: a published app saves on the homepage and does not save in an embed", { timeout: 90000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/server-browser-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      { env: { ...process.env, HOMESTEAD_TEST_DIR: testRoot }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += String(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { output += String(chunk); });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("SERVER_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("SERVER_RESULT=".length)) as {
      error?: string;
      published?: boolean;
      homeState?: unknown;
      homeSaved?: { count?: number };
      homeConfirm?: string;
      homeTitle?: string;
      homeSdk?: boolean;
      embedSaveDenied?: string;
      embedCapDenied?: string;
      embedStateNotSaved?: boolean;
      permissionsButton?: boolean;
      permissionRows?: number;
      permissionGranted?: boolean;
      copyEmbedMessage?: string;
      appPermissionSheet?: boolean;
      embedBlocked?: boolean;
      anonymousExplanation?: boolean;
      anonymousConnectLoaded?: boolean;
    };
    assert.equal(result.error, undefined);
    assert.equal(result.published, true);
    assert.equal(result.homeState, null);
    assert.deepEqual(result.homeSaved, { count: 7 });
    assert.equal(result.homeConfirm, "ok");
    assert.equal(result.homeTitle, "probe app");
    assert.equal(result.homeSdk, true);
    assert.equal(result.embedSaveDenied, "denied");
    assert.equal(result.embedCapDenied, "denied");
    assert.equal(result.embedStateNotSaved, true);
    assert.equal(result.permissionsButton, true);
    assert.equal(result.permissionRows, 1);
    assert.equal(result.permissionGranted, true);
    assert.match(String(result.copyEmbedMessage ?? ""), /Embed code copied|\/embed\//);
    assert.equal(result.appPermissionSheet, true);
    assert.equal(result.embedBlocked, true);
    assert.equal(result.anonymousExplanation, true);
    assert.equal(result.anonymousConnectLoaded, true);
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+server_browser_test)
