// Integration harness for the player. Boots two local origins: a parent page
// that runs the real player library, and an app frame that runs the real SDK.
// Prints one JSON result. Run with:
//   xvfb-run -a electron test/integration/player-harness.ts --no-sandbox ...
import { app, BrowserWindow } from "electron";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const playerSource = fs.readFileSync(path.join(process.cwd(), "src/player/player.js"), "utf-8");
const sdkSource = fs.readFileSync(path.join(process.cwd(), "src/sdk/sdk.js"), "utf-8");

const APP_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>app</title></head><body>
<script src="/sdk.js"></script>
<script>
homestead.action("ping", () => "pong");
homestead.action("echo", (input) => input);
homestead.action("set_state", () => { homestead.state.set("x", 1); return true; });
homestead.action("ask", async () => await homestead.confirm("Title", "Content"));
homestead.action("cap", async () => await homestead.requestCapability("capture.mic"));
homestead.action("save", async () => await homestead.saveFile("a.txt", "text/plain", new Uint8Array([1, 2, 3])));
homestead.action("fail", () => { homestead.error("app oops"); return "ok"; });
homestead.action("probe_parent", () => {
  try { return String(window.parent.document.title); }
  catch (error) { return error.name; }
});
homestead.action("probe_frame", () => ({
  frameTitle: document.title,
  hasState: document.documentElement.dataset.seen === "1",
  stateValue: homestead.state.get("x"),
}));
</script></body></html>`;

const PARENT_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>parent</title></head>
<body><div id="slot"></div>
<script type="module">
import { createPlayer } from "/player.js";
window.hostCalls = [];
window.host = {
  getState: async () => ({ saved: true }),
  getCapabilities: async () => ({ "capture.mic": "denied" }),
  setState: (key, value) => { window.hostCalls.push(["setState", key, value]); },
  confirm: async (title, content) => { window.hostCalls.push(["confirm", title, content]); return { ok: true }; },
  requestCapability: async (name) => { window.hostCalls.push(["capability", name]); return "approved"; },
  saveFile: async (name, mimeType, data) => {
    window.hostCalls.push(["save", name, mimeType, Array.from(new Uint8Array(data))]);
    return { filePath: "/tmp/a.txt" };
  },
  onError: (message) => { window.hostCalls.push(["error", message]); },
};
window.appOrigin = location.origin.replace("parent", "app");
window.frame = document.getElementById("slot").appendChild(document.createElement("iframe"));
window.frame.style.width = "500px";
window.frame.style.height = "400px";
window.player = createPlayer(window.frame, { host: window.host, app: { id: "t", name: "Test" }, appOrigin: window.appOrigin });
window.player.load(window.appOrigin + "/index.html");
window.invoke = (action, input) => window.player.invoke(action, input);
</script></body></html>`;

let parentServer: http.Server;
let appServer: http.Server;

function listen(handler: (req: http.IncomingMessage, res: http.ServerResponse) => void): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({ server, port });
    });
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

async function main() {
  const result: Record<string, unknown> = {};
  const parent = await listen((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(PARENT_HTML.replaceAll("parent", "127.0.0.1"));
  });
  const appOrigin = await listen((req, res) => {
    const url = req.url || "/";
    if (url === "/sdk.js") {
      res.writeHead(200, { "Content-Type": "text/javascript" });
      res.end(sdkSource);
    } else if (url === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(APP_HTML);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  parentServer = parent.server;
  appServer = appOrigin.server;
  // Use two hostnames so the parent and app are different sites as well as
  // different origins, as they are in production.
  const parentOrigin = `http://127.0.0.1:${parent.port}`;
  const appUrl = `http://localhost:${appOrigin.port}`;
  const parentHtml = PARENT_HTML.replace('window.appOrigin = location.origin.replace("parent", "app");', `window.appOrigin = ${JSON.stringify(appUrl)};`);
  parent.server.removeAllListeners("request");
  parent.server.on("request", (req, res) => {
    if ((req.url || "/") === "/player.js") {
      res.writeHead(200, { "Content-Type": "text/javascript" });
      res.end(playerSource);
    } else {
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(parentHtml);
    }
  });

  const win = new BrowserWindow({ show: false, width: 900, height: 700 });
  await win.loadURL(parentOrigin + "/");
  const run = (code: string) => win.webContents.executeJavaScript(code);

  try {
    await waitFor("handshake", () => run(`window.frame.contentWindow !== null && document.getElementById("slot").firstChild.sandbox.length > 0`));
    await waitFor("app connection", async () => {
      try {
        return (await run(`window.invoke("ping")`)) === "pong";
      } catch {
        return false;
      }
    });
    result.ping = await run(`window.invoke("ping")`);
    result.echo = await run(`window.invoke("echo", { a: 1 })`);
    result.sandbox = await run(`document.getElementById("slot").firstChild.getAttribute("sandbox")`);
    result.probeParent = await run(`window.invoke("probe_parent")`);
    await run(`window.invoke("set_state")`);
    result.ask = await run(`window.invoke("ask")`);
    result.cap = await run(`window.invoke("cap")`);
    result.save = await run(`window.invoke("save")`);
    result.fail = await run(`window.invoke("fail")`);
    result.hostCalls = await run(`JSON.stringify(window.hostCalls)`).then((raw: string) => JSON.parse(raw));
  } catch (error) {
    result.error = String((error as { message?: string })?.message || error);
  }

  console.log(`PLAYER_RESULT=${JSON.stringify(result)}`);
  win.destroy();
  parentServer.close();
  appServer.close();
  app.quit();
}

app.whenReady().then(main);
