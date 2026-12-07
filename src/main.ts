import { app, BrowserWindow, ipcMain, protocol, clipboard, dialog } from "electron";
import type { OpenDialogOptions } from "electron";
import fs from "node:fs";
import path from "node:path";
import { printLaunchBanner } from "./dev/index.ts";
import { listApps, createApp, getApp, setAppCard, archiveApp, rootDir, dataDir, codeDir } from "./store/index.ts";
import { readState, writeState } from "./store/state.ts";
import { exportApp, importApp } from "./store/archive.ts";
import { actionRequiresConfirmation } from "./sandbox/confirmation.ts";
import { validateActionInput } from "./sandbox/input.ts";
import { registerContentProtocols } from "./sandbox/protocol.ts";
import { createAppWindow } from "./sandbox/app_window.ts";
import { DebugLog, consoleEntry, errorEntry, networkEntry } from "./sandbox/debug.ts";
import { createSplashWindow } from "./splash/window.ts";
import { createTools } from "./mcp/tools.ts";
import { startMcpHost } from "./mcp/host.ts";
import { loadPort, savePort } from "./mcp/port.ts";
import { deriveAgentState } from "./mcp/status.ts";
import type { AgentState } from "./mcp/status.ts";

// Privileged schemes must be declared before the app is ready. `app://` serves
// isolated application content; `homestead://` serves Homestead's own UI.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

type AgentStatus = {
  state: AgentState;
  url: string | null;
  port: number;
  error: { message: string } | null;
};

type AgentHost = Awaited<ReturnType<typeof startMcpHost>>;

type PendingInvoke = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

type InvokeResult = { id: string; ok: boolean; value?: unknown; error?: string };

let agentHost: AgentHost | null = null;
let agentError: { message: string } | null = null;
let agentAttaching = false;
let agentTargetPort: number | null = null;
const pendingInvokes = new Map<string, PendingInvoke>();
const appStates = new Map<string, Record<string, unknown>>();
const appErrors = new Map<string, string>();
const debugLogs = new Map<string, DebugLog>();

function broadcastAppsChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send("homestead:apps-changed");
  }
}

function broadcastAgentChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send("homestead:agent-changed");
  }
}

