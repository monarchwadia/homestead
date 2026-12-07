import { BrowserWindow } from "electron";
import path from "node:path";

// d~start(+splash_window, :splash.launch_menu)
function createSplashWindow() {
  const win = new BrowserWindow({
    width: 960,
    height: 640,
    minWidth: 720,
    minHeight: 520,
    show: false,
    title: "Homestead",
    icon: path.join(import.meta.dirname, "..", "assets", "icon.png"),
    backgroundColor: "#0b0f14",
    webPreferences: {
      preload: path.join(import.meta.dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.loadURL("homestead://splash/index.html");
  win.once("ready-to-show", () => win.show());
  return win;
}
// d~end(+splash_window)

export { createSplashWindow };
