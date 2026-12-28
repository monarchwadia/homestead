// Integration harness for web playback. Serves a parent page with the real
// player and an app origin with the real bootstrapper and worker, then plays a
// real packed egg.
import { app, BrowserWindow } from "electron";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { packArchive } from "../../src/store/archive.ts";

const playerSource = fs.readFileSync(path.join(process.cwd(), "src/player/player.js"), "utf-8");
const eggSource = fs.readFileSync(path.join(process.cwd(), "src/player/egg.js"), "utf-8");
const bootSource = fs.readFileSync(path.join(process.cwd(), "src/web/bootstrapper.js"), "utf-8");
const swSource = fs.readFileSync(path.join(process.cwd(), "src/web/sw.js"), "utf-8");
const sdkSource = fs.readFileSync(path.join(process.cwd(), "src/sdk/sdk.js"), "utf-8");

function makeEgg(): Buffer {
  return packArchive([
    {
      path: "app/index.html",
      type: "file",
      data: Buffer.from(`<!doctype html><html><head><meta charset="utf-8"><title>egg app</title>
<script></script>
<script src="https://example.com/external.js"></script>
</head><body>
<script src="./sdk.js"></script>
<script>
homestead.action("ping", () => "pong");
homestead.action("echo", (input) => input);
homestead.action("set_state", () => { homestead.state.set("x", 1); return true; });
homestead.action("ask", async () => await homestead.confirm("Title", "Content"));
homestead.action("cap", async () => await homestead.requestCapability("capture.mic"));
homestead.action("save", async () => await homestead.saveFile("a.txt", "text/plain", new Uint8Array([1, 2, 3])));
homestead.action("fail", () => { homestead.error("web oops"); return "ok"; });
homestead.action("try_fetch", () => Promise.race([fetch("https://example.com/").then(() => "allowed", () => "blocked"), new Promise(function (r) { setTimeout(function () { r("blocked"); }, 1500); })]));
homestead.action("try_data_fetch", () => fetch("data:text/plain,hi").then(() => "allowed", () => "blocked"));
homestead.action("try_popup", () => String(window.open("https://example.com/")));
homestead.action("try_webrtc", () => { if (typeof window.RTCPeerConnection === "undefined") return "blocked"; try { new RTCPeerConnection(); return "allowed"; } catch { return "blocked"; } });
homestead.action("try_service_worker", async () => { try { await navigator.serviceWorker.register("/evil-sw.js"); return "allowed"; } catch (error) { return "blocked:" + error.name; } });
homestead.action("try_child_rtc", () => { const f = document.createElement("iframe"); document.body.appendChild(f); try { return typeof f.contentWindow.RTCPeerConnection; } catch { return "blocked"; } });
homestead.action("try_inline_injection", () => new Promise(function (resolve) { window.__injectedInline = false; const s = document.createElement("script"); s.textContent = "window.__injectedInline = true"; document.head.appendChild(s); setTimeout(function () { resolve(Boolean(window.__injectedInline)); }, 200); }));
homestead.action("try_ws", () => new Promise(function (resolve) { try { const ws = new WebSocket("wss://example.com/"); ws.onopen = function () { resolve("open"); }; ws.onerror = function () { resolve("blocked"); }; setTimeout(function () { resolve("blocked"); }, 1500); } catch { resolve("blocked"); } }));
</script></body></html>`.replace(/\n/g, "\r\n")),
    },
    { path: "app/sdk.js", type: "file", data: Buffer.from(sdkSource) },
    { path: "app/evil-sw.js", type: "file", data: Buffer.from("self.addEventListener('fetch', () => {});") },
  ]);
}

