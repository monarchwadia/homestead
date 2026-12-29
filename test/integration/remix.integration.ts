import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// d~start(+remix_desktop_test, :manage-apps.edit_app, :main.app_links, :splash.launch_menu,
// d~      :store.app_import, :store.app_export, :manage-apps.desktop_first_edit, :manage-apps.app_bar_cta)
test("desktop: pasted and linked app URLs import and republish to the same live app", { timeout: 90000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-remix-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/remix-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      { env: { ...process.env, HOMESTEAD_TEST_DIR: testRoot }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += String(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { output += String(chunk); });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("REMIX_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("REMIX_RESULT=".length)) as {
      error?: string;
      importButtons?: string[];
      invalidLinkError?: string;
      appsAfterBadLink?: number;
      importedId?: string;
      importedLocalId?: string;
      importedPublishedId?: string;
      importedHtml?: string;
      importedPublishStatus?: string | null;
      updatedUrl?: string;
      remoteUrls?: string[];
      updatedHtml?: string;
      deepLinkedId?: string;
      deepLinkedPublishedId?: string;
      guideKeepsAppOpen?: boolean;
      copiedFirstEdit?: string;
      desktopActions?: string[];
      desktopCTA?: { height: number; fill: string; gradient: string };
      rejectedPath?: string;
      rejectedOrigin?: string;
      rejectedFileLink?: string;
      emptyLink?: string;
      forgedImport?: string;
      forgedImportedNothing?: boolean;
    };
    assert.equal(result.error, undefined);
    assert.deepEqual(result.importButtons, ["Choose .egg file", "Import from link", "Cancel"]);
    assert.equal(result.invalidLinkError, "That app link is not from the Homestead site.");
    assert.equal(result.appsAfterBadLink, 1);
    assert.equal(result.importedId, "garden-2");
    assert.equal(result.importedLocalId, "garden-2");
    assert.equal(result.importedPublishedId, "garden");
    assert.match(String(result.importedHtml), /Garden v1/);
    assert.equal(result.importedPublishStatus, "public");
    assert.match(String(result.updatedUrl), /\/alice\/garden$/);
    assert.equal(result.remoteUrls?.length, 2);
    assert.equal(result.remoteUrls?.filter((url) => url.endsWith("/alice/garden")).length, 1);
    assert.match(String(result.updatedHtml), /Garden v2/);
    assert.equal(result.deepLinkedId, "star");
    assert.equal(result.deepLinkedPublishedId, "star");
    assert.equal(result.guideKeepsAppOpen, true);
    assert.equal(result.copiedFirstEdit, 'In the open Homestead app "Star", change the colors to a theme I choose. Ask me which colors first.');
    assert.deepEqual(result.desktopActions, ["Permissions", "Developer tools"]);
    assert.ok((result.desktopCTA?.height ?? 0) >= 44, "desktop edit button is large");
    assert.equal(result.desktopCTA?.fill, "rgb(37, 59, 81)");
    assert.equal(result.desktopCTA?.gradient, "none");
    assert.equal(result.rejectedPath, "That is not a Homestead app link.");
    assert.equal(result.rejectedOrigin, "That app link is not from the Homestead site.");
    assert.equal(result.rejectedFileLink, "That is not a Homestead import link.");
    assert.equal(result.emptyLink, "Paste a valid app link.");
    assert.equal(result.forgedImport, "rejected");
    assert.equal(result.forgedImportedNothing, true);
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+remix_desktop_test)
