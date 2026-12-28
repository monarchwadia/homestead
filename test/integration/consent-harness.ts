// Integration harness for the capability platform. Boots the real Homestead,
// asks for capture from a real app frame, tries a forged grant, lets the
// launcher allow it, picks and cancels a source, checks persistence, tries a
// forged revoke, revokes through the launcher, and confirms the frame reloaded.
// Prints one JSON result. Run with:
//   electron test/integration/consent-harness.ts --no-sandbox ...
import { app, BrowserWindow, ipcMain, protocol } from "electron";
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

// d~start(+test_isolation_harness, :main.test_isolation)
// The wrapper hands over one throwaway root and removes it after the process
// exits, because Electron recreates some files under userData as it quits.
const testRoot = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-it-"));
const userData = path.join(testRoot, "userdata");
const saveDir = path.join(testRoot, "save");
fs.mkdirSync(userData, { recursive: true });
fs.mkdirSync(saveDir, { recursive: true });
app.setPath("userData", userData);
const grantsFile = path.join(userData, "capabilities.json");
// d~end(+test_isolation_harness)

const saveState = { defaultPath: "", path: path.join(saveDir, "out.webm"), canceled: false };

const homestead = createHomestead({
  saveDialog: async (_win, options) => {
    saveState.defaultPath = options.defaultPath;
    return { canceled: saveState.canceled, filePath: saveState.path };
  },
});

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

const pendingInvokes = new Map<string, (message: { ok: boolean; value?: unknown; error?: string }) => void>();
let invokeCounter = 0;
ipcMain.on(
  "homestead:invoke-result",
  (_event, message: { id: string; ok: boolean; value?: unknown; error?: string }) => {
    const resolve = pendingInvokes.get(message.id);
    if (!resolve) return;
    pendingInvokes.delete(message.id);
    resolve({ ok: message.ok, value: message.value, error: message.error });
  },
);

function rawInvoke(
  win: BrowserWindow,
  action: string,
  input?: unknown,
): Promise<{ ok: boolean; value?: unknown; error?: string }> {
  const id = `it-${++invokeCounter}`;
  return new Promise((resolve) => {
    pendingInvokes.set(id, resolve);
    win.webContents.send("homestead:invoke", { id, action, input });
    setTimeout(() => {
      if (!pendingInvokes.has(id)) return;
      pendingInvokes.delete(id);
      resolve({ ok: false, error: "Timed out waiting for the invoke result." });
    }, 5000);
  });
}

async function answerConfirm(win: BrowserWindow, ok: boolean): Promise<void> {
  await waitFor("confirm dialog", () =>
    win.webContents.executeJavaScript('Boolean(document.getElementById("confirm-overlay"))', true),
  );
  await win.webContents.executeJavaScript(
    `document.getElementById("${ok ? "confirm-ok" : "confirm-cancel"}").click(); true`,
    true,
  );
}

