// Integration harness for signing in to a geekandrobot account from the tray.
import { app, BrowserWindow, clipboard, protocol, shell } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer, signToken } from "../../src/server/server.ts";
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
    await waitFor("the Published heading", () => js('document.getElementById("published-heading")?.textContent === "Published"'));
    out.signedOutPublishedNote = await js('document.getElementById("published-note").textContent');
    out.signedOutPublishedCards = await js('document.querySelectorAll("#published-apps .published-card").length');

    const alpha = homestead.createApp("Alpha");
    const alphaContract = path.join(userData, "apps", alpha.id, "app", "homestead.json");
    const alphaJson = JSON.parse(fs.readFileSync(alphaContract, "utf-8"));
    alphaJson.capabilities = ["capture.mic"];
    alphaJson.description = "Grows food.";
    fs.writeFileSync(alphaContract, JSON.stringify(alphaJson, null, 2));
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

    const accountFile = path.join(userData, "account.json");
    const dialogButton = (label: string) =>
      js(`Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === ${JSON.stringify(label)}).click(); true`);
    const waitDialogError = (expected: string) =>
      waitFor(`the error ${expected}`, () =>
        js(`(() => { const value = document.querySelector("#dialog .error")?.textContent ?? ""; return value === ${JSON.stringify(expected)} ? value : ""; })()`),
      );
    const fillDialogInputs = (username: string, password: string) =>
      js(`(() => {
        const inputs = document.querySelectorAll("#dialog input");
        inputs[0].value = ${JSON.stringify(username)};
        inputs[1].value = ${JSON.stringify(password)};
        return true;
      })()`);

    await js('document.getElementById("account-button").click(); true');
    await waitFor("the sign-in sheet", () => js('document.getElementById("dialog").open === true'));
    out.sheetTitle = await js('document.querySelector("#dialog h2")?.textContent ?? ""');
    out.createAccountAction = await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Create account")?.textContent ?? ""');
    await dialogButton("Create account");
    await waitFor("the Create account sheet", () => js('document.querySelector("#dialog h2")?.textContent === "Create account"'));
    out.signupTitle = await js('document.querySelector("#dialog h2")?.textContent ?? ""');
    out.signupNotice = await js('document.querySelector("#dialog p")?.textContent ?? ""');
    out.signupButtons = await js('Array.from(document.querySelectorAll("#dialog button")).map((b) => b.textContent)');
    out.signupPasswordType = await js('document.querySelectorAll("#dialog input")[1].type');
    out.signupAutocompletes = await js('Array.from(document.querySelectorAll("#dialog input")).map((input) => input.autocomplete)');
    await dialogButton("Cancel");
    await waitFor("the signup Cancel to close", () => js('document.getElementById("dialog").open === false'));
    out.signupCancelCloses = true;
    out.signupCancelSignedOut = await js('document.getElementById("account-button").textContent');
    out.signupCancelSaved = fs.existsSync(accountFile);

    await js('document.getElementById("account-button").click(); true');
    await waitFor("the sign-in sheet again", () => js('document.querySelector("#dialog h2")?.textContent === "Sign in"'));
    await dialogButton("Create account");
    await waitFor("the Create account sheet again", () => js('document.querySelector("#dialog h2")?.textContent === "Create account"'));
    await fillDialogInputs("Bad!", "password123");
    await dialogButton("Sign up");
    out.signupUsernameError = await waitDialogError("Username must be 3-32 lowercase letters, digits, or _, and not a reserved word.");
    await fillDialogInputs("carol", "short");
    await dialogButton("Sign up");
    out.signupPasswordError = await waitDialogError("Password must be at least 8 characters.");
    await fillDialogInputs("alice", "password123");
    await dialogButton("Sign up");
    out.signupTakenError = await waitDialogError("That username is taken.");
    out.signupRejectedSignedOut = await js('document.getElementById("account-button").textContent');
    out.signupRejectedNoFile = !fs.existsSync(accountFile);
    await fillDialogInputs("carol", "password123");
    await dialogButton("Sign up");
    await waitFor("the created account", () => js('document.getElementById("account-button").textContent === "carol"'));
    out.signupName = await js('document.getElementById("account-button").textContent');
    out.signupSheetClosed = await js('document.getElementById("dialog").open === false');
    out.signupSavedFile = fs.existsSync(accountFile);
    out.signupSavedPassword = fs.readFileSync(accountFile, "utf-8").includes("password123");
    const signupToken = (JSON.parse(fs.readFileSync(accountFile, "utf-8")) as { token: string }).token;
    const meResponse = await fetch(`http://127.0.0.1:${PORT}/api/me`, { headers: { authorization: `Bearer ${signupToken}` } });
    out.signupRemoteName = ((await meResponse.json()) as { username?: string }).username;
    await js('document.getElementById("account-button").click(); true');
    await waitFor("carol's account sheet", () => js('document.querySelector("#dialog h2")?.textContent === "Account"'));
    await dialogButton("Sign out");
    await waitFor("carol signed out", () => js('document.getElementById("account-button").textContent === "Sign in"'));
    out.signupSignedOut = await js('document.getElementById("account-button").textContent');
    out.signupSignedOutFileGone = !fs.existsSync(accountFile);

    await js('document.getElementById("account-button").click(); true');
    await waitFor("the sign-in sheet for alice", () => js('document.querySelector("#dialog h2")?.textContent === "Sign in"'));
    await fillDialogInputs("alice", "wrong");
    await js('Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === "Sign in").click(); true');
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

    const clickPublish = () => js(`(() => {
      const card = document.querySelector(".card.app");
      card.querySelector(".card-menu-button").click();
      Array.from(card.querySelectorAll(".card-menu-item")).find((b) => b.querySelector(".card-menu-label").textContent === "Publish to site").click();
      return true;
    })()`);
    const clickButton = (label: string) =>
      js(`Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === ${JSON.stringify(label)}).click(); true`);
    const sheetText = () => js('document.getElementById("dialog").textContent');

    await clickPublish();
    await waitFor("the visibility choice", () => js('Boolean(document.querySelector("#dialog select"))'));
    out.firstPublishTitle = await js('document.querySelector("#dialog h2").textContent');
    out.visibilityOptions = await js('Array.from(document.querySelectorAll("#dialog option")).map((o) => o.value)');
    out.visibilityDefault = await js('document.querySelector("#dialog select").value');
    out.firstPublishText = await sheetText();
    await js('document.querySelector("#dialog select").value = "link"; true');
    await clickButton("Publish");
    await waitFor("the publish to finish", () => js('document.getElementById("dialog").open === false'));
    const token = signToken({ username: "alice" }, "account-secret");
    const remote = await fetch(`http://127.0.0.1:${PORT}/api/apps`, { headers: { authorization: `Bearer ${token}` } });
    const remoteList = (await remote.json()) as Array<{ id: string; url: string; visibility: string }>;
    out.remoteVisibility = remoteList.map((entry) => entry.visibility);

    await waitFor("the Published card", () => js('document.querySelectorAll("#published-apps .published-card").length === 1'));
    out.publishedTitle = await js('document.querySelector("#published-apps .published-title").textContent');
    out.publishedVisibility = await js('document.querySelector("#published-apps .published-visibility").textContent');
    out.publishedClapsBefore = await js('document.querySelector("#published-apps .published-claps").textContent');
    out.publishedActions = await js('Array.from(document.querySelectorAll("#published-apps .published-card button")).map((b) => b.textContent)');
    const clickPublishedAction = (label: string) =>
      js(`Array.from(document.querySelectorAll("#published-apps .published-card button")).find((b) => b.textContent === ${JSON.stringify(label)}).click(); true`);
    const clickDialogButton = (label: string) =>
      js(`Array.from(document.querySelectorAll("#dialog button")).find((b) => b.textContent === ${JSON.stringify(label)}).click(); true`);
    await clickPublishedAction("Permissions");
    await waitFor("the published permissions sheet", () => js('document.getElementById("dialog").open && document.querySelector("#dialog h2")?.textContent === "Permissions — Alpha"'));
    out.permissionsSheetTitle = await js('document.querySelector("#dialog h2").textContent');
    out.permissionsDescription = await js('document.querySelector("#dialog .permission-description")?.textContent ?? ""');
    out.permissionsRows = await js('document.querySelectorAll("#dialog .permission-row").length');
    out.permissionsRowText = await js('document.querySelector("#dialog .permission-row")?.textContent ?? ""');
    out.permissionActionsBefore = await js('Array.from(document.querySelectorAll("#dialog .permission-row button")).map((b) => b.textContent)');
    await js('document.querySelector("#dialog .permission-row button:last-child").click(); true');
    await waitFor("the remote permission grant", () => js('document.querySelector("#dialog .permission-row button:last-child")?.textContent === "Allowed"'));
    const remotePermissionGranted = async () => {
      const response = await fetch(`http://127.0.0.1:${PORT}/api/apps/${remoteList[0].id}/capabilities`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const data = (await response.json()) as { rows: Array<{ granted: boolean; denied: boolean }> };
      return data.rows[0];
    };
    out.permissionGrantedRemote = (await remotePermissionGranted()).granted;
    out.permissionActionsAfter = await js('Array.from(document.querySelectorAll("#dialog .permission-row button")).map((b) => b.textContent)');
    await js('document.querySelector("#dialog .permission-row button:first-child").click(); true');
    await waitFor("the remote permission reset", () => js('document.querySelector("#dialog .permission-row button:last-child")?.textContent === "Off"'));
    const resetRow = await remotePermissionGranted();
    out.permissionResetRemote = !resetRow.granted && !resetRow.denied;
    out.permissionActionsReset = await js('Array.from(document.querySelectorAll("#dialog .permission-row button")).map((b) => b.textContent)');
    await clickDialogButton("Close");
    const openBefore = opened.length;
    await js('Array.from(document.querySelectorAll("#published-apps .published-card button")).find((b) => b.textContent === "Open").click(); true');
    await waitFor("the published app to open", async () => opened.length > openBefore);
    out.publishedOpened = opened[opened.length - 1];
    await js('Array.from(document.querySelectorAll("#published-apps .published-card button")).find((b) => b.textContent === "Copy link").click(); true');
    const copiedText = async () => String(await clipboard.readText());
    await waitFor("the published link to be copied", async () => (await copiedText()).endsWith("/alice/alpha"));
    out.publishedCopied = await copiedText();
    out.publishedCopyToast = await js('Array.from(document.querySelectorAll(".toast")).map((e) => e.textContent).at(-1) ?? ""');
    await fetch(`http://127.0.0.1:${PORT}/api/apps/${remoteList[0].id}/clap`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    await js("renderPublished().then(() => true)");
    out.publishedClaps = await js('document.querySelector("#published-apps .published-claps").textContent');
    const forged = new BrowserWindow({
      show: false,
      webPreferences: {
        preload: path.join(import.meta.dirname, "forged-preload.cjs"),
        contextIsolation: true,
        sandbox: true,
      },
    });
    await forged.loadURL("data:text/html,<title>forged</title>");
    const forgedInvoke = (channel: string, ...args: unknown[]) =>
      forged.webContents.executeJavaScript(
        `window.forge.invoke(${JSON.stringify(channel)}, ...${JSON.stringify(args)}).then(() => "allowed", () => "rejected")`,
        true,
      );
    out.forgedPublishedList = await forgedInvoke("homestead:published-apps");
    out.forgedPublishedDelete = await forgedInvoke("homestead:delete-published", remoteList[0].id);
    out.forgedPublishedPermissions = await forgedInvoke("homestead:published-permissions", remoteList[0].id);
    out.forgedSetPublishedPermission = await forgedInvoke("homestead:set-published-permission", remoteList[0].id, "capture.mic", "grant");
    out.forgedSignUp = await forgedInvoke("homestead:sign-up", "mallory", "password123");
    const forgedLogin = await fetch(`http://127.0.0.1:${PORT}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "mallory", password: "password123" }),
    });
    out.forgedSignUpCreatedNothing = forgedLogin.status === 401;
    out.forgedSignUpKeptAccount = homestead.accountInfo()?.username;
    const openedBeforeForged = opened.length;
    out.forgedPublishedOpen = await forgedInvoke("homestead:open-published", remoteList[0].url);
    out.forgedOpenedNothing = opened.length === openedBeforeForged;
    forged.destroy();
    out.invalidOpenUrl = await homestead
      .openPublished(splash.webContents, "https://example.com/alice/alpha")
      .then(() => "allowed", (error: Error) => error.message);
    out.invalidDeleteId = await homestead
      .deletePublished(splash.webContents, "../alpha")
      .then(() => "allowed", (error: Error) => error.message);
    out.invalidPermissionId = await homestead
      .publishedPermissions(splash.webContents, "../alpha")
      .then(() => "allowed", (error: Error) => error.message);
    out.invalidPermissionCapability = await homestead
      .setPublishedPermission(splash.webContents, "alpha", "camera", "grant")
      .then(() => "allowed", (error: Error) => error.message);
    out.invalidPermissionAction = await homestead
      .setPublishedPermission(splash.webContents, "alpha", "capture.mic", "allow")
      .then(() => "allowed", (error: Error) => error.message);
    out.permissionStillOff = !(await remotePermissionGranted()).granted;
    out.publishedStillThere = await js('document.querySelectorAll("#published-apps .published-card").length === 1');

    await clickPublish();
    await waitFor("the update sheet", () => js('document.querySelector("#dialog h2")?.textContent === "Update · Alpha"'));
    out.updateText = await sheetText();
    out.updateHasChoice = await js('Boolean(document.querySelector("#dialog select"))');
    await clickButton("Update");
    await waitFor("the update to finish", () => js('document.getElementById("dialog").open === false'));
    await waitFor("the updated Published card", () => js('document.querySelectorAll("#published-apps .published-card").length === 1'));

    await js('window.__deletePrompt = ""; window.confirm = (message) => { window.__deletePrompt = message; return false; }; true');
    await js('Array.from(document.querySelectorAll("#published-apps .published-card button")).find((b) => b.textContent === "Delete").click(); true');
    await new Promise((resolve) => setTimeout(resolve, 150));
    out.deletePrompt = await js('window.__deletePrompt');
    out.deleteCancelledCards = await js('document.querySelectorAll("#published-apps .published-card").length');
    await js('window.confirm = () => true; true');
    await js('Array.from(document.querySelectorAll("#published-apps .published-card button")).find((b) => b.textContent === "Delete").click(); true');
    await waitFor("the Published card to be deleted", () => js('document.querySelectorAll("#published-apps .published-card").length === 0'));
    out.deleteToast = await js('Array.from(document.querySelectorAll(".toast")).map((e) => e.textContent).at(-1) ?? ""');
    const afterDelete = await fetch(`http://127.0.0.1:${PORT}/api/apps`, { headers: { authorization: `Bearer ${token}` } });
    out.deletedRemotely = ((await afterDelete.json()) as unknown[]).length === 0;

    const doomed = homestead.createApp("Doomed");
    await homestead.publishApp(splash.webContents, doomed.id, "public");
    await js("renderPublished().then(() => true)");
    await waitFor("the second Published card", () => js('document.querySelectorAll("#published-apps .published-card").length === 1'));
    await clickPublishedAction("Permissions");
    await waitFor("the empty published permissions sheet", () => js('document.getElementById("dialog").open && document.querySelector("#dialog h2")?.textContent === "Permissions — Doomed"'));
    out.permissionsEmpty = await waitFor("the empty permissions message", () =>
      js('(() => { const value = document.querySelector("#dialog .permission-list p")?.textContent ?? ""; return value === "This app has not asked for any permissions." ? value : ""; })()'),
    );
    await clickDialogButton("Close");
    const doomedList = (await (await fetch(`http://127.0.0.1:${PORT}/api/apps`, { headers: { authorization: `Bearer ${token}` } })).json()) as Array<{ id: string }>;
    await fetch(`http://127.0.0.1:${PORT}/api/apps/${doomedList[0].id}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
    await js('window.confirm = () => true; true');
    await js('Array.from(document.querySelectorAll("#published-apps .published-card button")).find((b) => b.textContent === "Delete").click(); true');
    out.deleteFailedToast = await waitFor("the failed delete message", () =>
      js('(() => { const text = Array.from(document.querySelectorAll(".toast")).map((e) => e.textContent).at(-1) ?? ""; return text.startsWith("Could not delete Doomed:") ? text : ""; })()'),
    );
    out.deleteFailedKeepsCard = await js('document.querySelectorAll("#published-apps .published-card").length === 1');
    await js('renderPublished().then(() => true)');
    await waitFor("the empty Published list", () => js('document.getElementById("published-note").textContent === "No published apps yet. Publish an app from its card menu."'));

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

    // Reaches past `private`: the site only issues seven-day sessions.
    (homestead as unknown as { account: unknown }).account = {
      username: "alice",
      token: signToken({ username: "alice" }, "account-secret", -10),
    };
    out.expiredHeaderBefore = await js('(() => { const button = document.getElementById("account-button"); button.textContent = "alice"; return button.textContent; })()');
    await clickPublish();
    await waitFor("the sign-in sheet after expiry", () =>
      js('document.getElementById("dialog").open && document.querySelector("#dialog h2")?.textContent === "Sign in"'),
    );
    out.expiredReason = await js('document.querySelector("#dialog .error").textContent');
    out.expiredHeaderAfter = await js('document.getElementById("account-button").textContent');
    out.expiredPublishedNote = await js('document.getElementById("published-note").textContent');
  } catch (error) {
    out.error = String((error && (error as Error).stack) || error);
  }
  console.log(`ACCOUNT_RESULT=${JSON.stringify(out)}`);
  server.close();
  app.quit();
});
