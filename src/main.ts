import { app, BrowserWindow, dialog, protocol } from "electron";
import fs from "node:fs";
import { registerContentProtocols } from "./sandbox/protocol.ts";
import { createHomestead } from "./app/homestead.ts";

// Privileged schemes must be declared before the app is ready. `app://` serves
// isolated application content; `homestead://` serves Homestead's own UI.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const homestead = createHomestead();
const pendingFiles: string[] = [];

function eggFromArgs(argv: string[]): string | undefined {
  return argv.find((arg) => arg.toLowerCase().endsWith(".egg") && fs.existsSync(arg));
}

function openEgg(filePath: string): void {
  try {
    homestead.importAppFile(filePath);
  } catch (error) {
    dialog.showErrorBox("Could not open that egg", String((error as { message?: string })?.message || error));
  }
}

app.on("open-file", (event, filePath) => {
  event.preventDefault();
  pendingFiles.push(filePath);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    const filePath = eggFromArgs(argv);
    if (filePath) openEgg(filePath);
    const win = BrowserWindow.getAllWindows()[0];
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
}

app.whenReady().then(() => {
  const fromArgs = eggFromArgs(process.argv);
  if (fromArgs) pendingFiles.push(fromArgs);
  registerContentProtocols();
  homestead.start();
  homestead.registerIpc();
  homestead.launch();
  homestead.startAgentServer();
  for (const filePath of pendingFiles.splice(0)) openEgg(filePath);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) homestead.launch();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
