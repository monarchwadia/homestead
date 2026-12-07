import { BrowserWindow, session } from "electron";
import path from "node:path";
import { hardenSession } from "./security.ts";
import { registerContentProtocols } from "./protocol.ts";
import { appHealth } from "../store/health.ts";
import { appDir } from "../store/index.ts";

type AppRecord = { id: string; name: string };

// d~start(+app_window, :sandbox.local_isolation)
function createAppWindow(record: AppRecord) {
  const partition = `persist:homestead-app-${record.id}`;
  const appSession = session.fromPartition(partition);
  hardenSession(appSession);
  registerContentProtocols(appSession);

  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 640,
    minHeight: 480,
    title: record.name,
    icon: path.join(import.meta.dirname, "..", "assets", "icon.png"),
    backgroundColor: "#0d1117",
    webPreferences: {
      partition,
      preload: path.join(import.meta.dirname, "..", "shell", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  const health = appHealth(appDir(record.id));
  const status = health.broken ? `&status=broken&reason=${encodeURIComponent(health.reason || "")}` : "";
  win.loadURL(
    `homestead://shell/index.html?app=${encodeURIComponent(record.id)}&name=${encodeURIComponent(record.name)}${status}`
  );

  return win;
}
// d~end(+app_window)

export { createAppWindow };
