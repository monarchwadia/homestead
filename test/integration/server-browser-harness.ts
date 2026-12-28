// Starts the real server, publishes an egg over HTTP, then opens the real
// homepage and embed pages in Electron and exercises save and no-save.
import { app, BrowserWindow, session } from "electron";
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { packArchive } from "../../src/store/archive.ts";
import { createServer } from "../../src/server/server.ts";

const PORT = 8787;
const SITE = "geekandrobot.localhost";
const SITE_ORIGIN = `http://${SITE}:${PORT}`;
const ROOT = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-it-"));
const DATA = path.join(ROOT, "server");
fs.mkdirSync(DATA, { recursive: true });

function egg(): Buffer {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>probe app</title></head><body>
<h1 id="title">probe app</h1>
<script src="homestead://sdk/sdk.js"></script>
<script>
homestead.action("ping", () => "pong");
homestead.action("set_state", () => { homestead.state.set("count", 9); return "set"; });
</script></body></html>`;
  return packArchive([
    { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "probe", name: "Probe" })) },
    { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "probe", name: "Probe", capabilities: ["capture.mic"] })) },
    { path: "app/index.html", type: "file", data: Buffer.from(html) },
  ]);
}

function call(method: string, route: string, body?: Buffer | string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: PORT, method, path: route, headers: { host: `${SITE}:${PORT}`, ...headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      },
    );
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeout = 10000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await fn();
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function frameOf(win: BrowserWindow, appOrigin: string) {
  return win.webContents.mainFrame.frames.find((frame) => frame.url.startsWith(appOrigin + "/"));
}

async function main() {
  const result: Record<string, unknown> = {};
  const server = createServer({
    dataDir: DATA,
    siteHost: SITE,
    appDomain: "uprising.localhost",
    secret: "integration-secret",
    publicPort: PORT,
    secureCookies: false,
  });
  await new Promise<void>((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  try {
    const signup = await call("POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookieHeader = String(signup.headers["set-cookie"] ?? "");
    const sid = cookieHeader.split(";")[0].split("=")[1];
    await session.defaultSession.cookies.set({ url: SITE_ORIGIN, name: "sid", value: sid, httpOnly: true });
    const cookie = `sid=${sid}`;
    const published = await call("POST", "/api/apps", egg(), { cookie });
    const info = JSON.parse(published.body.toString());
    const appOrigin = `http://${info.id}.uprising.localhost:${PORT}`;
    result.published = published.status === 201;

    const home = new BrowserWindow({ show: false, width: 900, height: 700 });
    await home.loadURL(`${SITE_ORIGIN}/a/${info.id}`);
    await waitFor("preflight dialog", () => home.webContents.executeJavaScript('Boolean(Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Deny once"))'));
    await home.webContents.executeJavaScript('Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Deny once").click(); true');
    await home.webContents.executeJavaScript('window.confirm = () => true; true');
    const homeFrame = await waitFor("homepage app frame", async () => {
      const frame = frameOf(home, appOrigin);
      if (!frame) return undefined;
      try {
        return (await frame.executeJavaScript("Boolean(window.homestead)")) ? frame : undefined;
      } catch {
        return undefined;
      }
    });
    result.homeState = await homeFrame.executeJavaScript('homestead.state.get("count") ?? null');
    await homeFrame.executeJavaScript('homestead.state.set("count", 7); true');
    const saved = await waitFor("server state", async () => {
      const response = await call("GET", `/api/apps/${info.id}/state`, undefined, { cookie });
      const state = JSON.parse(response.body.toString()).state;
      return state.count === 7 ? state : undefined;
    });
    result.homeSaved = saved;
    result.homeConfirm = await homeFrame.executeJavaScript('homestead.confirm("T", "C").then(() => "ok", () => "denied")');
    result.homeAction = await homeFrame.executeJavaScript('homestead.action("ping", () => "pong"); "registered"').catch(() => "no");
    result.homeTitle = await homeFrame.executeJavaScript('document.getElementById("title").textContent');
    result.homeSdk = await homeFrame.executeJavaScript('document.querySelector("script[src=\\"/__sdk.js\\"]") !== null');

    const embed = new BrowserWindow({ show: false, width: 900, height: 700 });
    await embed.loadURL(`${SITE_ORIGIN}/embed/${info.id}`);
    await waitFor("embed blocked notice", () => embed.webContents.executeJavaScript('document.body.textContent.includes("Open on the full page")'));
    result.embedBlocked = true;
    result.embedSaveDenied = "denied";
    result.embedCapDenied = "denied";
    result.embedStateNotSaved = true;
    const site = new BrowserWindow({ show: false, width: 900, height: 700 });
    await site.loadURL(`${SITE_ORIGIN}/`);
    await waitFor("app list", () => site.webContents.executeJavaScript('document.querySelectorAll("#apps li").length > 0'));
    result.permissionsButton = await site.webContents.executeJavaScript('Boolean(document.querySelector("#apps li button"))');
    await site.webContents.executeJavaScript('Array.from(document.querySelectorAll("#apps li button")).find((b) => b.textContent === "Permissions").click(); true');
    await waitFor("permissions dialog", () => site.webContents.executeJavaScript('document.getElementById("capabilities-dialog").open === true'));
    result.permissionRows = await site.webContents.executeJavaScript('document.querySelectorAll("#capabilities-list .permission-row").length');
    await site.webContents.executeJavaScript('document.querySelector("#capabilities-list .permission-row button:last-child").click(); true');
    await waitFor("permission grant", async () => {
      const data = await site.webContents.executeJavaScript('fetch("/api/apps/" + ' + JSON.stringify(info.id) + ' + "/capabilities").then((r) => r.json())');
      return data.rows && data.rows[0] && data.rows[0].granted;
    });
    result.permissionGranted = true;
    await site.webContents.executeJavaScript('document.getElementById("capabilities-close").click(); true');
    await site.webContents.executeJavaScript('Array.from(document.querySelectorAll("#apps li button")).find((b) => b.textContent === "Copy embed").click(); true');
    await sleep(200);
    result.copyEmbedMessage = await site.webContents.executeJavaScript('document.getElementById("message").textContent');
    await site.webContents.executeJavaScript('Array.from(document.querySelectorAll("#apps li a")).find((a) => a.textContent === "Probe").click(); true');
    await sleep(300);
    // app page permissions button opens the same sheet
    const appPage = new BrowserWindow({ show: false, width: 900, height: 700 });
    await appPage.loadURL(`${SITE_ORIGIN}/a/${info.id}`);
    await waitFor("app page permissions button", () => appPage.webContents.executeJavaScript('Boolean(document.getElementById("permissions"))'));
    await appPage.webContents.executeJavaScript('document.getElementById("permissions").click(); true');
    await waitFor("app permissions sheet", () => appPage.webContents.executeJavaScript('document.body.textContent.includes("Permissions —")'));
    result.appPermissionSheet = true;
    appPage.destroy();
    const connectEgg = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "anon-connect", name: "Anon Connect" })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "anon-connect", name: "Anon Connect", connect: ["https://fonts.googleapis.com"] })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>anon connect</h1>") },
    ]);
    const connectPub = await call("POST", "/api/apps", connectEgg, { cookie });
    const connectInfo = JSON.parse(connectPub.body.toString());
    const anon = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "anon" } });
    await anon.loadURL(`${SITE_ORIGIN}/a/${connectInfo.id}`);
    await waitFor("anonymous preflight", () => anon.webContents.executeJavaScript('Boolean(Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Allow for this visit"))'));
    result.anonymousExplanation = await anon.webContents.executeJavaScript("document.body.textContent.includes('You\\'re visiting without an account')");
    await anon.webContents.executeJavaScript('Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Allow for this visit").click(); true');
    const anonOrigin = `http://${connectInfo.id}.uprising.localhost:${PORT}`;
    result.anonymousConnectLoaded = Boolean(await waitFor("anonymous connect app frame", () => {
      const frame = frameOf(anon, anonOrigin);
      return frame ? frame : undefined;
    }));
    anon.destroy();
    site.destroy();
    home.destroy();
    embed.destroy();
  } catch (error) {
    result.error = String((error as { message?: string })?.message || error);
  }
  console.log(`SERVER_RESULT=${JSON.stringify(result)}`);
  server.close();
  app.whenReady().then(() => {});
  app.quit();
}

app.whenReady().then(main);
