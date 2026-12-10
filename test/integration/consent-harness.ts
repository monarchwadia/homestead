// Integration harness for the consent round-trip. Boots the real Homestead,
// asks for a capability from a real app frame, tries a forged grant first, then
// lets the launcher allow it. Also checks that capture is denied before the
// grant, works after it, and that the app frame cannot load the shell document.
// Prints one JSON result. Run with:
//   electron test/integration/consent-harness.ts --no-sandbox ...
import { app, BrowserWindow, protocol } from "electron";
import type { WebFrameMain } from "electron";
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

async function probeDisplay(frame: WebFrameMain) {
  await frame.executeJavaScript(
    'window.__display = null; navigator.mediaDevices.getDisplayMedia({ video: true }).then(function (stream) { window.__display = { ok: true, tracks: stream.getVideoTracks().length }; stream.getTracks().forEach(function (track) { track.stop(); }); }).catch(function (error) { window.__display = { ok: false, error: String((error && error.name) + ":" + (error && error.message)) }; }); true',
    true,
  );
  return waitFor("display probe", async () => {
    const value = await frame.executeJavaScript("window.__display", true);
    return value ?? undefined;
  });
}

async function waitForSourcePicker(splash: BrowserWindow): Promise<void> {
  await waitFor("source picker", () =>
    splash.webContents.executeJavaScript('document.getElementById("source-dialog").open === true', true),
  );
}

async function chooseSource(splash: BrowserWindow, index: number): Promise<void> {
  await waitForSourcePicker(splash);
  await splash.webContents.executeJavaScript(
    `document.querySelectorAll("#source-dialog .source-card")[${index}].click(); true`,
    true,
  );
}

async function cancelSource(splash: BrowserWindow): Promise<void> {
  await waitForSourcePicker(splash);
  await splash.webContents.executeJavaScript(
    'document.querySelector("#source-dialog .row button").click(); true',
    true,
  );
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
  await waitFor("sdk", () => frame.executeJavaScript("Boolean(window.homestead && window.homestead.onReady)", true));
  await frame.executeJavaScript(
    "new Promise(function (resolve) { window.homestead.onReady(function () { resolve(true); }); })",
    true,
  );

  const preGrantDisplay = await probeDisplay(frame);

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

  const postGrantPromise = probeDisplay(frame);
  await chooseSource(splash, 0);
  const postGrantDisplay = await postGrantPromise;

  const cancelPromise = probeDisplay(frame);
  await cancelSource(splash);
  const cancelDisplay = await cancelPromise;

  // The shell's `frame-src app:` must keep the frame off the shell document.
  try {
    await frame.executeJavaScript('location.href = "homestead://shell/index.html"; true', true);
  } catch {
    // A blocked navigation can also throw from the scripting side.
  }
  await sleep(600);
  const subframe = appWindow.webContents.mainFrame.frames.find((candidate) => candidate.parent !== null);
  let subframeDoc: unknown = null;
  if (subframe) {
    try {
      subframeDoc = await subframe.executeJavaScript(
        '({ href: location.href, hasShellFrame: Boolean(document.getElementById("app-frame")), canReadParent: (function () { try { return Boolean(parent.document); } catch (e) { return String(e.name); } })() })',
        true,
      );
    } catch (error) {
      subframeDoc = { error: String(error) };
    }
  }

  forged.destroy();
  return {
    forgedGranted,
    appResult,
    grantedAfterAllow,
    preGrantDisplay,
    postGrantDisplay,
    cancelDisplay,
    subframeDoc,
  };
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
