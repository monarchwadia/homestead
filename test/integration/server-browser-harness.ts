// Starts the real server, publishes an egg over HTTP, then opens the real
// homepage and app pages in Electron and exercises save and permissions.
import { app, BrowserWindow, session } from "electron";
import http from "node:http";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { packArchive } from "../../src/store/archive.ts";
import { createServer, hashPassword } from "../../src/server/server.ts";

const PORT = 8787;
const SITE = "geekandrobot.localhost";
const SITE_ORIGIN = `http://${SITE}:${PORT}`;
const ROOT = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-it-"));
const DATA = path.join(ROOT, "server");
fs.mkdirSync(DATA, { recursive: true });

function egg(manifestId = "probe", name = "Probe"): Buffer {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>probe app</title></head><body>
<h1 id="title">probe app</h1>
<script src="homestead://sdk/sdk.js"></script>
<script>
homestead.action("ping", () => "pong");
homestead.action("set_state", () => { homestead.state.set("count", 9); return "set"; });
</script></body></html>`;
  return packArchive([
    { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: manifestId, name })) },
    { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: manifestId, name, description: "Grows food.", capabilities: ["capture.mic"] })) },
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

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeout = 5000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const remaining = timeout - (Date.now() - start);
    const value = await Promise.race([
      fn(),
      sleep(remaining).then(() => { throw new Error(`Timed out waiting for ${label}`); }),
    ]);
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

function frameOf(win: BrowserWindow, appOrigin: string) {
  return win.webContents.mainFrame.frames.find((frame) => frame.url.startsWith(appOrigin + "/"));
}

function watchErrors(win: BrowserWindow, errors: string[]): void {
  win.webContents.on("console-message", (event) => {
    if (event.message.includes("Uncaught")) errors.push(event.message);
  });
}

async function submitForm(win: BrowserWindow, form: string, username: string, password: string): Promise<void> {
  await win.webContents.executeJavaScript(`
    document.getElementById("${form}-username").value = ${JSON.stringify(username)};
    document.getElementById("${form}-password").value = ${JSON.stringify(password)};
    document.getElementById("${form}-form").requestSubmit(); true`);
}

/** Runs the front page signed out, then signup, publish, and login through the real forms. */
async function sitePages(result: Record<string, unknown>): Promise<void> {
  const errors: string[] = [];
  const open = async (partition: string, route: string): Promise<BrowserWindow> => {
    const win = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition } });
    watchErrors(win, errors);
    await win.loadURL(`${SITE_ORIGIN}${route}`);
    return win;
  };
  const text = (win: BrowserWindow, id: string): Promise<string> =>
    win.webContents.executeJavaScript(`document.getElementById("${id}")?.textContent ?? ""`);
  const settled = async (win: BrowserWindow, id: string): Promise<string> => {
    for (let i = 0; i < 40; i += 1) {
      const value = await text(win, id);
      if (value && !value.startsWith("Loading")) return value;
      await sleep(150);
    }
    return text(win, id);
  };

  const front = await open("front", "/");
  result.frontApps = await settled(front, "public-apps");
  result.frontAppHref = await front.webContents.executeJavaScript('document.querySelector("#public-apps a")?.getAttribute("href") ?? null');
  result.frontReleases = await settled(front, "releases");
  result.frontHeading = await front.webContents.executeJavaScript('document.querySelector(".arcade h1")?.textContent ?? ""');
  result.frontOrder = await front.webContents.executeJavaScript('document.body.innerText.indexOf("Play something") < document.body.innerText.indexOf("From the blog")');
  result.frontWholeCard = await front.webContents.executeJavaScript('document.querySelector("#public-apps .app-card > a.app-card-link")?.textContent ?? ""');
  result.frontViewport = await front.webContents.executeJavaScript('Boolean(document.querySelector("meta[name=viewport]"))');
  result.frontByHref = await front.webContents.executeJavaScript('document.querySelector("#public-apps .app-by")?.getAttribute("href") ?? ""');
  result.frontInviteHref = await front.webContents.executeJavaScript('document.querySelector("#public-apps .invite-card a")?.getAttribute("href") ?? ""');
  front.destroy();

  const phone = new BrowserWindow({ show: false, width: 390, height: 700, webPreferences: { partition: "phone-front" } });
  await phone.loadURL(`${SITE_ORIGIN}/`);
  await phone.webContents.executeJavaScript(`new Promise((resolve) => { const list = document.getElementById("public-apps"); const done = () => !list.textContent.startsWith("Loading"); if (done()) resolve(true); else setTimeout(() => resolve(true), 1500); })`);
  result.phoneWidth = await phone.webContents.executeJavaScript("window.innerWidth");
  result.phoneOverflow = await phone.webContents.executeJavaScript("document.documentElement.scrollWidth > window.innerWidth + 1");
  result.phoneOrder = await phone.webContents.executeJavaScript('document.getElementById("public-apps").getBoundingClientRect().top < document.querySelector(".blog-preview").getBoundingClientRect().top');
  const makePhone = new BrowserWindow({ show: false, width: 390, height: 700, webPreferences: { partition: "phone-make" } });
  await makePhone.loadURL(`${SITE_ORIGIN}/make`);
  result.phoneNoteVisible = await makePhone.webContents.executeJavaScript('getComputedStyle(document.querySelector(".phone-note")).display !== "none"');
  makePhone.destroy();
  phone.destroy();

  const signup = await open("signup", "/signin?next=/make");
  result.signupTitle = await signup.webContents.executeJavaScript('document.querySelector("#signup-form h2")?.textContent ?? ""');
  result.signupNotice = await signup.webContents.executeJavaScript('document.querySelector("#signup-form .form-note")?.textContent ?? ""');
  result.signupButton = await signup.webContents.executeJavaScript('document.querySelector("#signup-form button")?.textContent ?? ""');
  const signupMessage = async (expected: string) => {
    await waitFor("signup message", () => signup.webContents.executeJavaScript(`document.getElementById("message").textContent === ${JSON.stringify(expected)}`));
    return text(signup, "message");
  };
  await submitForm(signup, "signup", "Bad!", "password123");
  result.signupUsernameError = await signupMessage("Username must be 3-32 lowercase letters, digits, or _, and not a reserved word.");
  await submitForm(signup, "signup", "alice", "password123");
  result.signupTakenError = await signupMessage("That username is taken.");
  await submitForm(signup, "signup", "bob", "short");
  result.signupError = await signupMessage("Password must be at least 8 characters.");
  result.signupStillSignedOut = await signup.webContents.executeJavaScript('location.pathname === "/signin" && Boolean(document.getElementById("signup-form"))');
  await submitForm(signup, "signup", "bob", "password123");
  result.signupName = await settled(signup, "who");
  result.homesteadReleases = await settled(signup, "releases");
  result.signupMessage = await text(signup, "message");
  result.publishModes = await signup.webContents.executeJavaScript(`Array.from(document.getElementById("publish-mode").options).map((o) => o.value)`);
  await signup.webContents.executeJavaScript(`document.getElementById("publish-mode").value = "private"; true`);
  await signup.webContents.executeJavaScript(`{
    const bytes = Uint8Array.from(atob(${JSON.stringify(egg().toString("base64"))}), (c) => c.charCodeAt(0));
    const files = new DataTransfer();
    files.items.add(new File([bytes], "probe.egg"));
    document.getElementById("publish-file").files = files.files;
    document.getElementById("publish-form").requestSubmit();
  } true`);
  for (let i = 0; i < 40 && !(await text(signup, "apps")).includes("Probe"); i += 1) await sleep(150);
  result.formPublishedApps = await text(signup, "apps");
  result.ownActions = await signup.webContents.executeJavaScript('Array.from(document.querySelectorAll("#apps li a, #apps li button")).map((el) => el.textContent)');
  result.ownOpenHref = await signup.webContents.executeJavaScript('document.querySelector("#apps li a")?.getAttribute("href") ?? ""');
  result.ownVisibility = await signup.webContents.executeJavaScript('document.querySelector("#apps .visibility")?.textContent ?? ""');
  result.ownClapsBefore = await signup.webContents.executeJavaScript('document.querySelector("#apps .claps")?.textContent ?? ""');
  result.ownCopy = await signup.webContents.executeJavaScript(`(async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (value) => { window.__copied = value; } } });
    Array.from(document.querySelectorAll("#apps li button")).find((b) => b.textContent === "Copy link").click();
    await new Promise((resolve) => setTimeout(resolve, 60));
    return { copied: window.__copied, message: document.getElementById("message").textContent };
  })()`);
  await signup.webContents.executeJavaScript(`fetch("/api/apps").then((r) => r.json()).then((list) => {
    const app = list.find((entry) => entry.url.endsWith("/bob/probe"));
    return fetch("/api/apps/" + app.id + "/clap", { method: "POST" });
  }).then(() => refresh()).then(() => true)`);
  result.ownClaps = await signup.webContents.executeJavaScript('document.querySelector("#apps .claps")?.textContent ?? ""');
  result.privatePublishHeading = await signup.webContents.executeJavaScript('document.querySelector("#publish-result h3")?.textContent ?? ""');
  const publishedUrl = await signup.webContents.executeJavaScript('document.querySelector("#publish-result a.button")?.getAttribute("href") ?? ""');
  result.privateHidden = await signup.webContents.executeJavaScript(`fetch("/api/explore").then((r) => r.json()).then((a) => !a.some((x) => x.url === ${JSON.stringify(publishedUrl)}))`);
  const deleteButton = `Array.from(document.querySelectorAll("#apps li button")).find((b) => b.textContent === "Delete")`;
  await signup.webContents.executeJavaScript(`window.__deletePrompt = ""; window.confirm = (message) => { window.__deletePrompt = message; return false; }; ${deleteButton}.click(); true`);
  await sleep(400);
  result.deletePrompt = await signup.webContents.executeJavaScript('window.__deletePrompt');
  result.deleteCancelled = (await text(signup, "apps")).includes("Probe");
  await signup.webContents.executeJavaScript(`window.confirm = () => true; ${deleteButton}.click(); true`);
  for (let i = 0; i < 40 && (await text(signup, "apps")).includes("Probe"); i += 1) await sleep(150);
  result.deleteMessage = await text(signup, "message");
  result.deleteList = await text(signup, "apps");
  const probeStillPublic = await signup.webContents.executeJavaScript(`fetch("/api/explore").then((r) => r.json()).then((a) => a.some((x) => x.url === ${JSON.stringify(publishedUrl)}))`);
  result.deleteFromExplore = probeStillPublic;
  await signup.webContents.executeJavaScript(`document.getElementById("publish-mode").value = "public"; true`);
  await signup.webContents.executeJavaScript(`{
    const bytes = Uint8Array.from(atob(${JSON.stringify(egg("arcade-thing", "Arcade Thing").toString("base64"))}), (c) => c.charCodeAt(0));
    const files = new DataTransfer();
    files.items.add(new File([bytes], "arcade-thing.egg"));
    document.getElementById("publish-file").files = files.files;
    document.getElementById("publish-form").requestSubmit();
  } true`);
  for (let i = 0; i < 40 && !(await text(signup, "publish-result")).includes("Your app is in the arcade!"); i += 1) await sleep(150);
  result.publicPublishHeading = await signup.webContents.executeJavaScript('document.querySelector("#publish-result h3")?.textContent ?? ""');
  result.publicPublishPlayHref = await signup.webContents.executeJavaScript('document.querySelector("#publish-result a.button")?.getAttribute("href") ?? ""');
  result.publicPublishHasCopy = await signup.webContents.executeJavaScript('Array.from(document.querySelectorAll("#publish-result button")).some((b) => b.textContent === "Copy link")');
  signup.destroy();

  const login = await open("login", "/signin?next=/make");
  await submitForm(login, "login", "bob", "password123");
  result.loginName = await settled(login, "who");
  login.destroy();

  const signin = await open("signin-return", "/signin?next=/");
  await submitForm(signin, "login", "bob", "password123");
  await waitFor("signin return to the arcade", () => signin.webContents.executeJavaScript('location.pathname === "/"'));
  result.signinPath = await signin.webContents.executeJavaScript("location.pathname");
  result.signinHeaderName = await signin.webContents.executeJavaScript('document.querySelector(".site-head .who")?.textContent ?? ""');
  signin.destroy();

  const unsafe = await open("signin-unsafe", "/signin?next=//evil.example");
  await submitForm(unsafe, "login", "bob", "password123");
  await waitFor("unsafe return goes to the arcade", () => unsafe.webContents.executeJavaScript('location.pathname === "/"'));
  result.signinUnsafePath = await unsafe.webContents.executeJavaScript("location.pathname");
  unsafe.destroy();
  result.siteErrors = errors;
}

/** What the front page's app list says once it stops loading. */
async function frontList(partition: string, blockList: boolean): Promise<string> {
  if (blockList) {
    session.fromPartition(partition).webRequest.onBeforeRequest(
      { urls: [`${SITE_ORIGIN}/api/explore`] },
      (_details, callback) => callback({ cancel: true }),
    );
  }
  const win = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition } });
  await win.loadURL(`${SITE_ORIGIN}/`);
  const read = () => win.webContents.executeJavaScript('document.getElementById("public-apps").textContent') as Promise<string>;
  const text = await waitFor("front page app list", async () => {
    const value = await read();
    return value.startsWith("Loading") ? undefined : value;
  });
  win.destroy();
  return text;
}

async function main() {
  const result: Record<string, unknown> = {};
  // Seed the old JSON layout so server startup has to migrate and import it.
  fs.mkdirSync(path.join(DATA, "apps", "legacy-app", "app"), { recursive: true });
  fs.writeFileSync(path.join(DATA, "users.json"), JSON.stringify({ legacy: hashPassword("password123") }));
  fs.writeFileSync(path.join(DATA, "apps.json"), JSON.stringify({
    "legacy-app": { id: "legacy-app", name: "Legacy App", owner: "legacy", createdAt: "2026-01-01T00:00:00.000Z", visibility: "link" },
  }));
  fs.writeFileSync(path.join(DATA, "apps", "legacy-app", "app", "homestead.json"), JSON.stringify({ id: "legacy-app", name: "Legacy App", capabilities: ["capture.mic"] }));
  fs.writeFileSync(path.join(DATA, "apps", "legacy-app", "app", "index.html"), `<h1>legacy app</h1>
