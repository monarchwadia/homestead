import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("player: the real player and SDK talk across a real sandboxed frame", { timeout: 90000 }, async () => {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-player-it-"));
  try {
    const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
    const child = spawn(
      electron,
      ["test/integration/player-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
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
    const line = output.split("\n").find((entry) => entry.startsWith("PLAYER_RESULT="));
    assert.ok(line, `harness produced no result (exit ${code}):\n${output}`);
    const result = JSON.parse(line.slice("PLAYER_RESULT=".length)) as {
      error?: string;
      ping?: string;
      echo?: { a: number };
      sandbox?: string;
      probeParent?: string;
      ask?: boolean;
      cap?: string;
      save?: { filePath?: string };
      fail?: string;
      hostCalls?: unknown[][];
    };

    assert.equal(result.error, undefined);
    assert.equal(result.ping, "pong");
    assert.deepEqual(result.echo, { a: 1 });
    assert.match(result.sandbox ?? "", /allow-scripts/);
    assert.doesNotMatch(result.sandbox ?? "", /allow-top-navigation/);
    assert.equal(result.probeParent, "SecurityError");
    assert.equal(result.ask, true);
    assert.equal(result.cap, "approved");
    assert.deepEqual(result.save, { filePath: "/tmp/a.txt" });
    assert.equal(result.fail, "ok");
    assert.deepEqual(result.hostCalls, [
      ["setState", "x", 1],
      ["confirm", "Title", "Content"],
      ["capability", "capture.mic"],
      ["save", "a.txt", "text/plain", [1, 2, 3]],
      ["error", "app oops"],
    ]);
  } finally {
    fs.rmSync(testRoot, { recursive: true, force: true });
  }
});
