// Electron harness: real Homestead desktop with the contract fixture.
import { app, BrowserWindow, protocol } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerContentProtocols } from "../../src/sandbox/protocol.ts";
import { createHomestead } from "../../src/app/homestead.ts";
import { createApp, appDir } from "../../src/store/index.ts";
import { PROBES } from "../expectations.ts";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const testRoot = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-contract-"));
const userData = path.join(testRoot, "userdata");
fs.mkdirSync(userData, { recursive: true });
app.setPath("userData", userData);
const homestead = createHomestead();
const fixture = path.join(import.meta.dirname, "..", "fixture");

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeout = 10000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await fn();
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function main() {
  const output: Record<string, unknown> = {};
  try {
    registerContentProtocols();
    homestead.start();
    homestead.registerIpc();
    homestead.launch();
    const record = createApp("Contract");
    const appBase = path.join(appDir(record.id), "app");
    for (const name of ["homestead.json", "index.html", "app.js"]) {
      fs.copyFileSync(path.join(fixture, name), path.join(appBase, name));
    }
    homestead.openApp(record.id);
    const win = await waitFor("app window", async () => {
      return BrowserWindow.getAllWindows().find((candidate) => candidate.getTitle() === "Contract");
    });
    const frame = await waitFor("app frame", async () => {
      const candidate = win.webContents.mainFrame.frames.find((item: { url: string }) => item.url.startsWith(`app://${record.id}/`));
      if (!candidate) return undefined;
      try {
        return (await candidate.executeJavaScript("Boolean(window.__probe)")) ? candidate : undefined;
      } catch {
        return undefined;
      }
    });
    for (const probe of PROBES) {
      output[probe] = await frame.executeJavaScript(`window.__probe[${JSON.stringify(probe)}]()`);
    }
  } catch (error) {
    output.error = String((error as { message?: string })?.message || error);
  }
  console.log(`CONTRACT_DESKTOP=${JSON.stringify(output)}`);
  app.quit();
}

app.whenReady().then(main);