const PARENT_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>site</title></head>
<body><div id="slot"></div>
<script type="module">
import { createPlayer } from "/player.js";
window.hostCalls = [];
window.host = {
  getState: async () => ({}),
  getCapabilities: async () => ({}),
  setState: (key, value) => window.hostCalls.push(["setState", key, value]),
  confirm: async (title, content) => { window.hostCalls.push(["confirm", title, content]); return { ok: true }; },
  requestCapability: async (name) => { window.hostCalls.push(["capability", name]); return "denied"; },
  saveFile: async (name, mimeType, data) => {
    window.hostCalls.push(["save", name, mimeType, Array.from(new Uint8Array(data))]);
    return { canceled: true };
  },
  onError: (message) => window.hostCalls.push(["error", String(message)]),
};
window.frame = document.getElementById("slot").appendChild(document.createElement("iframe"));
window.player = createPlayer(window.frame, {
  host: window.host,
  app: { id: "demo", name: "Demo" },
  appOrigin: window.appOrigin,
});
fetch("/app.egg").then((r) => r.arrayBuffer()).then((egg) => {
  window.player.loadEgg(egg, window.appOrigin + "/__boot");
});
window.invoke = (action, input) => window.player.invoke(action, input);
</script></body></html>`;

const BOOT_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>boot</title>
<script src="/__config.js"></script></head>
<body><script type="module" src="/bootstrapper.js"></script></body></html>`;

let parent: http.Server;
let appServer: http.Server;

function listen(handler: (req: http.IncomingMessage, res: http.ServerResponse) => void): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, port: typeof address === "object" && address ? address.port : 0 });
    });
  });
}

