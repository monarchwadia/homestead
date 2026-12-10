const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("forge", {
  send: (channel, payload) => ipcRenderer.send(channel, payload),
});
