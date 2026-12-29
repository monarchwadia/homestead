const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("homestead", {
  version: () => ipcRenderer.invoke("homestead:version"),
  listApps: () => ipcRenderer.invoke("homestead:list-apps"),
  createApp: (name) => ipcRenderer.invoke("homestead:create-app", name),
  openApp: (id) => ipcRenderer.invoke("homestead:open-app", id),
  setAppCard: (id, patch) => ipcRenderer.invoke("homestead:set-app-card", id, patch),
  archiveApp: (id, archived) => ipcRenderer.invoke("homestead:archive-app", id, archived),
  exportApp: (id) => ipcRenderer.invoke("homestead:export-app", id),
  // d~start(+publish_preload, :splash.publish_sheet)
  publishStatus: (id) => ipcRenderer.invoke("homestead:publish-status", id),
  publishApp: (id, visibility) => ipcRenderer.invoke("homestead:publish-app", id, visibility),
  // d~end(+publish_preload)
  // d~start(+published_preload, :manage-apps.own_published_apps, :splash.published_apps)
  publishedApps: () => ipcRenderer.invoke("homestead:published-apps"),
  deletePublished: (id) => ipcRenderer.invoke("homestead:delete-published", id),
  openPublished: (url) => ipcRenderer.invoke("homestead:open-published", url),
  // d~end(+published_preload)
  // d~start(+published_permissions_preload, :manage-apps.published_permissions, :splash.published_permissions)
  publishedPermissions: (id) => ipcRenderer.invoke("homestead:published-permissions", id),
  setPublishedPermission: (id, capability, action) =>
    ipcRenderer.invoke("homestead:set-published-permission", id, capability, action),
  // d~end(+published_permissions_preload)
  signIn: (username, password) => ipcRenderer.invoke("homestead:sign-in", username, password),
  signOut: () => ipcRenderer.invoke("homestead:sign-out"),
  // d~start(+account_signup_preload, :main.account_session, :manage-account.account_access, :splash.account_control)
  signUp: (username, password) => ipcRenderer.invoke("homestead:sign-up", username, password),
  // d~end(+account_signup_preload)
  account: () => ipcRenderer.invoke("homestead:account"),
  importApp: () => ipcRenderer.invoke("homestead:import-app"),
  // d~start(+app_import_url_preload, :manage-apps.edit_app, :main.app_links, :splash.launch_menu)
  importAppUrl: (url) => ipcRenderer.invoke("homestead:import-app-url", url),
  // d~end(+app_import_url_preload)
  onAppsChanged: (handler) => {
    ipcRenderer.on("homestead:apps-changed", () => handler());
  },
  onAgentChanged: (handler) => {
    ipcRenderer.on("homestead:agent-changed", () => handler());
  },
  agentInfo: () => ipcRenderer.invoke("homestead:agent-info"),
  setAgentPort: (port) => ipcRenderer.invoke("homestead:set-agent-port", port),
  copy: (text) => ipcRenderer.invoke("homestead:copy", text),
  onPermissionRequest: (handler) => {
    ipcRenderer.on("homestead:permission-request", (_event, message) => handler(message));
  },
  permissionResult: (message) => ipcRenderer.send("homestead:permission-result", message),
  onSourcePickRequest: (handler) => {
    ipcRenderer.on("homestead:source-pick-request", (_event, message) => handler(message));
  },
  sourcePickResult: (message) => ipcRenderer.send("homestead:source-pick-result", message),
  appPermissions: (id) => ipcRenderer.invoke("homestead:app-permissions", id),
  permissionsOverview: () => ipcRenderer.invoke("homestead:permissions-overview"),
  grantCapability: (id, capability) => ipcRenderer.invoke("homestead:grant-capability", id, capability),
  revokeCapability: (id, capability) => ipcRenderer.invoke("homestead:revoke-capability", id, capability),
  resetCapability: (id, capability) => ipcRenderer.invoke("homestead:reset-capability", id, capability),
  stopRecording: (id) => ipcRenderer.invoke("homestead:stop-recording", id),
  onOpenPermissions: (handler) => {
    ipcRenderer.on("homestead:open-permissions", (_event, message) => handler(message));
  },
});
