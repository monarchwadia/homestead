import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// d~start(+server_browser_test, :server.homepage_state, :server.homepage_capabilities,
// d~      :server.homepage, :server.delete, :server.visibility)
test("server: a published app saves on the homepage and resolves permissions", { timeout: 90000 }, async () => {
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
      permissionsButton?: boolean;
      permissionRows?: number;
      permissionGranted?: boolean;
      appPermissionSheet?: boolean;
      anonymousExplanation?: boolean;
      anonymousConnectLoaded?: boolean;
      frontEmpty?: string;
      frontFailed?: string;
      publishModes?: string[];
      privateHidden?: boolean;
      deleteCancelled?: boolean;
      deleteMessage?: string;
      deleteList?: string;
      deleteFromExplore?: boolean;
      frontApps?: string;
      frontAppHref?: string | null;
      frontReleases?: string;
      frontHeading?: string;
      frontOrder?: boolean;
      frontWholeCard?: string;
      frontViewport?: boolean;
      phoneWidth?: number;
      phoneOverflow?: boolean;
      phoneOrder?: boolean;
      homesteadReleases?: string;
      signinPath?: string;
      signinHeaderName?: string;
      signinUnsafePath?: string;
      preflightWording?: boolean;
      keepProgressLink?: string;
      tabProgressAfterSignin?: string;
      tabProgressSaved?: Record<string, unknown>;
      tabProgressCopyRemoved?: boolean;
      accountWinsCount?: string;
      accountWinsSaved?: Record<string, unknown>;
      signupError?: string;
      signupName?: string;
      signupMessage?: string;
      formPublishedApps?: string;
      loginName?: string;
      legacyLoginName?: string;
      legacyApp?: string;
      siteErrors?: string[];
    };
    assert.equal(result.error, undefined);
    assert.equal(result.published, true);
    assert.equal(result.homeState, null);
    assert.deepEqual(result.homeSaved, { count: 7 });
    assert.equal(result.homeConfirm, "ok");
    assert.equal(result.homeTitle, "probe app");
    assert.equal(result.homeSdk, true);
    assert.equal(result.permissionsButton, true);
    assert.equal(result.permissionRows, 1);
    assert.equal(result.permissionGranted, true);
    assert.equal(result.appPermissionSheet, true);
    assert.equal(result.anonymousExplanation, true);
    assert.equal(result.anonymousConnectLoaded, true);
    assert.deepEqual(result.siteErrors, []);
    assert.equal(result.frontEmpty, "No apps published yet.");
    assert.match(result.frontFailed ?? "", /Could not load the apps/);
    assert.match(result.frontApps ?? "", /Probe/);
    assert.match(result.frontAppHref ?? "", /\/a\//);
    assert.equal(result.frontReleases, "");
    assert.equal(result.frontHeading, "Play something");
    assert.equal(result.frontOrder, true);
    assert.match(result.frontWholeCard ?? "", /Play/);
    assert.equal(result.frontViewport, true);
    assert.ok((result.phoneWidth ?? 999) <= 400);
    assert.equal(result.phoneOverflow, false);
    assert.equal(result.phoneOrder, true);
    assert.doesNotMatch(result.homesteadReleases ?? "", /^Loading|^$/);
    assert.equal(result.signinPath, "/");
    assert.equal(result.signinHeaderName, "bob");
    assert.equal(result.signinUnsafePath, "/");
    assert.equal(result.preflightWording, true);
    assert.equal(result.keepProgressLink, "Sign in to keep your progress");
    assert.equal(result.tabProgressAfterSignin, "1");
    assert.deepEqual(result.tabProgressSaved, { count: 1 });
    assert.equal(result.tabProgressCopyRemoved, true);
    assert.equal(result.accountWinsCount, "5");
    assert.deepEqual(result.accountWinsSaved, { count: 5 });
    assert.match(result.signupError ?? "", /at least 8 characters/);
    assert.equal(result.signupName, "bob");
    assert.equal(result.signupMessage, "Account created.");
    assert.match(result.formPublishedApps ?? "", /Probe/);
    assert.deepEqual(result.publishModes, ["public", "link", "private"]);
    assert.equal(result.privateHidden, true);
    assert.equal(result.deleteCancelled, true);
    assert.match(result.deleteMessage ?? "", /Deleted Probe/);
    assert.doesNotMatch(result.deleteList ?? "", /Probe/);
    assert.equal(result.deleteFromExplore, false);
    assert.equal(result.loginName, "bob");
    assert.equal(result.legacyLoginName, "legacy");
    assert.equal(result.legacyApp, "5:approved");
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+server_browser_test)
