import { app, BrowserWindow, dialog, protocol } from "electron";
import fs from "node:fs";
import path from "node:path";
import { registerContentProtocols } from "./sandbox/protocol.ts";
import { importUrlFromLink } from "./app/deep_link.ts";
import { createHomestead } from "./app/homestead.ts";

// Privileged schemes must be declared before the app is ready. `app://` serves
// isolated application content; `homestead://` serves Homestead's own UI.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const homestead = createHomestead();
const pendingFiles: string[] = [];
const pendingLinks: string[] = [];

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

function linkFromArgs(argv: string[]): string | undefined {
  return argv.find((arg) => importUrlFromLink(arg) !== undefined);
}

function openLink(link: string): void {
  void homestead.importAppLink(link).catch((error: unknown) => {
    dialog.showErrorBox("Could not import that app", String((error as { message?: string })?.message || error));
  });
}

app.on("open-file", (event, filePath) => {
  event.preventDefault();
  pendingFiles.push(filePath);
});

app.on("open-url", (event, url) => {
  event.preventDefault();
  pendingLinks.push(url);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    const filePath = eggFromArgs(argv);
    if (filePath) openEgg(filePath);
    const link = linkFromArgs(argv);
    if (link) openLink(link);
    const win = BrowserWindow.getAllWindows()[0];
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
}

app.whenReady().then(() => {
  const fromArgs = eggFromArgs(process.argv);
  if (fromArgs) pendingFiles.push(fromArgs);
  const linkFromArgv = linkFromArgs(process.argv);
  if (linkFromArgv) pendingLinks.push(linkFromArgv);
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient("homestead", process.execPath, [path.resolve(process.argv[1])]);
  } else {
    app.setAsDefaultProtocolClient("homestead");
  }
  registerContentProtocols();
  homestead.start();
  homestead.registerIpc();
  homestead.launch();
  homestead.startAgentServer();
  for (const filePath of pendingFiles.splice(0)) openEgg(filePath);
  for (const link of pendingLinks.splice(0)) openLink(link);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) homestead.launch();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
