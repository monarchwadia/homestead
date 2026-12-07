import { app, BrowserWindow, ipcMain, protocol, clipboard } from "electron";
import { printLaunchBanner } from "./dev/index.ts";
import { listApps, createApp, getApp, rootDir } from "./store/index.ts";
import { registerContentProtocols } from "./sandbox/protocol.ts";
import { createAppWindow } from "./sandbox/app_window.ts";
import { createSplashWindow } from "./splash/window.ts";
import { createTools } from "./mcp/tools.ts";
import { startMcpHost } from "./mcp/host.ts";
import { loadPort, savePort } from "./mcp/port.ts";

// Privileged schemes must be declared before the app is ready. `app://` serves
// isolated application content; `homestead://` serves Homestead's own UI.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

type AgentStatus = {
  url: string | null;
  port: number;
  error: { message: string } | null;
};

type AgentHost = Awaited<ReturnType<typeof startMcpHost>>;

let agentHost: AgentHost | null = null;
let agentError: { message: string } | null = null;

function registerIpc() {
  ipcMain.handle("homestead:list-apps", () => listApps());

  ipcMain.handle("homestead:create-app", (_event, name: string) => {
    const record = createApp(name);
    createAppWindow(record);
    return record;
  });

  ipcMain.handle("homestead:open-app", (_event, id: string) => {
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

  ipcMain.handle("homestead:set-agent-port", async (_event, port: unknown) => {
    const value = Number(port);
    if (!Number.isInteger(value) || value < 0 || value > 65535) {
      agentError = { message: "Port must be a whole number from 0 to 65535." };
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
}

function appWindowFor(id: string): BrowserWindow | null {
  const record = getApp(id);
  if (!record) return null;
  return BrowserWindow.getAllWindows().find((win) => win.getTitle() === record.name) || null;
}

// d~start(+reload_app_host, :mcp.reload_app)
function reloadApplication(id: string): void {
  const win = appWindowFor(id);
  if (!win) throw new Error(`Application "${id}" is not open.`);
  win.webContents.reload();
}
// d~end(+reload_app_host)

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
    url: agentHost ? agentHost.url : null,
    port: agentHost ? agentHost.port : loadPort(app.getPath("userData")),
    error: agentError,
  };
}

async function startAgentServerOn(port: number): Promise<AgentStatus> {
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
    const err = error as { code?: string; message?: string };
    agentError = {
      message: err.code === "EADDRINUSE" ? `Port ${port} is already in use.` : (err.message ?? String(error)),
    };
  }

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
