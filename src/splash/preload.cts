const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("homestead", {
  listApps: () => ipcRenderer.invoke("homestead:list-apps"),
  createApp: (name: string) => ipcRenderer.invoke("homestead:create-app", name),
  openApp: (id: string) => ipcRenderer.invoke("homestead:open-app", id),
  agentInfo: () => ipcRenderer.invoke("homestead:agent-info"),
  setAgentPort: (port: number) => ipcRenderer.invoke("homestead:set-agent-port", port),
  copy: (text: string) => ipcRenderer.invoke("homestead:copy", text),
});
