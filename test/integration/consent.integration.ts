import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";

test("consent: a forged sender cannot grant; the launcher can", { timeout: 90000 }, async () => {
  const electron = path.join(process.cwd(), "node_modules", "electron", "dist", "electron");
  const child = spawn(
    electron,
    ["test/integration/consent-harness.ts", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    { env: process.env, stdio: ["ignore", "pipe", "pipe"] },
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
    forgedGranted?: boolean;
    appResult?: { granted?: boolean; error?: string };
    grantedAfterAllow?: boolean;
    error?: string;
  };

  assert.equal(result.error, undefined);
  assert.equal(result.forgedGranted, false);
  assert.equal(result.appResult?.granted, true);
  assert.equal(result.grantedAfterAllow, true);
  assert.equal(code, 0);
});