function serve(res: http.ServerResponse, type: string, body: string | Buffer, extraHeaders: Record<string, string> = {}) {
  res.writeHead(200, { "Content-Type": type, ...extraHeaders });
  res.end(body);
}
const WEB_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'";

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeout = 10000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await fn();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function main() {
  const result: Record<string, unknown> = {};
  const egg = makeEgg();
  const parentListen = await listen((req, res) => {
    const url = req.url || "/";
    if (url === "/player.js") return serve(res, "text/javascript", playerSource);
    if (url === "/app.egg") return serve(res, "application/octet-stream", egg);
    return serve(res, "text/html", PARENT_HTML);
  });
  let bootRequests = 0;
  const appListen = await listen((req, res) => {
    const url = (req.url || "/").split("?")[0];
    if (url === "/__boot") bootRequests += 1;
    const parentOrigin = `http://127.0.0.1:${parentListen.port}`;
    if (url === "/sw.js") return serve(res, "text/javascript", swSource.replaceAll("__HOMESTEAD_PARENT_ORIGIN__", parentOrigin));
    if (url === "/bootstrapper.js") return serve(res, "text/javascript", bootSource);
    if (url === "/egg.js") return serve(res, "text/javascript", eggSource);
    const bootCsp = `${WEB_CSP}; frame-ancestors ${parentOrigin}`;
    if (url === "/__config.js") {
      return serve(res, "text/javascript", `window.__HOMESTEAD_PARENT_ORIGIN__ = ${JSON.stringify(parentOrigin)};`);
    }
    if (url === "/__boot") return serve(res, "text/html", BOOT_HTML, { "Content-Security-Policy": bootCsp });
    if (String(req.headers.accept || "").includes("text/html")) return serve(res, "text/html", BOOT_HTML, { "Content-Security-Policy": bootCsp });
    res.writeHead(404);
    res.end();
  });
  parent = parentListen.server;
  appServer = appListen.server;
  const appOrigin = `http://localhost:${appListen.port}`;
  const parentUrl = `http://127.0.0.1:${parentListen.port}/`;
  parent.removeAllListeners("request");
  parent.on("request", (req, res) => {
    const url = req.url || "/";
    if (url === "/player.js") return serve(res, "text/javascript", playerSource);
    if (url === "/app.egg") return serve(res, "application/octet-stream", egg);
    return serve(res, "text/html", PARENT_HTML.replaceAll("window.appOrigin", JSON.stringify(appOrigin)), {
      "Content-Security-Policy": `frame-src ${appOrigin}; frame-ancestors 'self'`,
    });
  });

  const win = new BrowserWindow({ show: false, width: 900, height: 700 });
  win.webContents.on("console-message", (_event, _level, message) => console.error("WEB CONSOLE:", message));
  await win.loadURL(parentUrl);
  const run = (code: string) => win.webContents.executeJavaScript(code);
  try {
    await waitFor("egg app connected", async () => {
      try {
        const ping = await Promise.race([
          run(`window.invoke("ping")`),
          new Promise((resolve) => setTimeout(() => resolve("pending"), 500)),
        ]);
        return ping === "pong";
      } catch {
        return false;
      }
    }, 15000);
    result.ping = await run(`window.invoke("ping")`);
    result.echo = await run(`window.invoke("echo", { a: 1 })`);
    result.state = await run(`window.invoke("set_state")`);
    result.ask = await run(`window.invoke("ask")`);
    result.cap = await run(`window.invoke("cap")`);
    result.save = await run(`window.invoke("save")`);
    result.fail = await run(`window.invoke("fail")`);
    try {
      await run(`window.invoke("nope")`);
      result.unknown = "resolved";
    } catch (error) {
      result.unknown = String((error as { message?: string })?.message || error);
    }
    await waitFor("host calls", async () => {
      const calls = await run(`JSON.stringify(window.hostCalls)`).then((raw: string) => JSON.parse(raw));
      return calls.some((call: string[]) => call[0] === "error") ? true : undefined;
    });
    result.hostCalls = await run(`JSON.stringify(window.hostCalls)`).then((raw: string) => JSON.parse(raw));
    result.tryFetch = await run(`window.invoke("try_fetch")`);
    result.tryWs = await run(`window.invoke("try_ws")`);
    result.tryDataFetch = await run(`window.invoke("try_data_fetch")`);
    result.tryPopup = await run(`window.invoke("try_popup")`);
    result.tryWebrtc = await run(`window.invoke("try_webrtc")`);
    result.tryInlineInjection = await run(`window.invoke("try_inline_injection")`);
    result.tryServiceWorker = await run(`window.invoke("try_service_worker")`);
    result.tryChildRtc = await run(`window.invoke("try_child_rtc")`);
    await run(`window.frame.src = window.appOrigin + "/index.html"; true`);
    result.reloadPing = await waitFor("ping after reload", async () => {
      try {
        const ping = await Promise.race([
          run(`window.invoke("ping")`),
          new Promise((resolve) => setTimeout(() => resolve("pending"), 500)),
        ]);
        return ping === "pong" ? ping : undefined;
      } catch {
        return undefined;
      }
    }, 10000);
    result.bootRequests = bootRequests;

    const evil = await listen((_req, res) => {
      serve(res, "text/html", `<!doctype html><html><body><iframe id="f" src="${appOrigin}/__boot"></iframe></body></html>`);
    });
    const evilWin = new BrowserWindow({ show: false });
    const evilConsole: string[] = [];
    evilWin.webContents.on("console-message", (_event, _level, message) => evilConsole.push(String(message)));
    await evilWin.loadURL(`http://127.0.0.1:${evil.port}/`);
    await new Promise((resolve) => setTimeout(resolve, 500));
    result.evilFrameBlocked = evilConsole.some((line) => line.includes("frame-ancestors"));
    evilWin.destroy();
    evil.server.close();

    const evilApp = await listen((_req, res) => {
      serve(res, "text/html", `<!doctype html><html><body><iframe src="${appOrigin}/index.html"></iframe></body></html>`);
    });
    const evilAppWin = new BrowserWindow({ show: false });
    const evilAppConsole: string[] = [];
    evilAppWin.webContents.on("console-message", (_event, _level, message) => evilAppConsole.push(String(message)));
    await evilAppWin.loadURL(`http://127.0.0.1:${evilApp.port}/`);
    await new Promise((resolve) => setTimeout(resolve, 700));
    result.evilAppFrameBlocked = evilAppConsole.some((line) => line.includes("frame-ancestors"));
    evilAppWin.destroy();
    evilApp.server.close();
  } catch (error) {
    result.error = String((error as { message?: string })?.message || error);
  }
  console.log(`WEB_RESULT=${JSON.stringify(result)}`);
  win.destroy();
  parent.close();
  appServer.close();
  app.quit();
}

app.whenReady().then(main);