function registerIpc() {
  ipcMain.handle("homestead:version", () => app.getVersion());
  ipcMain.handle("homestead:list-apps", () => listApps());

  ipcMain.handle("homestead:create-app", (_event, name: string) => {
    const record = createApp(name);
    openAppWindow(record);
    broadcastAppsChanged();
    return record;
  });

  ipcMain.handle("homestead:set-app-card", (_event, id: string, patch: Parameters<typeof setAppCard>[1]) => {
    const card = setAppCard(id, patch);
    broadcastAppsChanged();
    return card;
  });

  ipcMain.handle("homestead:export-app", async (event, id: string) => {
    const record = getApp(id);
    if (!record) throw new Error("Unknown application.");
    const win = BrowserWindow.fromWebContents(event.sender);
    const safeName = record.name.replace(/[\\/:*?"<>|]/g, "").trim() || "application";
    const options = {
      title: "Export application",
      defaultPath: `${safeName}.egg`,
      filters: [{ name: "Homestead app", extensions: ["egg"] }],
    };
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { canceled: true };
    fs.writeFileSync(result.filePath, exportApp(rootDir(), id));
    return { canceled: false, filePath: result.filePath };
  });

  ipcMain.handle("homestead:import-app", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options: OpenDialogOptions = {
      title: "Import application",
      properties: ["openFile"],
      filters: [{ name: "Homestead app", extensions: ["egg"] }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return { canceled: true };
    const record = importApp(rootDir(), fs.readFileSync(result.filePaths[0]));
    broadcastAppsChanged();
    return { canceled: false, app: record };
  });

  ipcMain.handle("homestead:archive-app", (_event, id: string, archived: boolean) => {
    const record = archiveApp(id, archived);
    broadcastAppsChanged();
    return record;
  });

  ipcMain.handle("homestead:open-app", (_event, id: string) => {
    const record = getApp(id);
    if (record) openAppWindow(record);
    return record;
  });

  // d~start(+app_devtools, :sandbox.devtools)
  ipcMain.on("homestead:toggle-devtools", (event) => {
    BrowserWindow.fromWebContents(event.sender)?.webContents.toggleDevTools();
  });
  // d~end(+app_devtools)

  ipcMain.on("homestead:go-home", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.close();
    const splash = BrowserWindow.getAllWindows().find((w) => w.getTitle() === "Homestead");
    if (splash) splash.focus();
  });

  ipcMain.handle("homestead:agent-info", () => agentStatus());

  ipcMain.handle("homestead:set-agent-port", async (_event, port: unknown) => {
    const value = Number(port);
    if (!Number.isInteger(value) || value < 0 || value > 65535) {
      agentError = { message: "Port must be a whole number from 0 to 65535." };
      broadcastAgentChanged();
      return agentStatus();
    }
    const status = await startAgentServerOn(value);
    if (!status.error) savePort(app.getPath("userData"), value);
    return status;
  });

  ipcMain.handle("homestead:copy", (_event, text: unknown) => {
    clipboard.writeText(String(text ?? ""));
    return true;
  });

  ipcMain.on("homestead:invoke-result", (_event, message: InvokeResult) => {
    const pending = pendingInvokes.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingInvokes.delete(message.id);
    if (message.ok) pending.resolve(message.value);
    else pending.reject(new Error(message.error || "The action failed."));
  });

  ipcMain.on("homestead:app-error", (_event, app: string, message: string) => {
    appErrors.set(app, String(message));
    console.error(`[app ${app}] ${message}`);
  });

  ipcMain.handle("homestead:get-state", (_event, app: string) => getAppState(app));
  ipcMain.handle("homestead:set-state", (_event, app: string, key: string, value: unknown) => {
    const state = getAppState(app);
    state[key] = value;
    writeState(dataDir(app), state);
    return true;
  });
}

function getAppState(app: string): Record<string, unknown> {
  let state = appStates.get(app);
  if (!state) {
    state = readState(dataDir(app));
    appStates.set(app, state);
  }
  return state;
}

function openAppWindow(record: { id: string; name: string }): BrowserWindow {
  const win = createAppWindow(record);
  startDebugCapture(win, record.id);
  return win;
}

// d~start(+debug_capture_host, :sandbox.debug_capture)
function startDebugCapture(win: BrowserWindow, app: string): void {
  const log = new DebugLog();
  debugLogs.set(app, log);
  const appSession = win.webContents.session;
  const urls = { urls: ["http://*/*", "https://*/*"] };

  // console-message sees the app's frame too, unlike a debugger attached to the
  // shell, because the app runs in a cross-origin iframe.
  const onConsole = (_event: unknown, level: unknown, message: unknown) => log.push(consoleEntry(level, message));
  const onFail = (_event: unknown, code: unknown, description: unknown) =>
    log.push(errorEntry(`Failed to load: ${String(description || code)}`));
  const onGone = (_event: unknown, details: { reason?: string }) =>
    log.push(errorEntry(`Renderer gone: ${details?.reason || "unknown"}`));
  const onCompleted = (details: Parameters<typeof networkEntry>[0]) => {
    const entry = networkEntry(details);
    if (entry) log.push(entry);
  };
  const onError = (details: Parameters<typeof networkEntry>[0]) => {
    const entry = networkEntry(details);
    if (entry) log.push(entry);
  };

  win.webContents.on("console-message", onConsole);
  win.webContents.on("did-fail-load", onFail);
  win.webContents.on("render-process-gone", onGone);
  appSession.webRequest.onCompleted(urls, onCompleted);
  appSession.webRequest.onErrorOccurred(urls, onError);

  win.webContents.once("destroyed", () => {
    win.webContents.removeListener("console-message", onConsole);
    win.webContents.removeListener("did-fail-load", onFail);
    win.webContents.removeListener("render-process-gone", onGone);
    appSession.webRequest.onCompleted(urls, null);
    appSession.webRequest.onErrorOccurred(urls, null);
    debugLogs.delete(app);
  });
}
// d~end(+debug_capture_host)

function appWindowFor(id: string): BrowserWindow | null {
  const record = getApp(id);
  if (!record) return null;
  return BrowserWindow.getAllWindows().find((win) => win.getTitle() === record.name) || null;
}

// d~start(+invoke_app_host, :mcp.app_invoke)
async function invokeApplication(app: string, action: string, input: unknown): Promise<unknown> {
  const win = appWindowFor(app);
  if (!win) throw new Error(`Application "${app}" is not open.`);

  const contract = readContract(app);
  const inputError = validateActionInput(contract, action, input);
  if (inputError) throw new Error(inputError);

  if (actionRequiresConfirmation(contract, action)) {
    const ok = await confirmWithShell(win, "Confirm action", `The agent asks to run "${action}".`);
    if (!ok) throw new Error("The user canceled the action.");
  }

  const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingInvokes.delete(id);
      reject(new Error("The application did not answer in time."));
    }, 5000);
    pendingInvokes.set(id, { resolve, reject, timer });
    win.webContents.send("homestead:invoke", { id, action, input });
  });
}
// d~end(+invoke_app_host)

