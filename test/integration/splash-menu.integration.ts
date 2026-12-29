import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// d~start(+splash_menu_test, :splash.launch_menu, :splash.card_editor, :splash.permissions_sheet, :splash.publish_sheet)
test("tray: an app card's More actions menu opens its labelled actions", { timeout: 60000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-menu-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/splash-menu-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      { env: { ...process.env, HOMESTEAD_TEST_DIR: testRoot }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += String(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { output += String(chunk); });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("MENU_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("MENU_RESULT=".length)) as Record<string, unknown>;
    assert.equal(result.error, undefined);
    assert.equal(result.menuButtons, 2);
    assert.equal(result.oldActions, 0);
    assert.equal(result.triggerLabel, "More actions");
    assert.equal(result.triggerText, "⋯");
    assert.equal(result.openShowsMenu, true);
    assert.equal(result.expanded, "true");
    assert.equal(result.didNotOpenApp, true);
    assert.deepEqual(result.labels, ["Permissions", "Edit card", "Publish to site", "Export .egg", "Archive"]);
    assert.equal(result.onlyOneOpen, true);
    assert.equal(result.outsideCloses, true);
    assert.equal(result.ariaClosed, true);
    assert.equal(result.escapeCloses, true);
    assert.equal(result.escapeRefocuses, true);
    assert.equal(result.editOpens, "Card · Alpha");
    assert.equal(result.menuClosedAfterAction, true);
    assert.equal(result.permissionsOpens, "Permissions · Alpha");
    assert.equal(result.publishOpens, "Publish · Alpha");
    assert.equal(result.publishFields, 0);
    assert.match(String(result.publishNamesAccount), /alice/);
    assert.equal(result.publishOffline, "Could not reach the site. Check your connection and try again.");
    assert.equal(result.publishOfflineDisabled, true);
    assert.deepEqual(result.archiveRemoves, ["Alpha"]);
    assert.equal(result.exportItemPresent, true);
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+splash_menu_test)
