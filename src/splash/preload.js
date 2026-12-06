const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("homestead", {
  listApps: () => ipcRenderer.invoke("homestead:list-apps"),
  createApp: (name) => ipcRenderer.invoke("homestead:create-app", name),
  openApp: (id) => ipcRenderer.invoke("homestead:open-app", id),
  agentInfo: () => ipcRenderer.invoke("homestead:agent-info"),
  setAgentPort: (port) => ipcRenderer.invoke("homestead:set-agent-port", port),
  copy: (text) => ipcRenderer.invoke("homestead:copy", text),
});
