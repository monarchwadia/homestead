const { BrowserWindow, session } = require("electron");
const path = require("node:path");
const { hardenSession } = require("./security");
const { registerContentProtocols } = require("./protocol");

// d~start(+app_window, :sandbox.local_isolation)
function createAppWindow(record) {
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
    backgroundColor: "#0d1117",
    webPreferences: {
      partition,
      preload: path.join(__dirname, "..", "shell", "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.loadURL(
    `homestead://shell/index.html?app=${encodeURIComponent(record.id)}&name=${encodeURIComponent(record.name)}`
  );

  return win;
}
// d~end(+app_window)

module.exports = { createAppWindow };
