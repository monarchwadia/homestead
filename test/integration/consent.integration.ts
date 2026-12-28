import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("consent: a forged sender cannot grant; the launcher can", { timeout: 90000 }, async () => {
  // d~start(+test_isolation, :main.test_isolation)
  // One throwaway root for the whole run; removed even if an assertion fails.
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/consent-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      { env: { ...process.env, HOMESTEAD_TEST_DIR: testRoot }, stdio: ["ignore", "pipe", "pipe"] },
    );

    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += String(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += String(chunk);
    });

    const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
    const line = output.split("\n").find((entry) => entry.startsWith("CONSENT_RESULT="));
    assert.ok(line, `harness produced no result:\n${output}`);

    const result = JSON.parse(line.slice("CONSENT_RESULT=".length)) as {
      declared?: string[];
      declaredGranted?: boolean;
      preflightShown?: boolean;
      permissionsBefore?: Array<{ name?: string; declared?: boolean; granted?: boolean }>;
      permissionsAfterRevoke?: Array<{ name?: string; declared?: boolean; granted?: boolean }>;
      forgedGranted?: boolean;
      appResult?: { state?: string; error?: string };
      grantedAfterAllow?: boolean;
      cardTags?: { total?: number; on?: number };
      preGrantDisplay?: { ok?: boolean; error?: string; tracks?: number };
      postGrantDisplay?: { ok?: boolean; error?: string; tracks?: number };
      cancelDisplay?: { ok?: boolean; error?: string };
      recordingVisible?: boolean;
      recordingNow?: boolean;
      recordingChipVisible?: boolean;
      appCanReachShell?: unknown;
      saveResult?: { canceled?: boolean; filePath?: string };
      saveDefaultPath?: string;
      savedText?: string;
      persistedAfterGrant?: { granted?: Record<string, string[]>; denied?: Record<string, string[]> };
      forgedRevoke?: string;
      stillGranted?: boolean;
      markerGone?: boolean;
      revoked?: boolean;
      persistedAfterRevoke?: { granted?: Record<string, string[]>; denied?: Record<string, string[]> };
      recordingAfterRevoke?: boolean;
      overviewRecordingAfterRevoke?: boolean;
      deniedState?: string;
      syncState?: string;
      subframeDoc?: { href?: string; hasShellFrame?: boolean; canReadParent?: unknown; error?: string };
      iframeAttrs?: { sandbox?: string; allow?: string };
      helloResult?: { ok?: boolean; value?: unknown; error?: string };
      unknownActionResult?: { ok?: boolean; error?: string };
      countResult?: { ok?: boolean; value?: unknown };
      setCountResult?: { ok?: boolean; value?: unknown };
      stateAfterSet?: { count?: number };
      resetResult?: { ok?: boolean; value?: unknown };
      stateAfterReset?: { count?: number };
      cancelResetResult?: { ok?: boolean; error?: string };
      stateAfterCancelReset?: { count?: number };
      reportedError?: string;
      saveCanceled?: { canceled?: boolean };
      saveDefaultPathAfterCancel?: string;
      savedTextAfterCancel?: string;
      stateAfterReload?: unknown;
      changeAfterGrant?: { name?: string; state?: string };
      changeAfterRevoke?: { name?: string; state?: string };
      desktopDataFetch?: string;
      desktopInlineInjected?: boolean;
      desktopScriptLoaded?: boolean;
      error?: string;
    };

    assert.equal(result.error, undefined);
    assert.deepEqual(result.declared, ["capture.screen"]);
    assert.equal(result.declaredGranted, false);
    assert.equal(result.preflightShown, true);
    assert.equal(result.permissionsBefore?.length, 1);
    assert.equal(result.permissionsBefore?.[0]?.declared, true);
    assert.equal(result.permissionsBefore?.[0]?.granted, false);
    assert.equal(result.permissionsAfterRevoke?.length, 1);
    assert.equal(result.permissionsAfterRevoke?.[0]?.granted, false);
    assert.equal(result.forgedGranted, false);
    assert.equal(result.appResult?.state, "approved");
    assert.equal(result.grantedAfterAllow, true);
    assert.ok((result.cardTags?.on ?? 0) >= 1);
    assert.equal(result.preGrantDisplay?.ok, false);
    assert.equal(result.postGrantDisplay?.ok, true);
    assert.equal(result.cancelDisplay?.ok, false);
    assert.equal(result.saveResult?.canceled, false);
    assert.equal(result.saveDefaultPath, "evil.webm");
    assert.equal(result.savedText, "hello");
    assert.equal(result.recordingVisible, true);
    assert.equal(result.recordingNow, true);
    assert.equal(result.recordingChipVisible, true);
    assert.notEqual(result.appCanReachShell, true);
    assert.deepEqual(result.persistedAfterGrant?.granted?.probe, ["capture.screen"]);
    assert.equal(result.forgedRevoke, "rejected");
    assert.equal(result.stillGranted, true);
    assert.equal(result.markerGone, true);
    assert.equal(result.revoked, false);
    assert.deepEqual(result.persistedAfterRevoke?.granted, {});
    assert.deepEqual(result.persistedAfterRevoke?.denied?.probe, ["capture.screen"]);
    assert.equal(result.recordingAfterRevoke, false);
    assert.equal(result.overviewRecordingAfterRevoke, false);
    assert.equal(result.deniedState, "permanently-denied");
    assert.equal(result.syncState, "permanently-denied");
    assert.equal(result.subframeDoc?.hasShellFrame, false);
    assert.notEqual(result.subframeDoc?.canReadParent, true);
    assert.match(result.iframeAttrs?.sandbox ?? "", /allow-scripts/);
    assert.match(result.iframeAttrs?.sandbox ?? "", /allow-same-origin/);
    assert.doesNotMatch(result.iframeAttrs?.sandbox ?? "", /allow-top-navigation/);
    assert.doesNotMatch(result.iframeAttrs?.sandbox ?? "", /allow-downloads/);
    assert.match(result.iframeAttrs?.allow ?? "", /display-capture/);
    assert.match(result.iframeAttrs?.allow ?? "", /microphone/);
    assert.deepEqual(result.helloResult, { ok: true, value: "hello from the app" });
    assert.equal(result.unknownActionResult?.ok, false);
    assert.match(result.unknownActionResult?.error ?? "", /Unknown action/);
    assert.deepEqual(result.countResult, { ok: true, value: 1 });
    assert.deepEqual(result.setCountResult, { ok: true, value: 7 });
    assert.equal(result.stateAfterSet?.count, 7);
    assert.deepEqual(result.resetResult, { ok: true, value: 0 });
    assert.equal(result.stateAfterReset?.count, 0);
    assert.equal(result.cancelResetResult?.ok, false);
    assert.match(result.cancelResetResult?.error ?? "", /canceled/i);
    assert.equal(result.stateAfterCancelReset?.count, 7);
    assert.equal(result.reportedError, "probe-error");
    assert.equal(result.saveCanceled?.canceled, true);
    assert.equal(result.saveDefaultPathAfterCancel, "other.webm");
    assert.equal(result.savedTextAfterCancel, "hello");
    assert.equal(result.stateAfterReload, 7);
    assert.deepEqual(result.changeAfterGrant, { name: "capture.screen", state: "approved" });
    assert.deepEqual(result.changeAfterRevoke, { name: "capture.screen", state: "permanently-denied" });
    assert.equal(result.desktopDataFetch, "blocked");
    assert.equal(result.desktopInlineInjected, false);
    assert.equal(result.desktopScriptLoaded, false);
    assert.equal(code, 0);
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
  // d~end(+test_isolation)
});
