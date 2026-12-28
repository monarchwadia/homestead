import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// d~start(+web_play_egg_test, :web.play_egg)
test("web: a page plays a hosted egg through the player", { timeout: 90000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-web-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/web-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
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
    const line = output.split("\n").find((entry) => entry.startsWith("WEB_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("WEB_RESULT=".length)) as {
      error?: string;
      ping?: string;
      echo?: { a: number };
      state?: boolean;
      ask?: boolean;
      cap?: string;
      save?: { canceled?: boolean };
      fail?: string;
      unknown?: string;
      hostCalls?: unknown[][];
      reloadPing?: string;
      bootRequests?: number;
      tryFetch?: string;
      tryWs?: string;
      tryDataFetch?: string;
      tryPopup?: string;
      evilFrameBlocked?: boolean;
      evilAppFrameBlocked?: boolean;
      tryWebrtc?: string;
      tryInlineInjection?: boolean;
      tryServiceWorker?: string;
      tryChildRtc?: string;
    };
    assert.equal(result.error, undefined);
    assert.equal(result.ping, "pong");
    assert.deepEqual(result.echo, { a: 1 });
    assert.equal(result.state, true);
    assert.equal(result.ask, true);
    assert.equal(result.cap, "denied");
    assert.deepEqual(result.save, { canceled: true });
    assert.equal(result.fail, "ok");
    assert.match(result.unknown ?? "", /Unknown action/);
    assert.deepEqual(result.hostCalls, [
      ["setState", "x", 1],
      ["confirm", "Title", "Content"],
      ["capability", "capture.mic"],
      ["save", "a.txt", "text/plain", [1, 2, 3]],
      ["error", "web oops"],
    ]);
    assert.equal(result.reloadPing, "pong");
    assert.equal(result.bootRequests, 1);
    assert.equal(result.tryFetch, "blocked");
    assert.equal(result.tryWs, "blocked");
    assert.equal(result.tryDataFetch, "blocked");
    assert.equal(result.tryPopup, "null");
    assert.equal(result.evilFrameBlocked, true);
    assert.equal(result.evilAppFrameBlocked, true);
    assert.equal(result.tryWebrtc, "blocked");
    assert.equal(result.tryInlineInjection, false);
    assert.match(result.tryServiceWorker ?? "", /^blocked/);
    assert.notEqual(result.tryChildRtc, "function");
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
// d~end(+web_play_egg_test)
