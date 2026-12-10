import { app, BrowserWindow, protocol } from "electron";
import { registerContentProtocols } from "./sandbox/protocol.ts";
import { createHomestead } from "./app/homestead.ts";

// Privileged schemes must be declared before the app is ready. `app://` serves
// isolated application content; `homestead://` serves Homestead's own UI.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const homestead = createHomestead();

app.whenReady().then(() => {
  registerContentProtocols();
  homestead.start();
  homestead.registerIpc();
  homestead.launch();
  homestead.startAgentServer();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) homestead.launch();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
