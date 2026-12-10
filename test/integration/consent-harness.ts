// Integration harness for the consent round-trip. Boots the real Homestead,
// asks for a capability from a real app frame, tries a forged grant first, then
// lets the launcher allow it. Prints one JSON result. Run with:
//   electron test/integration/consent-harness.ts --no-sandbox ...
import { app, BrowserWindow, protocol } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerContentProtocols } from "../../src/sandbox/protocol.ts";
import { createHomestead } from "../../src/app/homestead.ts";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

app.setPath("userData", fs.mkdtempSync(path.join(os.tmpdir(), "homestead-consent-")));

const homestead = createHomestead();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeout = 10000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await fn();
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function windows(): BrowserWindow[] {
  return BrowserWindow.getAllWindows();
}

async function main() {
  homestead.registerIpc();
  const record = homestead.createApp("Probe");

  const appWindow = await waitFor("app window", (): BrowserWindow | undefined =>
    windows().find((win) => win.getTitle() === "Probe"),
  );
  const frame = await waitFor("app frame", () =>
    appWindow.webContents.mainFrame.frames.find((candidate) => candidate.url.startsWith(`app://${record.id}/`)),
  );
  await waitFor("sdk", () =>
    frame.executeJavaScript("Boolean(window.homestead && window.homestead.onReady)", true),
  );
  await frame.executeJavaScript(
    "new Promise(function (resolve) { window.homestead.onReady(function () { resolve(true); }); })",
    true,
  );

  await frame.executeJavaScript(
    'window.homestead.requestCapability("capture.screen").then(function (ok) { window.__granted = ok; }).catch(function (e) { window.__error = String((e && e.message) || e); }); true',
    true,
  );

  const splash = await waitFor("splash", (): BrowserWindow | undefined =>
    windows().find((win) => win.getTitle() === "Homestead"),
  );
  await waitFor("permission dialog", () =>
    splash.webContents.executeJavaScript('document.getElementById("permission-dialog").open === true', true),
  );

  // A separate, non-launcher web contents tries to forge the grant first.
  const forged = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(import.meta.dirname, "forged-preload.cjs"),
      contextIsolation: true,
      sandbox: true,
    },
  });
  await forged.loadURL("data:text/html,<title>forged</title>");
  await forged.webContents.executeJavaScript(
    'window.forge.send("homestead:permission-result", { id: "forged", ok: true }); true',
    true,
  );
  await sleep(300);

  const forgedGranted = homestead.isGranted(record.id, "capture.screen");

  // The real launcher allows it.
  await splash.webContents.executeJavaScript(
    'document.querySelector("#permission-dialog button.primary").click(); true',
    true,
  );

  const appResult = await waitFor("app result", async () => {
    const value = await frame.executeJavaScript("({ granted: window.__granted, error: window.__error })", true);
    return value && (value.granted !== undefined || value.error) ? value : undefined;
  });

  const grantedAfterAllow = homestead.isGranted(record.id, "capture.screen");
  forged.destroy();

  return { forgedGranted, appResult, grantedAfterAllow };
}

app.whenReady().then(async () => {
  try {
    registerContentProtocols();
    homestead.launch();
    const result = await main();
    console.log("CONSENT_RESULT=" + JSON.stringify(result));
  } catch (error) {
    console.log("CONSENT_RESULT=" + JSON.stringify({ error: String((error && (error as Error).stack) || error) }));
  }
  app.quit();
});
