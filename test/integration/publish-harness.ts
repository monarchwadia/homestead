import { app, BrowserWindow } from "electron";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createServer } from "../../src/server/server.ts";
import { createHomestead } from "../../src/app/homestead.ts";

const PORT = 8793;
const ROOT = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-publish-it-"));
const userData = path.join(ROOT, "userdata");
fs.mkdirSync(userData, { recursive: true });
app.setPath("userData", userData);

function fetchApp(host: string, route: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: PORT, path: route, headers: { host } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
    });
    req.on("error", reject);
    req.end();
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(label: string, fn: () => T | undefined | false, timeout = 10000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = fn();
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

app.whenReady().then(async () => {
  const out: Record<string, unknown> = {};
  const server = createServer({
    dataDir: path.join(ROOT, "server"),
    siteHost: "127.0.0.1",
    appDomain: "uprising.localhost",
    secret: "publish-secret",
    publicPort: PORT,
    secureCookies: false,
  });
  await new Promise<void>((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  try {
    await fetch(`http://127.0.0.1:${PORT}/api/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password123" }),
    });
    const loginResponse = await fetch(`http://127.0.0.1:${PORT}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password123" }),
    });
    const { token } = (await loginResponse.json()) as { token: string };
    const internalId = async () => {
      const response = await fetch(`http://127.0.0.1:${PORT}/api/apps`, { headers: { authorization: `Bearer ${token}` } });
      const list = (await response.json()) as Array<{ id: string; url: string }>;
      return list[0].id;
    };
    process.env.HOMESTEAD_SITE_URL = `http://127.0.0.1:${PORT}`;
    const homestead = createHomestead();
    homestead.registerIpc();
    homestead.launch();
    const splash = await waitFor("splash window", () => BrowserWindow.getAllWindows().find((win) => win.getTitle() === "Homestead"));
    const record = homestead.createApp("Publish Probe");
    const indexFile = path.join(userData, "apps", record.id, "app", "index.html");
    fs.writeFileSync(indexFile, "<h1>Publish v1</h1>");
    out.publishNeedsSignIn = await homestead
      .publishApp(splash.webContents, record.id)
      .then(() => false, () => true);
    await homestead.signIn(splash.webContents, "alice", "password123");
    const first = await homestead.publishApp(splash.webContents, record.id);
    out.firstUrl = first.url;
    out.firstAddress = new URL(first.url).pathname;
    const remoteId = await internalId();
    const appHost = `${remoteId}.uprising.localhost`;
    const v1 = await fetchApp(appHost, "/index.html");
    out.v1 = v1.includes("Publish v1");
    fs.writeFileSync(indexFile, "<h1>Publish v2</h1>");
    const second = await homestead.publishApp(splash.webContents, record.id);
    out.sameUrl = second.url === first.url;
    out.v2 = (await fetchApp(appHost, "/index.html")).includes("Publish v2");
  } catch (error) {
    out.error = String((error && (error as Error).stack) || error);
  }
  console.log(`PUBLISH_RESULT=${JSON.stringify(out)}`);
  server.close();
  app.quit();
});
