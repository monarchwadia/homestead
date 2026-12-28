// Electron harness: real server with the contract fixture on /a and /embed.
import { app, BrowserWindow, session } from "electron";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { packArchive } from "../../src/store/archive.ts";
import { createServer } from "../../src/server/server.ts";
import { PROBES } from "../expectations.ts";

const PORT = 8789;
const SITE = "geekandrobot.localhost";
const SITE_ORIGIN = `http://${SITE}:${PORT}`;
const testRoot = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-contract-web-"));
const DATA = path.join(testRoot, "server");
const FIXTURE = path.join(import.meta.dirname, "..", "fixture");
fs.mkdirSync(DATA, { recursive: true });

function makeEgg(): Buffer {
  return packArchive([
    { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "contract", name: "Contract" })) },
    { path: "app/homestead.json", type: "file", data: fs.readFileSync(path.join(FIXTURE, "homestead.json")) },
    { path: "app/index.html", type: "file", data: fs.readFileSync(path.join(FIXTURE, "index.html")) },
    { path: "app/app.js", type: "file", data: fs.readFileSync(path.join(FIXTURE, "app.js")) },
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

function sleep(ms: number) {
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

async function runPage(id: string, appOrigin: string, pathName: string) {
  const win = new BrowserWindow({ show: false, width: 900, height: 700 });
  await win.loadURL(`${SITE_ORIGIN}${pathName}`);
  await win.webContents.executeJavaScript("window.confirm = () => true; true");
  let downloaded = false;
  win.webContents.session.on("will-download", (event) => {
    downloaded = true;
    event.preventDefault();
  });
  const frame = await waitFor("app frame", async () => {
    const candidate = win.webContents.mainFrame.frames.find((item) => item.url.startsWith(appOrigin + "/"));
    if (!candidate) return undefined;
    try {
      return (await candidate.executeJavaScript("Boolean(window.__probe)")) ? candidate : undefined;
    } catch {
      return undefined;
    }
  });
  const out: Record<string, unknown> = {};
  for (const probe of PROBES) {
    out[probe] = await frame.executeJavaScript(`window.__probe[${JSON.stringify(probe)}]()`, true);
  }
  await sleep(200);
  out.download = downloaded ? "allowed" : "blocked";
  out.action = await win.webContents.executeJavaScript('window.__player.invoke("ping")');
  return out;
}

async function main() {
  const output: Record<string, unknown> = {};
  const server = createServer({
    dataDir: DATA,
    siteHost: SITE,
    appDomain: "uprising.localhost",
    secret: "contract-secret",
    publicPort: PORT,
    secureCookies: false,
  });
  await new Promise<void>((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  try {
    const signup = await call("POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookie = String(signup.headers["set-cookie"] ?? "").split(";")[0];
    const sid = cookie.split("=")[1];
    await session.defaultSession.cookies.set({ url: SITE_ORIGIN, name: "sid", value: sid, httpOnly: true });
    const published = await call("POST", "/api/apps", makeEgg(), { cookie });
    const info = JSON.parse(published.body.toString());
    const appOrigin = `http://${info.id}.uprising.localhost:${PORT}`;
    output.webHome = await runPage(info.id, appOrigin, `/a/${info.id}`);
    const afterHome = await call("GET", `/api/apps/${info.id}/state`, undefined, { cookie });
    output.homeStatePersisted = JSON.parse(afterHome.body.toString()).state.count === 7;
    output.webEmbed = await runPage(info.id, appOrigin, `/embed/${info.id}`);
    const afterEmbed = await call("GET", `/api/apps/${info.id}/state`, undefined, { cookie });
    output.embedStateUnchanged = JSON.parse(afterEmbed.body.toString()).state.count === 7;
  } catch (error) {
    output.error = String((error as { message?: string })?.message || error);
  }
  console.log(`CONTRACT_WEB=${JSON.stringify(output)}`);
  server.close();
  app.quit();
}

app.whenReady().then(main);
