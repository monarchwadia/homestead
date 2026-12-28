// Electron harness: real Homestead desktop with the contract fixture.
import { app, BrowserWindow, ipcMain, protocol } from "electron";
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
const homestead = createHomestead({ saveDialog: async () => ({ canceled: false, filePath: path.join(testRoot, "out.txt") }) });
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

const pendingInvokes = new Map<string, (value: unknown) => void>();
ipcMain.on("homestead:invoke-result", (_event, message: { id: string; ok: boolean; value?: unknown; error?: string }) => {
  const resolve = pendingInvokes.get(message.id);
  if (!resolve) return;
  pendingInvokes.delete(message.id);
  resolve(message.ok ? message.value : `error:${message.error}`);
});

function invokeAction(win: BrowserWindow, action: string, input?: unknown): Promise<unknown> {
  const id = `contract-${Date.now()}-${Math.random()}`;
  return new Promise((resolve) => {
    pendingInvokes.set(id, resolve);
    win.webContents.send("homestead:invoke", { id, action, input });
    setTimeout(() => { if (pendingInvokes.delete(id)) resolve("timeout"); }, 3000);
  });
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
    const splash = await waitFor("splash", async () => {
      return BrowserWindow.getAllWindows().find((candidate) => candidate.getTitle() === "Homestead");
    });
    let downloaded = false;
    win.webContents.session.on("will-download", (event) => {
      downloaded = true;
      event.preventDefault();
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
      if (probe === "confirm") {
        const promise = frame.executeJavaScript(`window.__probe.confirm()`);
        await waitFor("confirm dialog", async () => {
          try {
            return await win.webContents.executeJavaScript('Boolean(document.getElementById("confirm-ok"))');
          } catch { return false; }
        });
        await win.webContents.executeJavaScript('document.getElementById("confirm-ok").click(); true');
        output[probe] = await promise;
      } else if (probe === "request_capability" || probe === "capture_screen_grant" || probe === "audio_system_grant" || probe === "storage_persist_grant") {
        const promise = frame.executeJavaScript(`window.__probe[${JSON.stringify(probe)}]()`);
        await waitFor("permission dialog", async () => {
          try {
            return await splash.webContents.executeJavaScript('document.getElementById("permission-dialog") && document.getElementById("permission-dialog").open === true');
          } catch { return false; }
        });
        await splash.webContents.executeJavaScript('document.querySelector("#permission-dialog button.primary").click(); true');
        output[probe] = await promise;
      } else {
        output[probe] = await frame.executeJavaScript(`window.__probe[${JSON.stringify(probe)}]()`, true);
      }
    }
    await sleep(200);
    output.download = downloaded ? "allowed" : "blocked";
    output.action = await invokeAction(win, "ping");
    await sleep(300);
    try {
      const state = JSON.parse(fs.readFileSync(path.join(userData, "apps", record.id, "data", "state.json"), "utf-8"));
      output.statePersisted = state.count === 7;
    } catch {
      output.statePersisted = false;
    }
  } catch (error) {
    output.error = String((error as { message?: string })?.message || error);
  }
  console.log(`CONTRACT_DESKTOP=${JSON.stringify(output)}`);
  app.quit();
}

app.whenReady().then(main);