<script src="homestead://sdk/sdk.js"></script>
<script>
homestead.onReady(async () => {
  const count = homestead.state.get("count");
  const capability = await homestead.requestCapability("capture.mic");
  document.body.dataset.result = count + ":" + capability;
});
</script>`);
  fs.mkdirSync(path.join(DATA, "states", "legacy"), { recursive: true });
  fs.writeFileSync(path.join(DATA, "states", "legacy", "legacy-app.json"), JSON.stringify({ count: 5 }));
  fs.mkdirSync(path.join(DATA, "capabilities", "legacy"), { recursive: true });
  fs.writeFileSync(path.join(DATA, "capabilities", "legacy", "legacy-app.json"), JSON.stringify({ granted: ["capture.mic"], denied: [] }));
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
    result.frontEmpty = await frontList("front-empty", false);
    result.frontFailed = await frontList("front-failed", true);
    const signup = await call("POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookieHeader = String(signup.headers["set-cookie"] ?? "");
    const sid = cookieHeader.split(";")[0].split("=")[1];
    await session.defaultSession.cookies.set({ url: SITE_ORIGIN, name: "sid", value: sid, httpOnly: true });
    const cookie = `sid=${sid}`;
    const published = await call("POST", "/api/apps", egg(), { cookie });
    const info = JSON.parse(published.body.toString()) as { id: string; url: string };
    const appOrigin = `http://${info.id}.uprising.localhost:${PORT}`;
    result.published = published.status === 201;
    result.publishedAppUrl = info.url;

    const home = new BrowserWindow({ show: false, width: 900, height: 700 });
    await home.loadURL(info.url);
    await waitFor("preflight dialog", () => home.webContents.executeJavaScript('Boolean(Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Deny once"))'));
    result.preflightWording = await home.webContents.executeJavaScript('document.body.innerText.includes("wants to use your microphone")');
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

    const site = new BrowserWindow({ show: false, width: 900, height: 700 });
    await site.loadURL(`${SITE_ORIGIN}/homestead`);
    await waitFor("app list", () => site.webContents.executeJavaScript('document.querySelectorAll("#apps li").length > 0'));
    result.permissionsButton = await site.webContents.executeJavaScript('Boolean(document.querySelector("#apps li button"))');
    await site.webContents.executeJavaScript('Array.from(document.querySelectorAll("#apps li button")).find((b) => b.textContent === "Permissions").click(); true');
    await waitFor("permissions dialog", () => site.webContents.executeJavaScript('document.getElementById("capabilities-dialog").open === true'));
    result.permissionTitle = await site.webContents.executeJavaScript('document.getElementById("capabilities-title")?.textContent ?? ""');
    result.permissionDescription = await site.webContents.executeJavaScript('document.querySelector("#capabilities-list .app-description")?.textContent ?? ""');
    result.permissionRows = await site.webContents.executeJavaScript('document.querySelectorAll("#capabilities-list .permission-row").length');
    result.permissionRowText = await site.webContents.executeJavaScript('document.querySelector("#capabilities-list .permission-row")?.textContent ?? ""');
    result.permissionActionsBefore = await site.webContents.executeJavaScript('Array.from(document.querySelectorAll("#capabilities-list .permission-row button")).map((b) => b.textContent)');
    await site.webContents.executeJavaScript('document.querySelector("#capabilities-list .permission-row button:last-child").click(); true');
    await waitFor("permission grant button", () => site.webContents.executeJavaScript('document.querySelector("#capabilities-list .permission-row button:last-child")?.textContent === "Allowed"'));
    await waitFor("permission grant", async () => {
      const data = await site.webContents.executeJavaScript('fetch("/api/apps/" + ' + JSON.stringify(info.id) + ' + "/capabilities").then((r) => r.json())');
      return data.rows && data.rows[0] && data.rows[0].granted;
    });
    result.permissionGranted = true;
    result.permissionActionsAfter = await site.webContents.executeJavaScript('Array.from(document.querySelectorAll("#capabilities-list .permission-row button")).map((b) => b.textContent)');
    await site.webContents.executeJavaScript('document.querySelector("#capabilities-list .permission-row button:first-child").click(); true');
    await waitFor("permission reset button", () => site.webContents.executeJavaScript('document.querySelector("#capabilities-list .permission-row button:last-child")?.textContent === "Off"'));
    await waitFor("permission reset", async () => {
      const data = await site.webContents.executeJavaScript('fetch("/api/apps/" + ' + JSON.stringify(info.id) + ' + "/capabilities").then((r) => r.json())');
      return data.rows && data.rows[0] && !data.rows[0].granted && !data.rows[0].denied;
    });
    result.permissionActionsReset = await site.webContents.executeJavaScript('Array.from(document.querySelectorAll("#capabilities-list .permission-row button")).map((b) => b.textContent)');
    await site.webContents.executeJavaScript('document.querySelector("#capabilities-list .permission-row button:last-child").click(); true');
    await waitFor("permission grant again", async () => {
      const data = await site.webContents.executeJavaScript('fetch("/api/apps/" + ' + JSON.stringify(info.id) + ' + "/capabilities").then((r) => r.json())');
      return data.rows && data.rows[0] && data.rows[0].granted;
    });
    await site.webContents.executeJavaScript('document.getElementById("capabilities-close").click(); true');
    await site.webContents.executeJavaScript('Array.from(document.querySelectorAll("#apps li a")).find((a) => a.textContent === "Open").click(); true');
    await sleep(300);
    // app page permissions button opens the same sheet
    const appPage = new BrowserWindow({ show: false, width: 900, height: 700 });
    await appPage.loadURL(info.url);
    await waitFor("app page permissions button", () => appPage.webContents.executeJavaScript('Boolean(document.getElementById("permissions"))'));
    result.permissionInMenu = await appPage.webContents.executeJavaScript(`(() => {
      const action = document.getElementById("permissions");
      const menu = action.closest("details");
      if (!menu || menu.open) return false;
      menu.querySelector("summary").click();
      return menu.open && action.getClientRects().length > 0;
    })()`);
    await appPage.webContents.executeJavaScript('document.getElementById("permissions").click(); true');
    await waitFor("app permissions sheet", () => appPage.webContents.executeJavaScript('document.body.textContent.includes("Permissions —")'));
    result.appPermissionSheet = true;
    await appPage.webContents.executeJavaScript('document.getElementById("capabilities-close")?.click(); true');
    result.editActionText = await appPage.webContents.executeJavaScript('document.getElementById("edit-this-app")?.textContent ?? ""');
    result.editCopyAction = await appPage.webContents.executeJavaScript('document.getElementById("copy-edit-url")?.textContent ?? ""');
    result.editHref = await appPage.webContents.executeJavaScript('document.getElementById("edit-this-app")?.getAttribute("href") ?? ""');
    await appPage.webContents.executeJavaScript(`(() => {
      const link = document.getElementById("edit-this-app");
      link.addEventListener("click", (event) => event.preventDefault(), { once: true });
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.__copied = text; } } });
      link.click();
      return true;
    })()`);
    await waitFor("edit app dialog", () => appPage.webContents.executeJavaScript('document.getElementById("edit-dialog").open === true'));
    result.editTitle = await appPage.webContents.executeJavaScript('document.querySelector("#edit-dialog h2")?.textContent ?? ""');
    result.editUrl = await appPage.webContents.executeJavaScript('document.getElementById("edit-app-url")?.textContent ?? ""');
    result.editOpenAction = await appPage.webContents.executeJavaScript('document.getElementById("open-in-homestead")?.textContent ?? ""');
    result.editOpenHref = await appPage.webContents.executeJavaScript('document.getElementById("open-in-homestead")?.getAttribute("href") ?? ""');
    result.editDownloadAction = await appPage.webContents.executeJavaScript('document.getElementById("download-egg")?.textContent ?? ""');
    result.editDownloadHref = await appPage.webContents.executeJavaScript('document.getElementById("download-egg")?.getAttribute("href") ?? ""');
    result.editPlatformActions = await appPage.webContents.executeJavaScript('Array.from(document.querySelectorAll("#edit-dialog a[href^=\\"/api/download/\\"]")).map((a) => a.textContent)');
    result.editSteps = await appPage.webContents.executeJavaScript('Array.from(document.querySelectorAll("#edit-dialog h3")).map((h) => h.textContent)');
    result.editInstallHelp = await appPage.webContents.executeJavaScript(`Array.from(document.querySelectorAll("#edit-dialog details")).map((details) => {
      const summary = details.querySelector("summary");
      summary.click();
      const shown = details.open && details.querySelector("p").getBoundingClientRect().height > 0;
      summary.click();
      return shown ? summary.textContent : null;
    })`);
    const [appPageWidth, appPageHeight] = appPage.getContentSize();
    appPage.setContentSize(390, 640);
    await waitFor("narrow viewport", () => appPage.webContents.executeJavaScript("innerWidth === 390 && innerHeight === 640"));
    const ctaAppearance = `(() => {
      const button = document.getElementById("edit-this-app");
      const style = getComputedStyle(button);
      return { height: button.getBoundingClientRect().height, fill: style.backgroundColor, gradient: style.backgroundImage };
    })()`;
    result.editCTA = await appPage.webContents.executeJavaScript(ctaAppearance);
    result.editFitsNarrow = await appPage.webContents.executeJavaScript(`(() => {
      const box = document.getElementById("edit-dialog");
      const rect = box.getBoundingClientRect();
      box.scrollTop = box.scrollHeight;
      const close = document.getElementById("edit-close").getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth &&
        box.scrollWidth <= box.clientWidth && box.scrollTop > 0 && close.bottom <= rect.bottom;
    })()`);
    appPage.setContentSize(appPageWidth, appPageHeight);
    await appPage.webContents.executeJavaScript('document.getElementById("copy-edit-url").click(); true');
    await waitFor("edit app copy", () => appPage.webContents.executeJavaScript('Boolean(window.__copied)'));
    result.editCopied = await appPage.webContents.executeJavaScript('window.__copied');
    result.editCopyLabel = await appPage.webContents.executeJavaScript('document.getElementById("copy-edit-url")?.textContent ?? ""');
    await appPage.webContents.executeJavaScript('document.getElementById("edit-close").click(); true');
    result.editDialogClosed = await appPage.webContents.executeJavaScript('document.getElementById("edit-dialog").open === false');
    await waitFor("clap control", () => appPage.webContents.executeJavaScript('Boolean(document.getElementById("clap"))'));
    await appPage.webContents.executeJavaScript('document.getElementById("clap").click(); true');
    await waitFor("clap count", () => appPage.webContents.executeJavaScript('document.getElementById("clap-count")?.textContent === "1" ? true : document.body.dataset.hideError || false'));
    result.clapCountAfterClick = await appPage.webContents.executeJavaScript('document.getElementById("clap-count")?.textContent ?? ""');
    await appPage.webContents.executeJavaScript('document.getElementById("clap").click(); true');
    await waitFor("clap removed", () => appPage.webContents.executeJavaScript('document.getElementById("clap-count") === null'));
    result.clapCountAfterRemove = await appPage.webContents.executeJavaScript('document.getElementById("clap")?.getAttribute("aria-pressed") ?? ""');
    appPage.destroy();
    const connectEgg = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "anon-connect", name: "Anon Connect" })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "anon-connect", name: "Anon Connect", connect: ["https://fonts.googleapis.com"] })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>anon connect</h1>") },
    ]);
    const connectPub = await call("POST", "/api/apps", connectEgg, { cookie });
    const connectInfo = JSON.parse(connectPub.body.toString()) as { id: string; url: string };
    const counterEgg = (name: string, manifestId: string) => {
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title></head><body>
<div id="count"></div><button id="bump" type="button">bump</button>
<script src="homestead://sdk/sdk.js"></script>
<script>
homestead.onReady(() => {
  const show = () => { document.getElementById("count").textContent = String(homestead.state.get("count") ?? ""); };
  document.getElementById("bump").onclick = () => { const n = (homestead.state.get("count") || 0) + 1; homestead.state.set("count", n); show(); };
  show();
});
</script></body></html>`;
      return packArchive([
        { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: manifestId, name })) },
        { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: manifestId, name })) },
        { path: "app/index.html", type: "file", data: Buffer.from(html) },
      ]);
    };
    const counterA = JSON.parse((await call("POST", "/api/apps", counterEgg("Counter A", "counter-a"), { cookie })).body.toString()) as { id: string; url: string };
    const counterB = JSON.parse((await call("POST", "/api/apps", counterEgg("Counter B", "counter-b"), { cookie })).body.toString()) as { id: string; url: string };
    await call("PUT", `/api/apps/${counterB.id}/state`, JSON.stringify({ state: { count: 5 } }), { cookie, "content-type": "application/json" });
    const waitCounter = async (win: BrowserWindow, appId: string, expected: string) => {
      const origin = `http://${appId}.uprising.localhost:${PORT}`;
      const frame = await waitFor("counter frame", () => {
        const candidate = frameOf(win, origin);
        return candidate ? candidate : undefined;
      });
      await waitFor("counter value", async () => {
        const value = await frame.executeJavaScript('document.getElementById("count")?.textContent ?? ""').catch(() => "");
        return value === expected ? value : undefined;
      });
      return frame;
    };
    const signInFromGame = async (win: BrowserWindow, appId: string, appUrl: string) => {
      await win.loadURL(appUrl);
      const path = new URL(appUrl).pathname;
      const origin = `http://${appId}.uprising.localhost:${PORT}`;
      const frame = await waitFor("tab counter frame", () => {
        const candidate = frameOf(win, origin);
        return candidate ? candidate : undefined;
      });
      await waitFor("tab counter ready", () => frame.executeJavaScript('Boolean(document.getElementById("bump"))').catch(() => false));
      result.remixCTA = await win.webContents.executeJavaScript(ctaAppearance);
      result.noProgressPromptInitially = await win.webContents.executeJavaScript('!document.querySelector(".keep-progress")?.getClientRects().length');
      await frame.executeJavaScript('document.getElementById("bump").click(); true');
      await waitFor("tab progress count", async () => (await frame.executeJavaScript('document.getElementById("count").textContent').catch(() => "")) === "1");
      await waitFor("progress prompt outside bar", () => win.webContents.executeJavaScript(`(() => {
        const link = document.querySelector(".keep-progress");
        return !!link?.getClientRects().length && !link.closest("header");
      })()`));
      result.keepProgressLink = await win.webContents.executeJavaScript('document.querySelector(".keep-progress").textContent');
      await win.webContents.executeJavaScript('document.querySelector(".keep-progress").click(); true');
      await waitFor("signin page", () => win.webContents.executeJavaScript('location.pathname === "/signin"'));
      await win.webContents.executeJavaScript(`
        document.getElementById("login-username").value = "alice";
        document.getElementById("login-password").value = "password123";
        document.getElementById("login-form").requestSubmit(); true`);
      await waitFor("return to game", () => win.webContents.executeJavaScript(`location.pathname === ${JSON.stringify(path)}`));
    };
    const progressWin = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "tab-progress" } });
    await signInFromGame(progressWin, counterA.id, counterA.url);
    const progressFrame = await waitCounter(progressWin, counterA.id, "1");
    result.tabProgressAfterSignin = await progressFrame.executeJavaScript('document.getElementById("count").textContent');
    const savedA = await call("GET", `/api/apps/${counterA.id}/state`, undefined, { cookie });
    result.tabProgressSaved = JSON.parse(savedA.body.toString()).state;
    result.tabProgressCopyRemoved = await progressWin.webContents.executeJavaScript(`sessionStorage.getItem("homestead:progress:${counterA.id}") === null`);
    progressWin.destroy();

    const accountWin = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "tab-account" } });
    await signInFromGame(accountWin, counterB.id, counterB.url);
    const accountFrame = await waitCounter(accountWin, counterB.id, "5");
    result.accountWinsCount = await accountFrame.executeJavaScript('document.getElementById("count").textContent');
    const savedB = await call("GET", `/api/apps/${counterB.id}/state`, undefined, { cookie });
    result.accountWinsSaved = JSON.parse(savedB.body.toString()).state;
    accountWin.destroy();

    const hideEgg = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "hide-me", name: "Hide Me" })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "hide-me", name: "Hide Me" })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1 id=\"hide-me\">hide me</h1>") },
    ]);
    const hideTarget = JSON.parse((await call("POST", "/api/apps", hideEgg, { cookie })).body.toString()) as { id: string; url: string };
    const visitorHide = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "hide-visitor" } });
    await visitorHide.loadURL(hideTarget.url);
    result.hideButtonForVisitor = await visitorHide.webContents.executeJavaScript('Boolean(document.getElementById("hide-app"))');
    visitorHide.destroy();
    const curatorWin = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "curator" } });
    await curatorWin.loadURL(`${SITE_ORIGIN}/signin`);
    await submitForm(curatorWin, "signup", "monarchwadia", "password123");
    await waitFor("curator signup returns to arcade", () => curatorWin.webContents.executeJavaScript('location.pathname === "/"'));
    await curatorWin.loadURL(hideTarget.url);
    await waitFor("curator hide control", () => curatorWin.webContents.executeJavaScript('Boolean(document.getElementById("hide-app"))'));
    result.hideButtonForCurator = await curatorWin.webContents.executeJavaScript('Boolean(document.getElementById("hide-app"))');
    await curatorWin.webContents.executeJavaScript('window.confirm = () => true; window.alert = (message) => { document.body.dataset.hideError = String(message); }; document.getElementById("hide-app").click(); true');
    await waitFor("curator returns to arcade after hiding", () => curatorWin.webContents.executeJavaScript('location.pathname === "/" ? true : document.body.dataset.hideError ? Promise.reject(new Error("hide failed: " + document.body.dataset.hideError)) : false'), 10000);
    await waitFor("hidden app leaves arcade", () => curatorWin.webContents.executeJavaScript('!document.getElementById("public-apps").textContent.includes("Hide Me")'));
    result.curatorAfterHidePath = await curatorWin.webContents.executeJavaScript("location.pathname");
    result.curatorHiddenFromArcade = await curatorWin.webContents.executeJavaScript('!document.getElementById("public-apps").textContent.includes("Hide Me")');
    curatorWin.destroy();
    const ownerHide = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "hide-owner" } });
    session.fromPartition("hide-owner");
    await ownerHide.loadURL(`${SITE_ORIGIN}/signin`);
    await submitForm(ownerHide, "login", "alice", "password123");
    await waitFor("owner login returns to arcade", () => ownerHide.webContents.executeJavaScript('location.pathname === "/"'));
    await ownerHide.loadURL(hideTarget.url);
    result.ownerSeesHiddenNotice = await ownerHide.webContents.executeJavaScript('document.body.innerText.includes("hidden from the arcade")');
    ownerHide.destroy();
    const hiddenVisitor = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "hide-after" } });
    await hiddenVisitor.loadURL(hideTarget.url);
    result.visitorHiddenPageText = await hiddenVisitor.webContents.executeJavaScript("document.body.innerText");
    hiddenVisitor.destroy();

    const anon = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "anon" } });
    await anon.loadURL(connectInfo.url);
    await waitFor("anonymous preflight", () => anon.webContents.executeJavaScript('Boolean(Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Allow for this visit"))'));
    result.anonymousExplanation = await anon.webContents.executeJavaScript("document.body.textContent.includes('You\\'re visiting without an account')");
    await anon.webContents.executeJavaScript('Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Allow for this visit").click(); true');
    const anonOrigin = `http://${connectInfo.id}.uprising.localhost:${PORT}`;
    result.anonymousConnectLoaded = Boolean(await waitFor("anonymous connect app frame", () => {
      const frame = frameOf(anon, anonOrigin);
      return frame ? frame : undefined;
    }));
    anon.destroy();
    await sitePages(result);
    const legacy = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { partition: "legacy" } });
    await legacy.loadURL(`${SITE_ORIGIN}/signin?next=/make`);
    await submitForm(legacy, "login", "legacy", "password123");
    result.legacyLoginName = await waitFor("legacy login", async () => {
      const name = await legacy.webContents.executeJavaScript('document.getElementById("who")?.textContent || ""');
      return name === "legacy" ? name : undefined;
    });
    await legacy.loadURL(`${SITE_ORIGIN}/a/legacy-app`);
    const legacyOrigin = `http://legacy-app.uprising.localhost:${PORT}`;
    const legacyFrame = await waitFor("legacy app frame", () => {
      const frame = frameOf(legacy, legacyOrigin);
      return frame ? frame : undefined;
    });
    result.legacyApp = await waitFor("legacy app state and capability", async () => {
      try {
        const value = await legacyFrame.executeJavaScript('document.body.dataset.result || ""');
        return typeof value === "string" && value.includes(":") ? value : undefined;
      } catch {
        return undefined;
      }
    });
    legacy.destroy();
    site.destroy();
    home.destroy();
  } catch (error) {
    result.error = String((error as { message?: string })?.message || error);
  }
  console.log(`SERVER_RESULT=${JSON.stringify(result)}`);
  server.close();
  app.whenReady().then(() => {});
  app.quit();
}

// Closing the last window must not end the run between checks.
app.on("window-all-closed", () => {});
app.whenReady().then(main);
