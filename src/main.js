const { app, BrowserWindow, ipcMain, protocol, clipboard } = require("electron");
const { printLaunchBanner } = require("./dev");
const { listApps, createApp, getApp, rootDir } = require("./store");
const { registerContentProtocols } = require("./sandbox/protocol");
const { createAppWindow } = require("./sandbox/app_window");
const { createSplashWindow } = require("./splash/window");
const { createTools } = require("./mcp/tools");
const { startMcpHost } = require("./mcp/host");
const { loadPort, savePort } = require("./mcp/port");

// Privileged schemes must be declared before the app is ready. `app://` serves
// isolated application content; `homestead://` serves Homestead's own UI.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let agentHost = null;
let agentError = null;

function registerIpc() {
  ipcMain.handle("homestead:list-apps", () => listApps());

  ipcMain.handle("homestead:create-app", (_event, name) => {
    const record = createApp(name);
    createAppWindow(record);
    return record;
  });

  ipcMain.handle("homestead:open-app", (_event, id) => {
    const record = getApp(id);
    if (record) createAppWindow(record);
    return record;
  });

  ipcMain.on("homestead:go-home", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) win.close();
    const splash = BrowserWindow.getAllWindows().find((w) => w.getTitle() === "Homestead");
    if (splash) splash.focus();
  });

  ipcMain.handle("homestead:agent-info", () => agentStatus());

  ipcMain.handle("homestead:set-agent-port", async (_event, port) => {
    const value = Number(port);
    if (!Number.isInteger(value) || value < 0 || value > 65535) {
      agentError = { message: "Port must be a whole number from 0 to 65535." };
      return agentStatus();
    }
    const status = await startAgentServerOn(value);
    if (!status.error) savePort(app.getPath("userData"), value);
    return status;
  });

  ipcMain.handle("homestead:copy", (_event, text) => {
    clipboard.writeText(String(text ?? ""));
    return true;
  });
}

function appWindowFor(id) {
  const record = getApp(id);
  if (!record) return null;
  return BrowserWindow.getAllWindows().find((win) => win.getTitle() === record.name) || null;
}

// d~start(+reload_app_host, :mcp.reload_app)
function reloadApplication(id) {
  const win = appWindowFor(id);
  if (!win) throw new Error(`Application "${id}" is not open.`);
  win.webContents.reload();
}
// d~end(+reload_app_host)

// d~start(+screenshot_app_host, :mcp.screenshot_app)
async function screenshotApplication(id) {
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

function agentStatus() {
  return {
    url: agentHost ? agentHost.url : null,
    port: agentHost ? agentHost.port : loadPort(app.getPath("userData")),
    error: agentError,
  };
}

async function startAgentServerOn(port) {
  if (agentHost) {
    await agentHost.close();
    agentHost = null;
  }

  const tools = createTools({
    root: rootDir(),
    reloadApp: reloadApplication,
    screenshotApp: screenshotApplication,
  });

  try {
    agentHost = await startMcpHost({ tools, port });
    agentError = null;
  } catch (error) {
    agentError = {
      message: error.code === "EADDRINUSE" ? `Port ${port} is already in use.` : error.message,
    };
  }

  if (!app.isPackaged && agentHost) {
    console.log(`Homestead MCP server: ${agentHost.url}`);
  }
  return agentStatus();
}

async function startAgentServer() {
  return startAgentServerOn(loadPort(app.getPath("userData")));
}

// d~start(+window, :main.main_window)
function launch() {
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
