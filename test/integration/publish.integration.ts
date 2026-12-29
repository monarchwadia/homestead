import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// d~start(+publish_desktop_test, :server.publish, :main.account_session)
test("desktop publish: signs in, publishes, and updates the same URL", { timeout: 90000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-publish-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/publish-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      { env: { ...process.env, HOMESTEAD_TEST_DIR: testRoot }, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => { output += String(chunk); });
    child.stderr.on("data", (chunk: Buffer) => { output += String(chunk); });
    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("PUBLISH_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("PUBLISH_RESULT=".length)) as {
      error?: string;
      v1?: boolean;
      v2?: boolean;
      sameUrl?: boolean;
      firstAddress?: string;
      publishNeedsSignIn?: string;
      badVisibility?: string;
      badVisibilityWroteNothing?: boolean;
      privateVisibility?: string;
      privateVisibilityAfterUpdate?: string;
      expiredStartsSignedIn?: string;
      expiredMessage?: string;
      expiredForgotten?: boolean;
      forgedPublish?: string;
      forgedWroteNothing?: boolean;
      forgedStatus?: string;
      staleMessage?: string;
      staleKeptNewSession?: string;
    };
    assert.equal(result.error, undefined);
    assert.equal(result.v1, true);
    assert.equal(result.v2, true);
    assert.equal(result.sameUrl, true);
    assert.equal(result.firstAddress, "/alice/publish-probe");
    assert.equal(result.publishNeedsSignIn, "Sign in to publish.");
    assert.match(String(result.badVisibility), /public, link, or private/);
    assert.equal(result.badVisibilityWroteNothing, true);
    assert.equal(result.privateVisibility, "private");
    assert.equal(result.privateVisibilityAfterUpdate, "private");
    assert.equal(result.expiredStartsSignedIn, "alice");
    assert.match(String(result.expiredMessage), /expired.*[Ss]ign in again/);
    assert.equal(result.expiredForgotten, true);
    assert.equal(result.forgedPublish, "rejected");
    assert.equal(result.forgedWroteNothing, true);
    assert.equal(result.forgedStatus, "rejected");
    assert.equal(result.staleMessage, "Another account signed in while this request ran. Try again.");
    assert.equal(result.staleKeptNewSession, "alice");
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+publish_desktop_test)