function readContract(app: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(path.join(codeDir(app), "homestead.json"), "utf-8"));
  } catch {
    return null;
  }
}

// d~start(+confirm_host, :sandbox.confirmation)
function confirmWithShell(win: BrowserWindow, title: string, content: string): Promise<boolean> {
  const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return new Promise((resolve) => {
    const listener = (_event: unknown, message: { id: string; ok: boolean }) => {
      if (message.id !== id) return;
      ipcMain.off("homestead:confirm-result", listener);
      resolve(message.ok);
    };
    ipcMain.on("homestead:confirm-result", listener);
    win.webContents.send("homestead:confirm", { id, title, content });
  });
}
// d~end(+confirm_host)

// d~start(+read_app_state_host, :mcp.app_read_state)
function readApplicationState(app: string, key: string): Promise<unknown> {
  return invokeApplication(app, "__state_get", { key });
}
// d~end(+read_app_state_host)

// d~start(+reload_app_host, :mcp.reload_app)
function reloadApplication(id: string): void {
  const win = appWindowFor(id);
  if (!win) throw new Error(`Application "${id}" is not open.`);
  win.webContents.reload();
}
// d~end(+reload_app_host)

// d~start(+eval_app_host, :mcp.app_eval)
async function evalApplication(app: string, code: string): Promise<unknown> {
  const win = appWindowFor(app);
  if (!win) throw new Error(`Application "${app}" is not open.`);
  const prefix = `app://${app}/`;
  const frame = win.webContents.mainFrame.frames.find((candidate) => candidate.url.startsWith(prefix));
  if (!frame) throw new Error(`Application "${app}" is not ready.`);

  const value = await frame.executeJavaScript(code, true);
  try {
    JSON.stringify(value);
    return value;
  } catch {
    return String(value);
  }
}
// d~end(+eval_app_host)

// d~start(+screenshot_app_host, :mcp.screenshot_app)
async function screenshotApplication(id: string): Promise<{ mimeType: string; data: string }> {
  const win = appWindowFor(id);
  if (!win) throw new Error(`Application "${id}" is not open.`);

  // capturePage can fail on the first attempt while the window's visuals are
  // still warming up, so retry a few times before giving up.
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const image = await win.webContents.capturePage();
      return { mimeType: "image/png", data: image.toPNG().toString("base64") };
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw lastError;
}
// d~end(+screenshot_app_host)

function agentStatus(): AgentStatus {
  return {
    state: deriveAgentState({ attaching: agentAttaching, attached: agentHost !== null, errored: agentError !== null }),
    url: agentHost ? agentHost.url : null,
    port: agentHost ? agentHost.port : (agentTargetPort ?? loadPort(app.getPath("userData"))),
    error: agentError,
  };
}

async function startAgentServerOn(port: number): Promise<AgentStatus> {
  agentAttaching = true;
  agentTargetPort = port;
  broadcastAgentChanged();
  if (agentHost) {
    await agentHost.close();
    agentHost = null;
  }

  const tools = createTools({
    root: rootDir(),
    reloadApp: reloadApplication,
    screenshotApp: screenshotApplication,
    invokeApp: invokeApplication,
    readState: readApplicationState,
    evalApp: evalApplication,
    debugLog: (app, limit) => {
      const log = debugLogs.get(app);
      if (!log) throw new Error(`Application "${app}" is not open.`);
      return log.list(limit);
    },
    lastError: (app) => appErrors.get(app),
    isOpen: (app) => appWindowFor(app) !== null,
    appsChanged: broadcastAppsChanged,
  });

  try {
    agentHost = await startMcpHost({ tools, port });
    agentError = null;
  } catch (error) {
    agentHost = null;
    const err = error as { code?: string; message?: string };
    agentError = {
      message: err.code === "EADDRINUSE" ? `Port ${port} is already in use.` : (err.message ?? String(error)),
    };
  }

  agentAttaching = false;
  broadcastAgentChanged();
  if (!app.isPackaged && agentHost) {
    console.log(`Homestead MCP server: ${agentHost.url}`);
  }
  return agentStatus();
}

async function startAgentServer(): Promise<AgentStatus> {
  return startAgentServerOn(loadPort(app.getPath("userData")));
}

// d~start(+window, :main.main_window)
function launch(): BrowserWindow {
  const splash = createSplashWindow();
  splash.webContents.once("did-finish-load", () => {
    if (!app.isPackaged) printLaunchBanner();
  });
  return splash;
}
// d~end(+window)

app.whenReady().then(() => {
  registerContentProtocols();
  registerIpc();
  launch();
  startAgentServer();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) launch();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
