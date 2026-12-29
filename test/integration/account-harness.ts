// Integration harness for signing in to a geekandrobot account from the tray.
import { app, protocol, shell } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "../../src/server/server.ts";
import { registerContentProtocols } from "../../src/sandbox/protocol.ts";
import { createHomestead } from "../../src/app/homestead.ts";

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: "homestead", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const PORT = 8794;
const testRoot = process.env.HOMESTEAD_TEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "homestead-account-it-"));
const userData = path.join(testRoot, "userdata");
fs.mkdirSync(userData, { recursive: true });
app.setPath("userData", userData);

const opened: string[] = [];
(shell as { openExternal: (url: string) => Promise<void> }).openExternal = (url) => {
  opened.push(url);
  return Promise.resolve();
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeout = 10000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await fn();
    if (value) return value;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

app.whenReady().then(async () => {
  const out: Record<string, unknown> = {};
  const server = createServer({
    dataDir: path.join(testRoot, "server"),
    siteHost: "127.0.0.1",
    appDomain: "uprising.localhost",
    secret: "account-secret",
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
    process.env.HOMESTEAD_SITE_URL = `http://127.0.0.1:${PORT}`;

    registerContentProtocols();
    const homestead = createHomestead();
    homestead.registerIpc();
    homestead.start();
    const splash = homestead.launch();
    const js = (code: string) => splash.webContents.executeJavaScript(code, true);

    await waitFor("the account control", () => js('document.getElementById("account-button").textContent === "Sign in"'));
    out.startsSignedOut = await js('document.getElementById("account-button").textContent');

    homestead.createApp("Alpha");
    await waitFor("the app card", () => js('document.querySelectorAll(".card.app").length === 1'));
    await js(`(() => {
      const card = document.querySelector(".card.app");
      card.querySelector(".card-menu-button").click();
      Array.from(card.querySelectorAll(".card-menu-item")).find((b) => b.querySelector(".card-menu-label").textContent === "Publish to site").click();
      return true;
    })()`);
    await waitFor("the sign-in sheet from Publish", () =>
      js('document.getElementById("dialog").open && document.querySelector("#dialog h2")?.textContent === "Sign in"'),
    );
    out.signedOutPublishTitle = await js('document.querySelector("#dialog h2").textContent');
    await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Cancel").click(); true');

    await js('document.getElementById("account-button").click(); true');
    await waitFor("the sign-in sheet", () => js('document.getElementById("dialog").open === true'));
    out.sheetTitle = await js('document.querySelector("#dialog h2")?.textContent ?? ""');
    await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Create an account").click(); true');
    await waitFor("the create-account link", async () => opened.length > 0);
    out.signupUrl = opened[0] ?? "";

    await js(`(() => {
      const inputs = document.querySelectorAll("#dialog input");
      inputs[0].value = "alice";
      inputs[1].value = "wrong";
      Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Sign in").click();
      return true;
    })()`);
    out.wrongError = await waitFor("a failed sign-in message", () =>
      js('(() => { const e = document.querySelector("#dialog .error"); return e && e.textContent && e.textContent !== "Signing in…" ? e.textContent : ""; })()'),
    );
    out.stillSignedOut = await js('document.getElementById("account-button").textContent');

    await js(`(() => {
      document.querySelectorAll("#dialog input")[1].value = "password123";
      Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Sign in").click();
      return true;
    })()`);
    await waitFor("the signed-in account", () => js('document.getElementById("account-button").textContent === "alice"'));
    out.headerAfter = await js('document.getElementById("account-button").textContent');
    out.sheetClosed = await js('document.getElementById("dialog").open === false');
    out.savedFile = fs.existsSync(path.join(userData, "account.json"));

    const restarted = createHomestead();
    restarted.start();
    out.afterRestart = restarted.accountInfo()?.username ?? null;

    await js('document.getElementById("account-button").click(); true');
    await waitFor("the account sheet", () =>
      js('document.getElementById("dialog").open && document.querySelector("#dialog h2")?.textContent === "Account"'),
    );
    out.accountSheet = await js('document.querySelector("#dialog h2").textContent');
    await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Sign out").click(); true');
    await waitFor("signed out", () => js('document.getElementById("account-button").textContent === "Sign in"'));
    out.headerAfterSignOut = await js('document.getElementById("account-button").textContent');
    out.fileGone = !fs.existsSync(path.join(userData, "account.json"));

    const signedOutAgain = createHomestead();
    signedOutAgain.start();
    out.afterSignOutRestart = signedOutAgain.accountInfo()?.username ?? null;
  } catch (error) {
    out.error = String((error && (error as Error).stack) || error);
  }
  console.log(`ACCOUNT_RESULT=${JSON.stringify(out)}`);
  server.close();
  app.quit();
});
