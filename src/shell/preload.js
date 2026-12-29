const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("homestead", {
  goHome: () => ipcRenderer.send("homestead:go-home"),
  // d~start(+desktop_first_edit_agent, :manage-apps.desktop_first_edit)
  agentInfo: () => ipcRenderer.invoke("homestead:agent-info"),
  // d~end(+desktop_first_edit_agent)
  toggleDevTools: () => ipcRenderer.send("homestead:toggle-devtools"),
  openPermissions: () => ipcRenderer.invoke("homestead:open-permissions"),
  onRecording: (handler) => {
    ipcRenderer.on("homestead:recording", (_event, message) => handler(message));
  },
  onInvoke: (handler) => {
    ipcRenderer.on("homestead:invoke", (_event, message) => handler(message));
  },
  invokeResult: (message) => ipcRenderer.send("homestead:invoke-result", message),
  getState: (app) => ipcRenderer.invoke("homestead:get-state", app),
  setState: (app, key, value) => ipcRenderer.invoke("homestead:set-state", app, key, value),
  appCapabilities: (app) => ipcRenderer.invoke("homestead:app-capabilities", app),
  appPermissionRows: () => ipcRenderer.invoke("homestead:app-permission-rows"),
  onCapabilityChanged: (handler) => {
    ipcRenderer.on("homestead:capability-changed", (_event, message) => handler(message));
  },
  requestCapability: (name) => ipcRenderer.invoke("homestead:request-capability", name),
  saveFile: (name, mimeType, data) => ipcRenderer.invoke("homestead:save-file", name, mimeType, data),
  onConfirm: (handler) => {
    ipcRenderer.on("homestead:confirm", (_event, message) => handler(message));
  },
  confirmResult: (message) => ipcRenderer.send("homestead:confirm-result", message),
  appError: (app, message) => ipcRenderer.send("homestead:app-error", app, message),
});
