const { BrowserWindow } = require("electron");
const path = require("node:path");

// d~start(+splash_window, :splash.launch_menu)
function createSplashWindow() {
  const win = new BrowserWindow({
    width: 960,
    height: 640,
    minWidth: 720,
    minHeight: 520,
    show: false,
    title: "Homestead",
    backgroundColor: "#0b0f14",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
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

module.exports = { createSplashWindow };
