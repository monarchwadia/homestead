// Integration harness for the application card's More actions menu.
import { app, BrowserWindow, protocol } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerContentProtocols } from "../../src/sandbox/protocol.ts";
import { createHomestead } from "../../src/app/homestead.ts";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const testRoot = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-menu-it-"));
const userData = path.join(testRoot, "userdata");
fs.mkdirSync(userData, { recursive: true });
app.setPath("userData", userData);
// Nothing listens here: the menu test must never call the real site.
process.env.HOMESTEAD_SITE_URL = "http://127.0.0.1:1";
fs.writeFileSync(
  path.join(userData, "account.json"),
  `${JSON.stringify({ username: "alice", token: "token-alice" })}\n`,
);
const homestead = createHomestead();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeout = 5000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await Promise.race([
      fn(),
      sleep(timeout - (Date.now() - start)).then(() => { throw new Error(`Timed out waiting for ${label}`); }),
    ]);
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function main() {
  const out: Record<string, unknown> = {};
  homestead.registerIpc();
  homestead.createApp("Alpha");
  homestead.createApp("Beta");
  const splash = await waitFor("splash window", async () => BrowserWindow.getAllWindows().find((win) => win.getTitle() === "Homestead"));
  const js = (code: string) => splash.webContents.executeJavaScript(code, true);
  await waitFor("two app cards", () => js('document.querySelectorAll(".card.app").length === 2'));
  out.menuButtons = await js('document.querySelectorAll(".card-menu-button").length');
  out.oldActions = await js('document.querySelectorAll(".card-actions").length');
  out.triggerLabel = await js('document.querySelector(".card-menu-button")?.getAttribute("aria-label") ?? ""');
  out.triggerText = await js('document.querySelector(".card-menu-button")?.textContent ?? ""');

  const card = (title: string) => `Array.from(document.querySelectorAll(".card.app")).find((c) => c.querySelector(".card-title").textContent === ${JSON.stringify(title)})`;
  const clickMenu = async (title: string) => js(`(${card(title)}).querySelector(".card-menu-button").click(); true`);
  const clickItem = async (title: string, label: string) => js(`Array.from((${card(title)}).querySelectorAll(".card-menu-item")).find((b) => b.querySelector(".card-menu-label").textContent === ${JSON.stringify(label)}).click(); true`);
  const menuOpen = async (title: string) => js(`!(${card(title)}).querySelector(".card-menu").hidden`);
  const expanded = async (title: string) => js(`(${card(title)}).querySelector(".card-menu-button").getAttribute("aria-expanded")`);

  const before = BrowserWindow.getAllWindows().length;
  await clickMenu("Alpha");
  out.openShowsMenu = await menuOpen("Alpha");
  out.expanded = await expanded("Alpha");
  out.didNotOpenApp = BrowserWindow.getAllWindows().length === before;
  out.labels = await js(`Array.from((${card("Alpha")}).querySelectorAll(".card-menu-label")).map((el) => el.textContent)`);

  await clickMenu("Beta");
  out.onlyOneOpen = (await menuOpen("Alpha")) === false && (await menuOpen("Beta")) === true;
  await js('document.querySelector(".tray-head").click(); true');
  out.outsideCloses = (await menuOpen("Beta")) === false;
  out.ariaClosed = (await expanded("Beta")) === "false";

  await clickMenu("Alpha");
  await js('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); true');
  out.escapeCloses = (await menuOpen("Alpha")) === false;
  out.escapeRefocuses = await js('document.activeElement === (' + card("Alpha") + ').querySelector(".card-menu-button")');

  await clickMenu("Alpha");
  await clickItem("Alpha", "Edit card");
  await waitFor("card editor sheet", () => js('document.getElementById("dialog").open === true'));
  out.editOpens = await js('document.querySelector("#dialog h2")?.textContent ?? ""');
  out.menuClosedAfterAction = (await menuOpen("Alpha")) === false;
  await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Cancel").click(); true');

  await clickMenu("Alpha");
  await clickItem("Alpha", "Permissions");
  await waitFor("permissions sheet", () => js('document.getElementById("dialog").open === true'));
  out.permissionsOpens = await js('document.querySelector("#dialog h2")?.textContent ?? ""');
  await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Close").click(); true');

  await clickMenu("Alpha");
  await clickItem("Alpha", "Publish to site");
  await waitFor("publish sheet", () =>
    js('document.getElementById("dialog").open && document.querySelector("#dialog h2")?.textContent === "Publish · Alpha"'),
  );
  out.publishOpens = await js('document.querySelector("#dialog h2")?.textContent ?? ""');
  out.publishFields = await js('document.querySelectorAll("#dialog input").length');
  out.publishNamesAccount = await js('document.querySelector("#dialog p")?.textContent ?? ""');
  out.publishOffline = await waitFor("the unreachable-site reason", () => js('document.querySelector("#dialog .error")?.textContent ?? ""'));
  out.publishOfflineDisabled = await js('document.querySelector("#dialog button.primary").disabled');
  await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Cancel").click(); true');

  await clickMenu("Beta");
  await clickItem("Beta", "Archive");
  await waitFor("Beta removed", () => js('Array.from(document.querySelectorAll(".card.app .card-title")).every((el) => el.textContent !== "Beta")'));
  out.archiveRemoves = await js('Array.from(document.querySelectorAll(".card.app .card-title")).map((el) => el.textContent)');
  out.exportItemPresent = out.labels instanceof Array && out.labels.includes("Export .egg");
  return out;
}

app.whenReady().then(async () => {
  try {
    registerContentProtocols();
    homestead.start();
    homestead.launch();
    console.log("MENU_RESULT=" + JSON.stringify(await main()));
  } catch (error) {
    console.log("MENU_RESULT=" + JSON.stringify({ error: String((error && (error as Error).stack) || error) }));
  }
  app.quit();
});
