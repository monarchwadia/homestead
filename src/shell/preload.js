const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("homestead", {
  goHome: () => ipcRenderer.send("homestead:go-home"),
  onInvoke: (handler) => {
    ipcRenderer.on("homestead:invoke", (_event, message) => handler(message));
  },
  invokeResult: (message) => ipcRenderer.send("homestead:invoke-result", message),
});
