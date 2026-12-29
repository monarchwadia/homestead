// Integration harness for the website Edit this app workflow: paste-link import,
// deep-link import, published-id preservation, and re-publishing in place.
import { app, BrowserWindow, protocol } from "electron";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createServer } from "../../src/server/server.ts";
import { packArchive } from "../../src/store/archive.ts";
import { registerContentProtocols } from "../../src/sandbox/protocol.ts";
import { createHomestead } from "../../src/app/homestead.ts";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const PORT = 8795;
const SITE = `http://127.0.0.1:${PORT}`;
const ROOT = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-remix-it-"));
const userData = path.join(ROOT, "userdata");
fs.mkdirSync(userData, { recursive: true });
app.setPath("userData", userData);

function egg(id: string, name: string, html: string): Buffer {
  return packArchive([
    { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id, name })) },
    { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id, name })) },
    { path: "app/index.html", type: "file", data: Buffer.from(html) },
  ]);
}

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

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeout = 10000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await fn();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

app.whenReady().then(async () => {
  const out: Record<string, unknown> = {};
  const server = createServer({
    dataDir: path.join(ROOT, "server"),
    siteHost: "127.0.0.1",
    appDomain: "uprising.localhost",
    secret: "remix-secret",
    publicPort: PORT,
    secureCookies: false,
  });
  await new Promise<void>((resolve) => server.listen(PORT, "127.0.0.1", resolve));
  try {
    await fetch(`${SITE}/api/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password123" }),
    });
    const login = await fetch(`${SITE}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password123" }),
    });
    const { token } = (await login.json()) as { token: string };
    const publishRemote = async (body: Buffer) => {
      const response = await fetch(`${SITE}/api/apps`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" },
        body,
      });
      if (!response.ok) throw new Error(`Could not seed remote app: ${response.status}`);
      return (await response.json()) as { url: string };
    };
    const gardenUrl = (await publishRemote(egg("garden", "Garden", "<h1>Garden v1</h1>"))).url;
    await publishRemote(egg("star", "Star", "<h1>Star v1</h1>"));
    process.env.HOMESTEAD_SITE_URL = SITE;

    registerContentProtocols();
    const homestead = createHomestead();
    homestead.registerIpc();
    homestead.start();
    homestead.createApp("Garden");
    const splash = homestead.launch();
    const js = (code: string) => splash.webContents.executeJavaScript(code, true);
    await waitFor("the original Garden card", () => js('document.querySelectorAll(".card.app").length === 1'));
    await homestead.signIn(splash.webContents, "alice", "password123");

    await js(`Array.from(document.querySelectorAll(".card.system")).find((card) => card.querySelector(".card-title").textContent === "Import app").click(); true`);
    await waitFor("the import sheet", () =>
      js('document.getElementById("dialog").open && document.querySelector("#dialog h2")?.textContent === "Import app"'),
    );
    out.importButtons = await js('Array.from(document.querySelectorAll("#dialog button")).map((b) => b.textContent)');
    await js('document.getElementById("import-link").value = "https://example.com/alice/garden/egg"; true');
    await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Import from link").click(); true');
    out.invalidLinkError = await waitFor("the foreign-link error", () =>
      js('(() => { const value = document.querySelector("#dialog .error")?.textContent ?? ""; return value && value !== "Importing…" ? value : ""; })()'),
    );
    out.appsAfterBadLink = await js('document.querySelectorAll(".card.app").length');
    await js(`document.getElementById("import-link").value = ${JSON.stringify(`${SITE}/alice/garden/egg`)}; true`);
    await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Import from link").click(); true');
    await waitFor("the imported Garden card", () => js('document.querySelectorAll(".card.app").length === 2 && document.getElementById("dialog").open === false'));
    const apps = homestead.listApps();
    const imported = apps.find((entry) => entry.name === "Garden" && entry.id !== "garden");
    out.importedId = imported?.id;
    const importedManifest = imported
      ? (JSON.parse(fs.readFileSync(path.join(userData, "apps", imported.id, "manifest.json"), "utf-8")) as { id: string; publishedId?: string })
      : null;
    out.importedLocalId = importedManifest?.id;
    out.importedPublishedId = importedManifest?.publishedId;
    const importedIndex = imported ? path.join(userData, "apps", imported.id, "app", "index.html") : "";
    out.importedHtml = imported ? fs.readFileSync(importedIndex, "utf-8") : "";
    out.importedPublishStatus = imported ? await homestead.publishStatus(splash.webContents, imported.id) : null;
    if (imported) {
      fs.writeFileSync(importedIndex, "<h1>Garden v2</h1>");
      const updated = await homestead.publishApp(splash.webContents, imported.id, "public");
      out.updatedUrl = updated.url;
      const remoteResponse = await fetch(`${SITE}/api/apps`, { headers: { authorization: `Bearer ${token}` } });
      const remoteList = (await remoteResponse.json()) as Array<{ id: string; url: string; name: string }>;
      out.remoteUrls = remoteList.map((entry) => entry.url);
      const garden = remoteList.find((entry) => entry.url === gardenUrl);
      out.updatedHtml = garden ? await fetchApp(`${garden.id}.uprising.localhost`, "/index.html") : "";
    }

    const linked = await homestead.importAppLink(`homestead://import?url=${encodeURIComponent(`${SITE}/alice/star/egg`)}`);
    const linkedManifest = JSON.parse(fs.readFileSync(path.join(userData, "apps", linked.id, "manifest.json"), "utf-8")) as {
      id: string;
      publishedId?: string;
    };
    out.deepLinkedId = linked.id;
    out.deepLinkedPublishedId = linkedManifest.publishedId;
    const agent = await homestead.startAgentServerOn(0);
    homestead.openApp(linked.id);
    const shell = await waitFor("the imported app window", () => BrowserWindow.getAllWindows().find((win) => {
      const url = win.webContents.getURL();
      return url.startsWith("homestead://shell/") && new URL(url).searchParams.get("app") === linked.id;
    }));
    const shellJS = (code: string) => shell.webContents.executeJavaScript(code, true);
    await waitFor("the first-edit action", () => shellJS('Boolean(document.getElementById("first-edit"))'));
    out.desktopCTA = await shellJS(`(() => {
      const button = document.getElementById("first-edit");
      const style = getComputedStyle(button);
      return { height: button.getBoundingClientRect().height, fill: style.backgroundColor, gradient: style.backgroundImage };
    })()`);
    await shellJS(`Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } }); document.getElementById("first-edit").click(); true`);
    await waitFor("the local connection instructions", () => shellJS(`document.querySelector("#first-edit-guide")?.textContent.includes(${JSON.stringify(agent.url)})`));
    out.guideKeepsAppOpen = await shellJS('document.getElementById("first-edit-guide").open && !!document.getElementById("app-frame").src');
    await shellJS('document.getElementById("copy-first-edit").click(); true');
    out.copiedFirstEdit = await waitFor("the copied first edit prompt", () => shellJS('window.__copied'));
    out.desktopActions = await shellJS('Array.from(document.querySelectorAll("#desktop-app-actions button")).map((button) => button.textContent)');
    out.rejectedPath = await homestead
      .importAppFromUrl(`${SITE}/make`)
      .then(() => "allowed", (error: Error) => error.message);
    out.rejectedOrigin = await homestead
      .importAppFromUrl("https://example.com/alice/garden/egg")
      .then(() => "allowed", (error: Error) => error.message);
    out.rejectedFileLink = await homestead
      .importAppLink("homestead://import?url=file%3A%2F%2F%2Fetc%2Fpasswd")
      .then(() => "allowed", (error: Error) => error.message);
    out.emptyLink = await homestead
      .importAppFromUrl("")
      .then(() => "allowed", (error: Error) => error.message);

    const appsBeforeForged = homestead.listApps().length;
    const forged = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(import.meta.dirname, "forged-preload.cjs"),
        contextIsolation: true,
        sandbox: true,
      },
    });
    await forged.loadURL("data:text/html,<title>forged</title>");
    out.forgedImport = await forged.webContents.executeJavaScript(
      `window.forge.invoke("homestead:import-app-url", ${JSON.stringify(`${SITE}/alice/garden/egg`)}).then(() => "allowed", () => "rejected")`,
      true,
    );
    out.forgedImportedNothing = homestead.listApps().length === appsBeforeForged;
    forged.destroy();
  } catch (error) {
    out.error = String((error && (error as Error).stack) || error);
  }
  console.log(`REMIX_RESULT=${JSON.stringify(out)}`);
  server.close();
  app.quit();
});
