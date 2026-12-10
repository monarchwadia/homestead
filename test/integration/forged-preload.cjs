const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("forge", {
  send: (channel, payload) => ipcRenderer.send(channel, payload),
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
});
