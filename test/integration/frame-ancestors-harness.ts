import { app, BrowserWindow } from "electron";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { packArchive } from "../../src/store/archive.ts";
import { createServer } from "../../src/server/server.ts";

const PORT = 8791;
const SITE = "geekandrobot.localhost";
const SITE_ORIGIN = `http://${SITE}:${PORT}`;
const ROOT = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-frame-it-"));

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

function makeEgg(): Buffer {
  return packArchive([
    { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "frame", name: "Frame" })) },
    { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "frame", name: "Frame" })) },
    { path: "app/index.html", type: "file", data: Buffer.from("<h1>framed app</h1>") },
  ]);
}

async function main() {
  const out: Record<string, unknown> = {};
  const server = createServer({
    dataDir: path.join(ROOT, "server"),
    siteHost: SITE,
    appDomain: "uprising.localhost",
    secret: "frame-secret",
    publicPort: PORT,
    secureCookies: false,
  });
  await new Promise<void>((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  try {
    const signup = await call("POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookie = String(signup.headers["set-cookie"] ?? "").split(";")[0];
    const pub = await call("POST", "/api/apps", makeEgg(), { cookie });
    const info = JSON.parse(pub.body.toString());
    const appOrigin = `http://${info.id}.uprising.localhost:${PORT}`;
    const blog = new BrowserWindow({ show: false, width: 900, height: 600 });
    const consoleLines: string[] = [];
    blog.webContents.on("console-message", (_e, _l, msg) => consoleLines.push(String(msg)));
    const html = `<!doctype html><html><body>
<iframe src="${SITE_ORIGIN}/embed/${info.id}"></iframe>
<iframe src="${SITE_ORIGIN}/"></iframe>
</body></html>`;
    const blogServer = http.createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(html);
    });
    await new Promise<void>((resolve) => blogServer.listen(8792, "127.0.0.1", resolve));
    await blog.loadURL("http://blog.localhost:8792/");
    await new Promise((resolve) => setTimeout(resolve, 1500));
    blogServer.close();
    const frames = blog.webContents.mainFrame.frames.map((frame) => frame.url);
    out.embedFrame = frames.some((url) => url.includes(`/embed/${info.id}`));
    const ef = blog.webContents.mainFrame.frames.find((f) => f.url.includes("/embed/"));
    out.embedAppFrame = Boolean(ef && ef.frames.some((child) => child.url.startsWith(appOrigin + "/")));
    out.childFrames = ef ? ef.frames.map((child) => child.url) : [];
    out.homeBlocked = consoleLines.some((line) => line.includes(SITE_ORIGIN + "/") && !line.includes(`/a/${info.id}`) && line.includes("frame-ancestors"));
    out.console = consoleLines;
    blog.destroy();
  } catch (error) {
    out.error = String((error as { message?: string })?.message || error);
  }
  console.log("FRAME_RESULT=" + JSON.stringify(out));
  server.close();
  app.quit();
}

app.whenReady().then(main);
