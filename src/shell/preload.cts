const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("homestead", {
  goHome: () => ipcRenderer.send("homestead:go-home"),
});
