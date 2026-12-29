import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// d~start(+account_desktop_test, :main.account_session, :splash.account_control, :splash.publish_sheet)
test("tray: signing in remembers the account and rejects a wrong password", { timeout: 90000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-account-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/account-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      { env: { ...process.env, HOMESTEAD_TEST_DIR: testRoot }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += String(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { output += String(chunk); });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("ACCOUNT_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("ACCOUNT_RESULT=".length)) as {
      error?: string;
      startsSignedOut?: string;
      signedOutPublishTitle?: string;
      sheetTitle?: string;
      signupUrl?: string;
      wrongError?: string;
      stillSignedOut?: string;
      headerAfter?: string;
      sheetClosed?: boolean;
      savedFile?: boolean;
      afterRestart?: string | null;
      accountSheet?: string;
      headerAfterSignOut?: string;
      fileGone?: boolean;
      afterSignOutRestart?: string | null;
      firstPublishTitle?: string;
      visibilityOptions?: string[];
      visibilityDefault?: string;
      firstPublishText?: string;
      remoteVisibility?: string[];
      updateText?: string;
      updateHasChoice?: boolean;
      expiredHeaderBefore?: string;
      expiredReason?: string;
      expiredHeaderAfter?: string;
    };
    assert.equal(result.error, undefined);
    assert.equal(result.startsSignedOut, "Sign in");
    assert.equal(result.signedOutPublishTitle, "Sign in");
    assert.equal(result.sheetTitle, "Sign in");
    assert.match(String(result.signupUrl), /\/signin$/);
    assert.equal(result.wrongError, "Could not sign in. Check your username and password.");
    assert.equal(result.stillSignedOut, "Sign in");
    assert.equal(result.headerAfter, "alice");
    assert.equal(result.sheetClosed, true);
    assert.equal(result.savedFile, true);
    assert.equal(result.afterRestart, "alice");
    assert.equal(result.accountSheet, "Account");
    assert.equal(result.headerAfterSignOut, "Sign in");
    assert.equal(result.fileGone, true);
    assert.equal(result.afterSignOutRestart, null);
    assert.equal(result.firstPublishTitle, "Publish · Alpha");
    assert.deepEqual(result.visibilityOptions, ["public", "link", "private"]);
    assert.equal(result.visibilityDefault, "public");
    assert.match(String(result.firstPublishText), /as alice/);
    assert.match(String(result.firstPublishText), /Do not publish spam, malware, or apps that collect data about visitors/);
    assert.deepEqual(result.remoteVisibility, ["link"]);
    assert.match(String(result.updateText), /Private link/);
    assert.match(String(result.updateText), /[Rr]eplaces the live version/);
    assert.equal(result.updateHasChoice, false);
    assert.equal(result.expiredHeaderBefore, "alice");
    assert.equal(result.expiredReason, "Your sign-in expired. Sign in again to continue.");
    assert.equal(result.expiredHeaderAfter, "Sign in");
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+account_desktop_test)