async function main() {
  homestead.registerIpc();
  const record = homestead.createApp("Probe");

  const contractFile = path.join(userData, "apps", record.id, "app", "homestead.json");
  const contract = JSON.parse(fs.readFileSync(contractFile, "utf-8"));
  contract.capabilities = ["capture.screen"];
  fs.writeFileSync(contractFile, JSON.stringify(contract, null, 2));
  const declared = homestead.declaredCapabilities(record.id);
  const declaredGranted = homestead.isGranted(record.id, "capture.screen");

  const splash = await waitFor("splash", (): BrowserWindow | undefined =>
    windows().find((win) => win.getTitle() === "Homestead"),
  );
  const permissionsBefore = await splash.webContents.executeJavaScript(
    'window.homestead.appPermissions("probe")',
    true,
  );

  const appWindow = await waitFor("app window", (): BrowserWindow | undefined =>
    windows().find((win) => win.getTitle() === "Probe"),
  );
  await waitFor("preflight permission dialog", () =>
    splash.webContents.executeJavaScript('document.getElementById("permission-dialog").open === true', true),
  );
  await splash.webContents.executeJavaScript(
    'Array.from(document.querySelectorAll("#permission-dialog button")).find((b) => b.textContent === "Deny once").click(); true',
    true,
  );
  const preflightShown = true;
  const frame = await waitFor("app frame", () =>
    appWindow.webContents.mainFrame.frames.find((candidate) => candidate.url.startsWith(`app://${record.id}/`)),
  );
  await waitFor("sdk", () => frame.executeJavaScript("Boolean(window.homestead && window.homestead.onReady)", true));
  await frame.executeJavaScript(
    "new Promise(function (resolve) { window.homestead.onReady(function () { resolve(true); }); })",
    true,
  );

  const desktopRtcCandidates = await frame.executeJavaScript(
    '(function () { try { const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:203.0.113.1:3478" }] }); return new Promise(function (resolve) { let count = 0; pc.onicecandidate = function (e) { if (e.candidate) count += 1; }; pc.createDataChannel("x"); pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).catch(function () {}); setTimeout(function () { pc.close(); resolve(count); }, 800); }); } catch (e) { return Promise.resolve(0); } })()',
    true,
  );
  const desktopPopup = await frame.executeJavaScript('String(window.open("https://example.com/"))', true);
  const desktopDataFetch = await frame.executeJavaScript(
    'fetch("data:text/plain,hi").then(function () { return "allowed"; }, function () { return "blocked"; })',
    true,
  );
  const desktopInlineInjected = await frame.executeJavaScript(
    '(function () { window.__inlineInjected = false; const s = document.createElement("script"); s.textContent = "window.__inlineInjected = true"; document.head.appendChild(s); return new Promise(function (resolve) { setTimeout(function () { resolve(Boolean(window.__inlineInjected)); }, 200); }); })()',
    true,
  );
  const desktopScriptLoaded = await frame.executeJavaScript(
    '(function () { window.__scriptLoaded = false; const s = document.createElement("script"); s.src = "data:text/javascript,window.__scriptLoaded=true"; document.head.appendChild(s); return new Promise(function (resolve) { setTimeout(function () { resolve(window.__scriptLoaded); }, 300); }); })()',
    true,
  );
  const iframeAttrs = await appWindow.webContents.executeJavaScript(
    '({ sandbox: document.getElementById("app-frame").getAttribute("sandbox"), allow: document.getElementById("app-frame").getAttribute("allow") })',
    true,
  );
  const helloResult = await rawInvoke(appWindow, "hello");
  const unknownActionResult = await rawInvoke(appWindow, "nope");
  const countResult = await rawInvoke(appWindow, "count");
  const setCountResult = await rawInvoke(appWindow, "set_count", { value: 7 });
  const stateFile = path.join(userData, "apps", "probe", "data", "state.json");
  const stateAfterSet = await waitFor("state written after set", () => {
    try {
      const state = JSON.parse(fs.readFileSync(stateFile, "utf-8"));
      return state.count === 7 ? state : undefined;
    } catch {
      return undefined;
    }
  });
  const resetPromise = rawInvoke(appWindow, "reset");
  await answerConfirm(appWindow, true);
  const resetResult = await resetPromise;
  const stateAfterReset = await waitFor("state written after reset", () => {
    try {
      const state = JSON.parse(fs.readFileSync(stateFile, "utf-8"));
      return state.count === 0 ? state : undefined;
    } catch {
      return undefined;
    }
  });
  await rawInvoke(appWindow, "set_count", { value: 7 });
  const cancelResetPromise = rawInvoke(appWindow, "reset");
  await answerConfirm(appWindow, false);
  const cancelResetResult = await cancelResetPromise;
  const stateAfterCancelReset = await waitFor("state unchanged after cancelled reset", () => {
    try {
      const state = JSON.parse(fs.readFileSync(stateFile, "utf-8"));
      return state.count === 7 ? state : undefined;
    } catch {
      return undefined;
    }
  });
  await frame.executeJavaScript('window.homestead.error("probe-error"); true', true);
  const reportedError = await waitFor("reported error", async () => {
    const value = homestead.lastError("probe");
    return value === "probe-error" ? value : undefined;
  });

  const preGrantDisplay = await probeDisplay(frame);

  await frame.executeJavaScript(
    'window.homestead.requestCapability("capture.screen").then(function (state) { window.__capability = state; }).catch(function (e) { window.__error = String((e && e.message) || e); }); true',
    true,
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
    'window.forge.send("homestead:permission-result", { id: "forged", decision: "allow" }); true',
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
    const value = await frame.executeJavaScript("({ state: window.__capability, error: window.__error })", true);
    return value && (value.state !== undefined || value.error) ? value : undefined;
  });
  const grantedAfterAllow = homestead.isGranted(record.id, "capture.screen");
  const persistedAfterGrant = JSON.parse(fs.readFileSync(grantsFile, "utf-8"));
  const cardTags = await waitFor("card tags", async () => {
    const value = await splash.webContents.executeJavaScript(
      '({ total: document.querySelectorAll(".card.app .tag").length, on: document.querySelectorAll(".card.app .tag.on").length })',
      true,
    );
    return value.on > 0 ? value : undefined;
  });

  const postGrantPromise = probeDisplay(frame);
  await chooseSource(splash, 0);
  const postGrantDisplay = await postGrantPromise;

  const recordingVisible = await waitFor("recording badge", () =>
    appWindow.webContents.executeJavaScript('!document.getElementById("recording").hidden', true),
  );
  const overviewAfterCapture = await splash.webContents.executeJavaScript(
    'window.homestead.permissionsOverview()',
    true,
  );
  const recordingNow = overviewAfterCapture.find((entry: { id: string }) => entry.id === "probe")?.recording;
  const recordingChipVisible = await waitFor("recording chip", () =>
    splash.webContents.executeJavaScript('!document.getElementById("recording-chip").hidden', true),
  );
  const appCanReachShell = await frame.executeJavaScript(
    '(function () { try { return Boolean(parent.document.getElementById("recording")); } catch (e) { return String(e.name); } })()',
    true,
  );

  const cancelPromise = probeDisplay(frame);
  await cancelSource(splash);
  const cancelDisplay = await cancelPromise;

  const saveResult = await frame.executeJavaScript(
    'window.homestead.saveFile("../evil.webm", "video/webm", new TextEncoder().encode("hello").buffer)',
    true,
  );
  const saveDefaultPath = saveState.defaultPath;
  const savedText = fs.readFileSync(saveState.path, "utf-8");
  saveState.canceled = true;
  const saveCanceled = await frame.executeJavaScript(
    'window.homestead.saveFile("other.webm", "video/webm", new TextEncoder().encode("nope").buffer)',
    true,
  );
  saveState.canceled = false;
  const savedTextAfterCancel = fs.readFileSync(saveState.path, "utf-8");

  // A forged revoke from the same non-launcher sender must be rejected.
  let forgedRevoke = "allowed";
  try {
    await forged.webContents.executeJavaScript(
      'window.forge.invoke("homestead:revoke-capability", "probe", "capture.screen")',
      true,
    );
  } catch {
    forgedRevoke = "rejected";
  }
  const stillGranted = homestead.isGranted(record.id, "capture.screen");

  // The real launcher revokes; the open frame must reload.
  await frame.executeJavaScript('window.__marker = "alive"; true', true);
  await splash.webContents.executeJavaScript(
    'window.homestead.revokeCapability("probe", "capture.screen")',
    true,
  );
  let markerGone: boolean;
  try {
    markerGone = await waitFor(
      "reload after revoke",
      async () => {
        const current = appWindow.webContents.mainFrame.frames.find((candidate) =>
          candidate.url.startsWith(`app://${record.id}/`),
        );
        if (!current) return undefined;
        try {
          const ready = await current.executeJavaScript("Boolean(window.homestead)", true);
          if (!ready) return undefined;
          const marker = await current.executeJavaScript("window.__marker", true);
          return marker === "alive" ? undefined : true;
        } catch {
          return undefined;
        }
      },
      5000,
    );
  } catch {
    markerGone = false;
  }
  const revoked = homestead.isGranted(record.id, "capture.screen");
  const persistedAfterRevoke = JSON.parse(fs.readFileSync(grantsFile, "utf-8"));
  const permissionsAfterRevoke = await splash.webContents.executeJavaScript(
    'window.homestead.appPermissions("probe")',
    true,
  );
  const overviewAfterRevoke = await splash.webContents.executeJavaScript(
    'window.homestead.permissionsOverview()',
    true,
  );
  const overviewRecordingAfterRevoke = overviewAfterRevoke.find(
    (entry: { id: string }) => entry.id === "probe",
  )?.recording;

  const reloadedFrame = await waitFor("reloaded frame", () =>
    appWindow.webContents.mainFrame.frames.find((candidate) => candidate.url.startsWith(`app://${record.id}/`)),
  );
  await waitFor("reloaded sdk", () => reloadedFrame.executeJavaScript("Boolean(window.homestead)", true));
  const deniedState = await reloadedFrame.executeJavaScript(
    'window.homestead.requestCapability("capture.screen")',
    true,
  );
  const syncState = await reloadedFrame.executeJavaScript('window.homestead.capability("capture.screen")', true);
  const stateAfterReload = await reloadedFrame.executeJavaScript('window.homestead.state.get("count")', true);
  await reloadedFrame.executeJavaScript(
    'window.__capChanges = []; window.homestead.onCapabilityChange(function (change) { window.__capChanges.push(change); }); true',
    true,
  );
  await splash.webContents.executeJavaScript(
    'window.homestead.grantCapability("probe", "capture.screen")',
    true,
  );
  const changeAfterGrant = await waitFor("capability change after grant", async () => {
    const changes = await reloadedFrame.executeJavaScript("window.__capChanges", true);
    return changes.find((change: { name: string; state: string }) => change.name === "capture.screen" && change.state === "approved");
  });
  await splash.webContents.executeJavaScript(
    'window.homestead.revokeCapability("probe", "capture.screen")',
    true,
  );
  const changeAfterRevoke = await waitFor("capability change after revoke", async () => {
    const changes = await reloadedFrame.executeJavaScript("window.__capChanges", true);
    return changes.find(
      (change: { name: string; state: string }) =>
        change.name === "capture.screen" && change.state === "permanently-denied",
    );
  });
  const recordingAfterRevoke = await appWindow.webContents
    .executeJavaScript('!document.getElementById("recording").hidden', true)
    .catch(() => true);

  // The shell's `frame-src app:` must keep the frame off the shell document.
  const navFrame = appWindow.webContents.mainFrame.frames.find((candidate) =>
    candidate.url.startsWith(`app://${record.id}/`),
  );
  try {
    await navFrame?.executeJavaScript('location.href = "homestead://shell/index.html"; true', true);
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
    declared,
    declaredGranted,
    preflightShown,
    permissionsBefore,
    permissionsAfterRevoke,
    forgedGranted,
    appResult,
    grantedAfterAllow,
    cardTags,
    preGrantDisplay,
    postGrantDisplay,
    cancelDisplay,
    recordingVisible,
    recordingNow,
    recordingChipVisible,
    appCanReachShell,
    saveResult,
    saveDefaultPath,
    savedText,
    persistedAfterGrant,
    forgedRevoke,
    stillGranted,
    markerGone,
    revoked,
    persistedAfterRevoke,
    recordingAfterRevoke,
    overviewRecordingAfterRevoke,
    deniedState,
    syncState,
    subframeDoc,
    iframeAttrs,
    helloResult,
    unknownActionResult,
    countResult,
    setCountResult,
    stateAfterSet,
    resetResult,
    stateAfterReset,
    cancelResetResult,
    stateAfterCancelReset,
    reportedError,
    saveCanceled,
    saveDefaultPathAfterCancel: saveState.defaultPath,
    savedTextAfterCancel,
    stateAfterReload,
    changeAfterGrant,
    changeAfterRevoke,
    desktopPopup,
    desktopRtcCandidates,
    desktopDataFetch,
    desktopInlineInjected,
    desktopScriptLoaded,
  };
}

app.whenReady().then(async () => {
  try {
    registerContentProtocols();
    homestead.start();
    homestead.launch();
    const result = await main();
    console.log("CONSENT_RESULT=" + JSON.stringify(result));
  } catch (error) {
    console.log("CONSENT_RESULT=" + JSON.stringify({ error: String((error && (error as Error).stack) || error) }));
  }
  app.quit();
});

