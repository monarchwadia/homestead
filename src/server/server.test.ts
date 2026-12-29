import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { packArchive, unpackArchive } from "../store/archive.ts";
import {
  COPY_APP_LINK_ACTION,
  DOWNLOAD_EGG_ACTION,
  DOWNLOAD_HOMESTEAD_ACTIONS,
  EDIT_APP_ACTION,
  EDIT_APP_STEPS,
  OPEN_IN_HOMESTEAD_ACTION,
  PUBLISH_MAKES_COPY,
  PUBLISH_UPDATES_APP,
} from "../../manage-apps/expectations.ts";
import { DatabaseSync } from "node:sqlite";
import { createServer, hashPassword, isValidUsername, mapReleases, signToken, verifyPassword, verifyToken } from "./server.ts";
import { openDatabase } from "./database.ts";

function closeServer(server: import("node:http").Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}
// d~start(+server_accounts_test, :server.accounts)

test("a password hash verifies the right password and rejects another", () => {
  const hash = hashPassword("correct horse");
  assert.notEqual(hash, "correct horse");
  assert.equal(verifyPassword("correct horse", hash), true);
  assert.equal(verifyPassword("wrong", hash), false);
});

test("a username is 3 to 32 lowercase letters, digits, or _", () => {
  for (const good of ["bob", "bob_2", "a_".repeat(16).slice(0, 32)]) assert.equal(isValidUsername(good), true, good);
  for (const bad of ["ab", "Alice", "bob-smith", "bob smith", "bob.smith", "a".repeat(33), 7]) assert.equal(isValidUsername(bad), false, String(bad));
});

test("a JWT round-trips and rejects tampering", () => {
  const token = signToken({ username: "alice" }, "secret", 1000);
  assert.deepEqual(verifyToken(token, "secret", 0)?.username, "alice");
  assert.equal(verifyToken(`${token}x`, "secret", 0), null);
  assert.equal(verifyToken(token, "other", 0), null);
  assert.equal(verifyToken(token, "secret", Math.floor(Date.now() / 1000) + 1001), null);
});
// d~end(+server_accounts_test)

// d~start(+server_publish_test, :server.publish, :server.serving)
function start(dataDir: string): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer({
      dataDir,
      siteHost: "geekandrobot.localhost",
      appDomain: "uprising.localhost",
      secret: "test-secret",
      secureCookies: false,
    });
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({ server, port: typeof address === "object" && address ? address.port : 0 });
    });
  });
}

function call(port: number, host: string, method: string, route: string, body?: Buffer | string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, method, path: route, headers: { host, ...headers } },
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

function egg(manifestId = "demo", name = "Demo"): Buffer {
  return packArchive([
    {
      path: "manifest.json",
      type: "file",
      data: Buffer.from(JSON.stringify({ id: manifestId, name })),
    },
    {
      path: "app/homestead.json",
      type: "file",
      data: Buffer.from(JSON.stringify({ id: manifestId, name })),
    },
    { path: "app/index.html", type: "file", data: Buffer.from('<h1>demo</h1><script src="homestead://sdk/sdk.js"></script>') },
    { path: "data/secret.json", type: "file", data: Buffer.from("{\"secret\":true}") },
  ]);
}

test("signup, login, and me use a session", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const seed = openDatabase(dir);
  seed.putUser("Old-Name", hashPassword("password123"));
  seed.close();
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    assert.equal(signup.status, 201);
    const cookie = String(signup.headers["set-cookie"] ?? "").split(";")[0];
    assert.match(cookie, /^sid=/);
    assert.match(String(signup.headers["set-cookie"]), /HttpOnly/i);
    assert.equal((await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" })).status, 409);
    assert.equal((await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "x", password: "password123" }), { "content-type": "application/json" })).status, 400);
    for (const bad of ["Alice", "bob-smith", "bob smith", "bob.smith", "posts", "by", "api"]) {
      const rejected = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: bad, password: "password123" }), { "content-type": "application/json" });
      assert.equal(rejected.status, 400, bad);
      assert.match(JSON.parse(rejected.body.toString()).error, /lowercase letters, digits, or _/);
    }
    assert.equal((await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "bob_2", password: "password123" }), { "content-type": "application/json" })).status, 201);
    assert.equal((await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "bob", password: "short" }), { "content-type": "application/json" })).status, 400);
    assert.equal((await call(port, site, "POST", "/api/login", JSON.stringify({ username: "Old-Name", password: "password123" }), { "content-type": "application/json" })).status, 200);
    const me = await call(port, site, "GET", "/api/me", undefined, { cookie });
    assert.equal(me.status, 200);
    assert.equal(JSON.parse(me.body.toString()).username, "alice");
    assert.equal((await call(port, site, "POST", "/api/login", JSON.stringify({ username: "alice", password: "wrong" }), { "content-type": "application/json" })).status, 401);
    const login = await call(port, site, "POST", "/api/login", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    assert.equal(login.status, 200);
    assert.ok(JSON.parse(login.body.toString()).token);
    assert.equal((await call(port, site, "GET", "/api/me")).status, 401);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("publish requires a session, strips data, and serves the app on its origin", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    assert.equal((await call(port, site, "POST", "/api/apps", egg())).status, 401);
    const signup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookie = String(signup.headers["set-cookie"] ?? "").split(";")[0];
    const bad = await call(port, site, "POST", "/api/apps", Buffer.from("nope"), { cookie });
    assert.equal(bad.status, 400);
    const published = await call(port, site, "POST", "/api/apps", egg(), { cookie });
    assert.equal(published.status, 201);
    const info = JSON.parse(published.body.toString());
    assert.match(info.url, /\/alice\/demo$/);
    const appHost = `${info.id}.uprising.localhost`;
    const app = await call(port, appHost, "GET", "/index.html");
    assert.equal(app.status, 200);
    assert.match(app.body.toString(), /<h1>demo<\/h1>/);
    assert.match(app.body.toString(), /src="\/__sdk.js"/);
    assert.doesNotMatch(app.body.toString(), /homestead:\/\/sdk/);
    const sdk = await call(port, appHost, "GET", "/__sdk.js");
    assert.equal(sdk.status, 200);
    assert.match(sdk.body.toString(), /window\.homestead/);
    assert.doesNotMatch(String(app.headers["content-security-policy"] ?? ""), /frame-ancestors/);
    assert.match(String(app.headers["content-security-policy"]), /worker-src 'none'/);
    assert.equal((await call(port, appHost, "GET", "/../data/secret.json")).status, 404);
    const home = await call(port, site, "GET", "/alice/demo", undefined, { cookie });
    assert.equal(home.status, 200);
    assert.match(String(home.headers["content-security-policy"]), /frame-src http:\/\/[a-z0-9-]+\.uprising\.localhost/);
    assert.match(String(home.headers["content-security-policy"]), /frame-ancestors 'self'/);
    assert.equal((await call(port, site, "GET", `/embed/${info.id}`)).status, 404);
    const root = await call(port, site, "GET", "/");
    assert.equal(root.status, 200);
    assert.match(root.body.toString(), /Documenting the renaissance/);
    assert.match(root.body.toString(), /href="\/make"/);
    assert.match(root.body.toString(), /id="public-apps"/);
    assert.match(String(root.headers["content-security-policy"]), /frame-ancestors 'self'/);
    assert.equal((await call(port, site, "GET", `/api/apps/${info.id}/state`)).status, 401);
    const empty = await call(port, site, "GET", `/api/apps/${info.id}/state`, undefined, { cookie });
    assert.equal(empty.status, 200);
    assert.deepEqual(JSON.parse(empty.body.toString()), { state: {} });
    const put = await call(port, site, "PUT", `/api/apps/${info.id}/state`, JSON.stringify({ state: { count: 2 } }), { cookie, "content-type": "application/json" });
    assert.equal(put.status, 200);
    const saved = await call(port, site, "GET", `/api/apps/${info.id}/state`, undefined, { cookie });
    assert.deepEqual(JSON.parse(saved.body.toString()), { state: { count: 2 } });
    const otherSignup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "bob", password: "password123" }), { "content-type": "application/json" });
    const otherCookie = String(otherSignup.headers["set-cookie"] ?? "").split(";")[0];
    const other = await call(port, site, "GET", `/api/apps/${info.id}/state`, undefined, { cookie: otherCookie });
    assert.deepEqual(JSON.parse(other.body.toString()), { state: {} });
    assert.equal((await call(port, site, "GET", "/api/apps/nope/state", undefined, { cookie })).status, 404);
    assert.equal((await call(port, site, "GET", "/api/apps")).status, 401);
    const list = await call(port, site, "GET", "/api/apps", undefined, { cookie });
    assert.equal(list.status, 200);
    const listed = JSON.parse(list.body.toString());
    assert.equal(listed.length, 1);
    assert.equal(listed[0].id, info.id);
    assert.match(listed[0].url, /\/alice\/demo$/);
    const otherList = await call(port, site, "GET", "/api/apps", undefined, { cookie: otherCookie });
    assert.deepEqual(JSON.parse(otherList.body.toString()), []);
    const moved = await call(port, site, "GET", "/homestead");
    assert.equal(moved.status, 302);
    assert.equal(moved.headers.location, "/make");
    const makePage = await call(port, site, "GET", "/make");
    assert.equal(makePage.status, 200);
    assert.match(makePage.body.toString(), /Make an app/);
    assert.match(makePage.body.toString(), /id="releases"/);
    assert.match(makePage.body.toString(), /href="\/signin\?next=\/make"/);
    assert.doesNotMatch(makePage.body.toString(), /id="publish-form"/);
    assert.doesNotMatch(makePage.body.toString(), /id="signup-form"/);
    assert.match(makePage.body.toString(), /src="\/site.js"/);
    const signedInMake = await call(port, site, "GET", "/make", undefined, { cookie });
    assert.match(signedInMake.body.toString(), /id="publish-form"/);
    assert.match(signedInMake.body.toString(), /id="apps"/);
    const signinPage = await call(port, site, "GET", "/signin");
    assert.match(signinPage.body.toString(), /id="signup-form"/);
    assert.equal((await call(port, site, "GET", "/site.js")).status, 200);
    assert.equal((await call(port, site, "GET", "/site.css")).status, 200);
    assert.match(home.body.toString(), /alice/);
    assert.match(home.body.toString(), /function askPermission/);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_publish_test)

// d~start(+server_signout_test, :server.accounts, :server.site_chrome)
test("signing out clears the session cookie and the header offers it", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookie = String(signup.headers["set-cookie"] ?? "").split(";")[0];
    const signedIn = await call(port, site, "GET", "/", undefined, { cookie });
    assert.equal(signedIn.status, 200);
    assert.match(signedIn.body.toString(), /action="\/signout"/);
    assert.match(signedIn.body.toString(), /Sign out/);
    assert.doesNotMatch((await call(port, site, "GET", "/")).body.toString(), /Sign out/);
    const signout = await call(port, site, "POST", "/signout", undefined, { cookie });
    assert.equal(signout.status, 303);
    assert.equal(signout.headers.location, "/");
    assert.match(String(signout.headers["set-cookie"]), /sid=;/);
    assert.match(String(signout.headers["set-cookie"]), /Max-Age=0/);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_signout_test)

// d~start(+server_site_test, :server.site_chrome, :server.signin, :server.homepage, :server.serving, :server.posts, :server.make, :server.makers)
test("home is an arcade first with a shared header, blog below, and friendly missing pages", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookie = String(signup.headers["set-cookie"] ?? "").split(";")[0];
    const makeEgg = (name: string, capabilities: string[] = []) => packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: name.toLowerCase(), name })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: name.toLowerCase(), name, capabilities })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>hi</h1>") },
    ]);
    const first = JSON.parse((await call(port, site, "POST", "/api/apps", makeEgg("First"), { cookie })).body.toString()) as { id: string };
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = JSON.parse((await call(port, site, "POST", "/api/apps", makeEgg("Second"), { cookie })).body.toString()) as { id: string };

    const root = await call(port, site, "GET", "/");
    const home = root.body.toString();
    assert.equal(root.status, 200);
    assert.match(home, /<meta name="viewport"/);
    assert.match(home, /Play something/);
    assert.match(home, /From the blog/);
    assert.doesNotMatch(home, /Available apps/);
    assert.doesNotMatch(home, /id="releases"/);
    assert.ok(home.indexOf("Play something") < home.indexOf("From the blog"));
    assert.ok(home.indexOf("Play something") < home.indexOf('id="public-apps"'));
    assert.match(home, /site-head/);
    assert.match(home, /href="\/signin"/);
    assert.match(home, /href="\/make"/);

    const explore = JSON.parse((await call(port, site, "GET", "/api/explore")).body.toString()) as Array<{ id: string }>;
    assert.deepEqual(explore.map((app) => app.id), [second.id, first.id]);

    for (const path of ["/nope", "/posts/nope", "/a/nope"]) {
      const missing = await call(port, site, "GET", path);
      assert.equal(missing.status, 404, path);
      assert.match(String(missing.headers["content-type"]), /text\/html/, path);
      assert.match(missing.body.toString(), /Back to the arcade/, path);
      assert.match(missing.body.toString(), /site-head/, path);
      assert.equal(JSON.parse(missing.body.toString().startsWith("{") ? missing.body.toString() : "null"), null, path);
    }
    assert.match(String((await call(port, site, "GET", "/api/nope")).headers["content-type"]), /json/);

    const signin = await call(port, site, "GET", "/signin");
    assert.equal(signin.status, 200);
    assert.match(signin.body.toString(), /<meta name="viewport"/);
    assert.match(signin.body.toString(), /id="signup-form"/);
    assert.match(signin.body.toString(), /id="login-form"/);
    assert.match(signin.body.toString(), /site-head/);
    assert.equal((await call(port, site, "GET", "/signin?next=/a/first")).status, 200);

    const signedIn = await call(port, site, "GET", "/signin?next=/a/first", undefined, { cookie });
    assert.equal(signedIn.status, 302);
    assert.equal(signedIn.headers.location, "/a/first");
    const unsafe = await call(port, site, "GET", "/signin?next=%2F%2Fevil.example", undefined, { cookie });
    assert.equal(unsafe.status, 302);
    assert.equal(unsafe.headers.location, "/");

    const appPage = await call(port, site, "GET", "/alice/first");
    assert.match(appPage.body.toString(), /<meta name="viewport"/);
    assert.match(appPage.body.toString(), />← Arcade</);
    assert.match(appPage.body.toString(), /href="\/"/);
    assert.doesNotMatch(appPage.body.toString(), /id="permissions"/);

    assert.equal((await call(port, site, "POST", "/api/apps", makeEgg("Mic", ["capture.mic"]), { cookie })).status, 201);
    const micPage = await call(port, site, "GET", "/alice/mic");
    assert.match(micPage.body.toString(), /use your microphone/);
    assert.doesNotMatch(micPage.body.toString(), /wants to microphone/);

    const maker = await call(port, site, "GET", "/by/alice");
    assert.equal(maker.status, 200);
    assert.match(maker.body.toString(), /Apps by alice/);
    assert.match(maker.body.toString(), /\/alice\/first/);
    assert.match(maker.body.toString(), /\/alice\/second/);
    assert.equal((await call(port, site, "GET", "/by/nobody")).status, 404);
    assert.match(appPage.body.toString(), /href="\/by\/alice"/);
    const exploreWithOwner = JSON.parse((await call(port, site, "GET", "/api/explore")).body.toString()) as Array<{ url: string; owner: string }>;
    assert.equal(exploreWithOwner.every((app) => app.owner === "alice" && app.url.includes("/alice/")), true);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_site_test)

// d~start(+server_app_egg_test, :server.app_egg, :manage-apps.edit_app)
test("an app egg downloads with its manifest and app files and visibility rules", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const alice = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const aliceCookie = String(alice.headers["set-cookie"] ?? "").split(";")[0];
    const bob = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "bob", password: "password123" }), { "content-type": "application/json" });
    const bobCookie = String(bob.headers["set-cookie"] ?? "").split(";")[0];
    const login = await call(port, site, "POST", "/api/login", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const token = JSON.parse(login.body.toString()).token as string;
    const makeEgg = (id: string, name: string, card?: Record<string, string>) => packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id, name, ...(card ? { card } : {}) })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id, name })) },
      { path: "app/index.html", type: "file", data: Buffer.from(`<h1>${name}</h1>`) },
      { path: "data/secret.json", type: "file", data: Buffer.from("{\"secret\":true}") },
    ]);
    const card = { title: "Garden Card", emoji: "🥬", textColor: "#e6edf3", bgColor: "#161b22", borderColor: "#30363d" };
    assert.equal((await call(port, site, "POST", "/api/apps", makeEgg("garden", "Garden", card), { cookie: aliceCookie })).status, 201);
    assert.equal((await call(port, site, "POST", "/api/apps", makeEgg("secret", "Secret"), { cookie: aliceCookie, "content-type": "application/octet-stream" })).status, 201);
    const secretPublished = await call(port, site, "POST", "/api/apps?visibility=private", makeEgg("hidden-gem", "Hidden Gem"), { cookie: aliceCookie });
    assert.equal(secretPublished.status, 201);

    const publicEgg = await call(port, site, "GET", "/alice/garden/egg");
    assert.equal(publicEgg.status, 200);
    assert.match(String(publicEgg.headers["content-type"]), /application\/octet-stream/);
    assert.equal(publicEgg.headers["content-disposition"], 'attachment; filename="garden.egg"');
    const entries = unpackArchive(publicEgg.body);
    const paths = entries.map((entry) => entry.path);
    assert.ok(paths.includes("manifest.json"));
    assert.ok(paths.includes("app/index.html"));
    assert.ok(paths.includes("app/homestead.json"));
    assert.equal(paths.some((path) => path.startsWith("data/")), false);
    const manifest = JSON.parse(entries.find((entry) => entry.path === "manifest.json")!.data.toString("utf-8"));
    assert.equal(manifest.id, "garden");
    assert.equal(manifest.name, "Garden");
    assert.deepEqual(manifest.card, card);

    const page = await call(port, site, "GET", "/alice/garden");
    const html = page.body.toString();
    const eggUrl = "http://geekandrobot.localhost/alice/garden/egg";
    assert.match(html, /<button id="edit-this-app"[^>]*>Remix this app<\/button>/);
    assert.match(html, new RegExp(`href="homestead://import\\?url=${encodeURIComponent(eggUrl)}"`));
    assert.match(html, new RegExp(`id="edit-app-url">${eggUrl.replace(/[/:.]/g, "\\$&")}<`));
    assert.match(html, new RegExp(`id="download-egg"[^>]*href="${eggUrl.replace(/[/:.]/g, "\\$&")}"`));
    assert.ok(html.includes(OPEN_IN_HOMESTEAD_ACTION));
    assert.ok(html.includes(DOWNLOAD_EGG_ACTION));
    assert.ok(html.includes(COPY_APP_LINK_ACTION));

    const panelOf = (body: string) => /<dialog id="edit-dialog"[\s\S]*?<\/dialog>/.exec(body)![0];
    const panel = panelOf(html);
    const hrefs = [...panel.matchAll(/href="([^"]*)"/g)].map((match) => match[1]);
    assert.deepEqual(hrefs, [
      `homestead://import?url=${encodeURIComponent(eggUrl)}`,
      "/api/download/windows",
      "/api/download/mac",
      "/api/download/linux",
      eggUrl,
    ]);
    for (const text of [...Object.values(DOWNLOAD_HOMESTEAD_ACTIONS), ...EDIT_APP_STEPS]) assert.ok(panel.includes(text), text);
    assert.ok(panel.includes(PUBLISH_UPDATES_APP) && panel.includes(PUBLISH_MAKES_COPY));
    const ownerPanel = panelOf((await call(port, site, "GET", "/alice/garden", undefined, { cookie: aliceCookie })).body.toString());
    assert.ok(ownerPanel.includes(EDIT_APP_ACTION) && ownerPanel.includes(PUBLISH_UPDATES_APP) && !ownerPanel.includes(PUBLISH_MAKES_COPY));
    const otherPanel = panelOf((await call(port, site, "GET", "/alice/garden", undefined, { cookie: bobCookie })).body.toString());
    assert.ok(otherPanel.includes(PUBLISH_MAKES_COPY) && !otherPanel.includes(PUBLISH_UPDATES_APP));

    assert.equal((await call(port, site, "GET", "/nobody/nope/egg")).status, 404);
    assert.equal((await call(port, site, "GET", "/alice/hidden-gem/egg")).status, 404);
    assert.equal((await call(port, site, "GET", "/alice/hidden-gem/egg", undefined, { cookie: bobCookie })).status, 404);
    assert.equal((await call(port, site, "GET", "/alice/hidden-gem/egg", undefined, { authorization: `Bearer ${token}` })).status, 200);
    const privatePage = await call(port, site, "GET", "/alice/hidden-gem", undefined, { cookie: aliceCookie });
    assert.equal(privatePage.status, 200);
    const accessMatch = /__access=([A-Za-z0-9_.-]+)/.exec(privatePage.body.toString());
    assert.ok(accessMatch);
    const access = decodeURIComponent(accessMatch[1]);
    const privateEgg = await call(port, site, "GET", `/alice/hidden-gem/egg?__access=${encodeURIComponent(access)}`);
    assert.equal(privateEgg.status, 200);
    assert.match(unpackArchive(privateEgg.body).find((entry) => entry.path === "app/index.html")!.data.toString(), /Hidden Gem/);
    const privateManifest = JSON.parse(unpackArchive(privateEgg.body).find((entry) => entry.path === "manifest.json")!.data.toString());
    assert.equal(privateManifest.id, "hidden-gem");
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_app_egg_test)
// d~start(+server_moderation_test, :server.moderation, :server.publish, :server.accounts)
test("the curator can hide an app without removing it for its owner", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signup = async (username: string) => {
      const response = await call(port, site, "POST", "/api/signup", JSON.stringify({ username, password: "password123" }), { "content-type": "application/json" });
      return String(response.headers["set-cookie"] ?? "").split(";")[0];
    };
    const alice = await signup("alice");
    const curator = await signup("monarchwadia");
    const published = await call(port, site, "POST", "/api/apps", egg(), { cookie: alice });
    const id = (JSON.parse(published.body.toString()) as { id: string }).id;
    const appHost = `${id}.uprising.localhost`;

    const signedOutPage = await call(port, site, "GET", "/alice/demo");
    assert.doesNotMatch(signedOutPage.body.toString(), /id="hide-app"/);
    assert.doesNotMatch(signedOutPage.body.toString(), /monarchwadia/);
    const curatorPage = await call(port, site, "GET", "/alice/demo", undefined, { cookie: curator });
    assert.match(curatorPage.body.toString(), /id="hide-app"/);
    const ownerPage = await call(port, site, "GET", "/alice/demo", undefined, { cookie: alice });
    assert.doesNotMatch(ownerPage.body.toString(), /id="hide-app"/);

    assert.equal((await call(port, site, "POST", `/api/apps/${id}/hide`)).status, 401);
    assert.equal((await call(port, site, "POST", `/api/apps/${id}/hide`, undefined, { cookie: alice })).status, 403);
    assert.equal((await call(port, site, "POST", `/api/apps/nope/hide`, undefined, { cookie: curator })).status, 404);
    const hidden = await call(port, site, "POST", `/api/apps/${id}/hide`, undefined, { cookie: curator });
    assert.equal(hidden.status, 200);
    assert.deepEqual(JSON.parse(hidden.body.toString()), { ok: true, hidden: true });
    assert.equal((await call(port, site, "POST", `/api/apps/${id}/hide`, undefined, { cookie: curator })).status, 200);

    const explore = JSON.parse((await call(port, site, "GET", "/api/explore")).body.toString()) as Array<{ id: string }>;
    assert.equal(explore.some((app) => app.id === id), false);
    const hiddenVisitor = await call(port, site, "GET", "/alice/demo");
    assert.equal(hiddenVisitor.status, 404);
    assert.match(hiddenVisitor.body.toString(), /Back to the arcade/);
    assert.equal((await call(port, appHost, "GET", "/index.html")).status, 404);
    assert.equal((await call(port, site, "GET", `/alice/demo`, undefined, { cookie: curator })).status, 404);

    const ownerHidden = await call(port, site, "GET", "/alice/demo", undefined, { cookie: alice });
    assert.equal(ownerHidden.status, 200);
    assert.match(ownerHidden.body.toString(), /hidden from the arcade/);
    const token = /__access=([A-Za-z0-9_.-]+)/.exec(ownerHidden.body.toString());
    assert.ok(token, "the owner's page should carry an access token");
    assert.equal((await call(port, appHost, "GET", `/index.html?__access=${token[1]}`)).status, 200);

    assert.equal((await call(port, site, "POST", "/api/apps", egg(), { cookie: alice })).status, 200);
    assert.equal((await call(port, site, "GET", "/alice/demo")).status, 404);
    assert.equal((await call(port, site, "GET", "/alice/demo", undefined, { cookie: alice })).status, 200);

    const signin = await call(port, site, "GET", "/signin");
    assert.match(signin.body.toString(), /Usernames are public/);
    assert.match(signin.body.toString(), /lost password cannot be reset/);
    assert.match(signin.body.toString(), /do not publish spam, malware, or apps that collect data about visitors/);
    const makePage = await call(port, site, "GET", "/make", undefined, { cookie: alice });
    assert.match(makePage.body.toString(), /Publish an egg/);
    assert.match(makePage.body.toString(), /An egg is your app's <code>\.egg<\/code> file/);
    assert.match(makePage.body.toString(), /Be kind\. Do not publish spam, malware, or apps that collect data about visitors\./);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_moderation_test)

// d~start(+server_claps_test, :server.claps, :server.delete, :server.database)
test("a signed-in viewer claps once, can take it back, and the owner sees the count", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signup = async (username: string) => {
      const response = await call(port, site, "POST", "/api/signup", JSON.stringify({ username, password: "password123" }), { "content-type": "application/json" });
      return String(response.headers["set-cookie"] ?? "").split(";")[0];
    };
    const alice = await signup("alice");
    const bob = await signup("bob");
    const published = await call(port, site, "POST", "/api/apps", egg(), { cookie: alice });
    const id = (JSON.parse(published.body.toString()) as { id: string }).id;

    assert.doesNotMatch((await call(port, site, "GET", "/alice/demo")).body.toString(), /id="clap"/);
    assert.equal((await call(port, site, "POST", `/api/apps/${id}/clap`)).status, 401);
    assert.equal((await call(port, site, "POST", "/api/apps/nope/clap", undefined, { cookie: bob })).status, 404);
    const one = await call(port, site, "POST", `/api/apps/${id}/clap`, undefined, { cookie: bob });
    assert.equal(one.status, 200);
    assert.deepEqual(JSON.parse(one.body.toString()), { count: 1, clapped: true });
    const bobPage = await call(port, site, "GET", "/alice/demo", undefined, { cookie: bob });
    assert.match(bobPage.body.toString(), /id="clap"/);
    assert.match(bobPage.body.toString(), /aria-pressed="true"/);
    assert.match(bobPage.body.toString(), /id="clap-count">1</);
    const off = await call(port, site, "POST", `/api/apps/${id}/clap`, undefined, { cookie: bob });
    assert.deepEqual(JSON.parse(off.body.toString()), { count: 0, clapped: false });
    assert.doesNotMatch((await call(port, site, "GET", "/alice/demo", undefined, { cookie: bob })).body.toString(), /id="clap-count"/);
    await call(port, site, "POST", `/api/apps/${id}/clap`, undefined, { cookie: bob });
    const two = await call(port, site, "POST", `/api/apps/${id}/clap`, undefined, { cookie: alice });
    assert.deepEqual(JSON.parse(two.body.toString()), { count: 2, clapped: true });
    assert.match((await call(port, site, "GET", "/alice/demo")).body.toString(), /id="clap-count">2</);
    const ownerList = JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie: alice })).body.toString()) as Array<{ claps: number }>;
    assert.equal(ownerList[0].claps, 2);
    assert.equal((await call(port, site, "DELETE", `/api/apps/${id}`, undefined, { cookie: alice })).status, 200);
    const db = new DatabaseSync(path.join(dir, "homestead.sqlite"));
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM claps").get() as { n: number }).n, 0);
    db.close();
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_claps_test)


// d~start(+server_capabilities_test, :server.homepage_capabilities)

test("web capabilities are per-user, grant connect, and add origins only with a signed token", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookie = String(signup.headers["set-cookie"] ?? "").split(";")[0];
    const connectEgg = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "cdn", name: "CDN" })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "cdn", name: "CDN", connect: ["https://fonts.googleapis.com"] })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>cdn</h1>") },
    ]);
    const published = await call(port, site, "POST", "/api/apps", connectEgg, { cookie });
    assert.equal(published.status, 201);
    const id = JSON.parse(published.body.toString()).id;
    const appHost = `${id}.uprising.localhost`;

    const unauth = await call(port, site, "GET", `/api/apps/${id}/capabilities`);
    assert.equal(unauth.status, 401);
    const before = await call(port, site, "GET", `/api/apps/${id}/capabilities`, undefined, { cookie });
    assert.equal(before.status, 200);
    const beforeBody = JSON.parse(before.body.toString());
    assert.equal(beforeBody.rows.length, 1);
    assert.equal(beforeBody.rows[0].name, "connect");
    assert.equal(beforeBody.rows[0].granted, false);
    assert.deepEqual(beforeBody.origins, ["https://fonts.googleapis.com"]);

    const bad = await call(port, site, "POST", `/api/apps/${id}/capabilities`, JSON.stringify({ capability: "nope", action: "grant" }), { cookie, "content-type": "application/json" });
    assert.equal(bad.status, 400);
    const grant = await call(port, site, "POST", `/api/apps/${id}/capabilities`, JSON.stringify({ capability: "connect", action: "grant" }), { cookie, "content-type": "application/json" });
    assert.equal(grant.status, 200);
    assert.equal(JSON.parse(grant.body.toString()).rows[0].granted, true);

    const home = await call(port, site, "GET", "/alice/cdn", undefined, { cookie });
    assert.equal(home.status, 200);
    const match = /__connect=([^"&]+)/.exec(home.body.toString());
    assert.ok(match, "the app page should carry a signed connect token");
    const token = decodeURIComponent(match[1]);
    const grantedApp = await call(port, appHost, "GET", `/index.html?__connect=${encodeURIComponent(token)}`);
    assert.match(String(grantedApp.headers["content-security-policy"]), /script-src 'self' https:\/\/fonts\.googleapis\.com/);
    const deniedApp = await call(port, appHost, "GET", "/index.html");
    assert.doesNotMatch(String(deniedApp.headers["content-security-policy"]), /fonts\.googleapis\.com/);
    assert.equal((await call(port, site, "GET", `/embed/${id}`)).status, 404);

    const otherSignup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "bob", password: "password123" }), { "content-type": "application/json" });
    const otherCookie = String(otherSignup.headers["set-cookie"] ?? "").split(";")[0];
    const otherGet = await call(port, site, "GET", `/api/apps/${id}/capabilities`, undefined, { cookie: otherCookie });
    assert.equal(JSON.parse(otherGet.body.toString()).rows[0].granted, false);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// d~end(+server_capabilities_test)

// d~start(+server_releases_test, :server.releases)

test("github releases map to version download links and drop metadata", () => {
  const mapped = mapReleases([
    {
      tag_name: "v1.2.3",
      published_at: "2026-01-01T00:00:00Z",
      assets: [
        { name: "Homestead-Setup.exe", browser_download_url: "https://example.test/win" },
        { name: "Homestead-arm64.dmg", browser_download_url: "https://example.test/mac" },
        { name: "Homestead.AppImage", browser_download_url: "https://example.test/linux" },
        { name: "latest.yml", browser_download_url: "https://example.test/meta" },
        { name: "Homestead-Setup.exe.blockmap", browser_download_url: "https://example.test/block" },
      ],
    },
    { tag_name: "v1.2.2", assets: [] },
    null,
  ]);
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].version, "1.2.3");
  assert.deepEqual(mapped[0].assets.map((asset) => asset.label), ["Windows installer", "macOS", "Linux AppImage"]);
  assert.deepEqual(mapReleases(null), []);
  assert.deepEqual(mapReleases({}), []);
});

test("each platform download redirects to its latest installer", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const files = { windows: "Homestead-Setup.exe", mac: "Homestead-arm64.dmg", linux: "Homestead.AppImage" };
    for (const [platform, file] of Object.entries(files)) {
      const response = await call(port, "geekandrobot.localhost", "GET", `/api/download/${platform}`);
      assert.equal(response.status, 302);
      assert.equal(response.headers.location, `https://github.com/monarchwadia/homestead/releases/latest/download/${file}`);
    }
    for (const platform of ["", "beos", "constructor", "windows/extra"]) {
      const response = await call(port, "geekandrobot.localhost", "GET", `/api/download/${platform}`);
      assert.equal(response.status, 404, platform);
      assert.match(String(response.headers["content-type"]), /application\/json/);
    }
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// d~end(+server_releases_test)

// d~start(+server_delete_test, :server.delete)
test("only the owner can delete an app, and its files, state, and grants go with it", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signUp = async (username: string) => {
      const response = await call(port, site, "POST", "/api/signup", JSON.stringify({ username, password: "password123" }), { "content-type": "application/json" });
      return String(response.headers["set-cookie"] ?? "").split(";")[0];
    };
    const alice = await signUp("alice");
    const bob = await signUp("bob");
    const mine = JSON.parse((await call(port, site, "POST", "/api/apps", egg(), { cookie: alice })).body.toString()) as { id: string };
    const other = JSON.parse((await call(port, site, "POST", "/api/apps", egg(), { cookie: bob })).body.toString()) as { id: string };
    const id = mine.id;
    assert.equal((await call(port, site, "DELETE", `/api/apps/${id}`)).status, 401);
    assert.equal((await call(port, site, "DELETE", `/api/apps/${id}`, undefined, { cookie: bob })).status, 404);
    assert.equal((await call(port, site, "DELETE", `/api/apps/nope`, undefined, { cookie: alice })).status, 404);
    assert.equal((await call(port, site, "GET", "/alice/demo")).status, 200);
    await call(port, site, "PUT", `/api/apps/${id}/state`, JSON.stringify({ state: { n: 1 } }), { cookie: alice, "content-type": "application/json" });
    await call(port, site, "PUT", `/api/apps/${id}/state`, JSON.stringify({ state: { n: 2 } }), { cookie: bob, "content-type": "application/json" });
    await call(port, site, "POST", `/api/apps/${id}/capabilities`, JSON.stringify({ capability: "storage.persist", action: "grant" }), { cookie: alice, "content-type": "application/json" });
    await call(port, site, "POST", `/api/apps/${id}/capabilities`, JSON.stringify({ capability: "storage.persist", action: "grant" }), { cookie: bob, "content-type": "application/json" });
    const deleted = await call(port, site, "DELETE", `/api/apps/${id}`, undefined, { cookie: alice });
    assert.equal(deleted.status, 200);
    assert.deepEqual(JSON.parse(deleted.body.toString()), { ok: true });
    assert.equal((await call(port, site, "DELETE", `/api/apps/${id}`, undefined, { cookie: alice })).status, 404);
    assert.equal((await call(port, site, "GET", "/alice/demo")).status, 404);
    assert.equal((await call(port, `${id}.uprising.localhost`, "GET", "/index.html")).status, 404);
    const explore = JSON.parse((await call(port, site, "GET", "/api/explore")).body.toString()) as Array<{ id: string }>;
    assert.equal(explore.some((app) => app.id === id), false);
    assert.equal(explore.some((app) => app.id === other.id), true);
    assert.equal(fs.existsSync(path.join(dir, "apps", id)), false);
    const db = new DatabaseSync(path.join(dir, "homestead.sqlite"));
    const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE app_id = ?`).get(id) as { n: number }).n;
    assert.equal(count("states"), 0);
    assert.equal(count("capabilities"), 0);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM apps WHERE id = ?").get(id) as { n: number }).n, 0);
    db.close();
    fs.mkdirSync(path.join(dir, "apps", "orphan", "app"), { recursive: true });
    fs.writeFileSync(path.join(dir, "apps", "orphan", "app", "index.html"), "<h1>orphan</h1>");
    assert.equal((await call(port, `orphan.uprising.localhost`, "GET", "/index.html")).status, 404);
    assert.equal((await call(port, site, "GET", "/api/apps", undefined, { cookie: alice })).body.toString(), "[]");
    assert.equal((await call(port, site, "GET", "/bob/demo")).status, 200);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_delete_test)

// d~start(+server_visibility_test, :server.visibility)
test("publish takes public, link, or private visibility and gates private apps", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signUp = async (username: string) => {
      const response = await call(port, site, "POST", "/api/signup", JSON.stringify({ username, password: "password123" }), { "content-type": "application/json" });
      return String(response.headers["set-cookie"] ?? "").split(";")[0];
    };
    const alice = await signUp("alice");
    const bob = await signUp("bob");
    const publish = async (manifestId: string, visibility?: string) => {
      const query = visibility === undefined ? "" : `?visibility=${visibility}`;
      const response = await call(port, site, "POST", `/api/apps${query}`, egg(manifestId), { cookie: alice });
      return { status: response.status, body: JSON.parse(response.body.toString()) as { id?: string } };
    };
    assert.equal((await publish("secret-app", "secret")).status, 400);
    const pub = await publish("demo-public", "public");
    const link = await publish("demo-link", "link");
    const priv = await publish("demo-private", "private");
    assert.equal(pub.status, 201);
    assert.equal(link.status, 201);
    assert.equal(priv.status, 201);
    const ids = [pub.body.id!, link.body.id!, priv.body.id!];
    assert.equal(new Set(ids).size, 3);
    const explore = JSON.parse((await call(port, site, "GET", "/api/explore")).body.toString()) as Array<{ id: string }>;
    assert.deepEqual(explore.map((app) => app.id), [pub.body.id]);
    const listed = JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie: alice })).body.toString()) as Array<{ id: string; visibility: string }>;
    assert.deepEqual(Object.fromEntries(listed.map((app) => [app.id, app.visibility])), {
      [pub.body.id!]: "public",
      [link.body.id!]: "link",
      [priv.body.id!]: "private",
    });
    assert.equal((await call(port, site, "GET", "/alice/demo-link")).status, 200);
    assert.equal((await call(port, `${link.body.id}.uprising.localhost`, "GET", "/index.html")).status, 200);
    assert.equal((await call(port, site, "GET", "/alice/demo-private")).status, 404);
    assert.equal((await call(port, site, "GET", "/alice/demo-private", undefined, { cookie: bob })).status, 404);
    assert.equal((await call(port, `${priv.body.id}.uprising.localhost`, "GET", "/index.html")).status, 404);
    const ownerPage = await call(port, site, "GET", "/alice/demo-private", undefined, { cookie: alice });
    assert.equal(ownerPage.status, 200);
    const access = /__access=([A-Za-z0-9_.-]+)/.exec(ownerPage.body.toString())?.[1];
    assert.ok(access, "owner page should give the frame an access token");
    assert.equal((await call(port, `${priv.body.id}.uprising.localhost`, "GET", "/index.html")).status, 404);
    assert.equal((await call(port, `${priv.body.id}.uprising.localhost`, "GET", `/index.html?__access=${access}`)).status, 200);
    assert.equal((await call(port, `${priv.body.id}.uprising.localhost`, "GET", "/index.html?__access=bad")).status, 404);
    assert.equal((await call(port, site, "POST", "/api/apps", egg("demo-private"), { cookie: alice })).status, 200);
    assert.equal((await call(port, site, "GET", "/alice/demo-private")).status, 404);
    assert.equal((await call(port, site, "GET", "/alice/demo-private", undefined, { cookie: alice })).status, 200);

  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_visibility_test)

// d~start(+server_database_test, :server.database)
test("the first start imports legacy JSON and data survives a restart", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-server-"));
  try {
    const site = "geekandrobot.localhost";
    const id = "legacy-app";
    fs.mkdirSync(path.join(dir, "apps", id, "app"), { recursive: true });
    fs.writeFileSync(path.join(dir, "apps", id, "app", "index.html"), "<h1>legacy</h1>");
    fs.writeFileSync(path.join(dir, "apps", id, "app", "homestead.json"), JSON.stringify({ id, name: "Legacy" }));
    fs.writeFileSync(path.join(dir, "users.json"), JSON.stringify({ alice: hashPassword("password123") }));
    fs.writeFileSync(path.join(dir, "apps.json"), JSON.stringify({
      [id]: { id, name: "Legacy", owner: "alice", createdAt: "2026-01-01T00:00:00.000Z" },
    }));
    fs.mkdirSync(path.join(dir, "states", "alice"), { recursive: true });
    fs.writeFileSync(path.join(dir, "states", "alice", `${id}.json`), JSON.stringify({ count: 4 }));
    fs.mkdirSync(path.join(dir, "capabilities", "alice"), { recursive: true });
    fs.writeFileSync(path.join(dir, "capabilities", "alice", `${id}.json`), JSON.stringify({ granted: ["connect"], denied: ["capture.mic"] }));

    const first = await start(dir);
    const login = await call(first.port, site, "POST", "/api/login", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    assert.equal(login.status, 200);
    const cookie = String(login.headers["set-cookie"] ?? "").split(";")[0];
    const explore = JSON.parse((await call(first.port, site, "GET", "/api/explore")).body.toString()) as Array<{ id: string }>;
    assert.deepEqual(explore.map((app) => app.id), [id]);
    assert.match((await call(first.port, `${id}.uprising.localhost`, "GET", "/index.html")).body.toString(), /<h1>legacy<\/h1>/);
    assert.deepEqual(JSON.parse((await call(first.port, site, "GET", `/api/apps/${id}/state`, undefined, { cookie })).body.toString()), { state: { count: 4 } });
    const caps = JSON.parse((await call(first.port, site, "GET", `/api/apps/${id}/capabilities`, undefined, { cookie })).body.toString()) as { rows: Array<{ name: string; granted: boolean; denied: boolean }> };
    assert.ok(caps.rows.some((row) => row.name === "connect" && row.granted));
    assert.ok(caps.rows.some((row) => row.name === "capture.mic" && row.denied));
    const published = JSON.parse((await call(first.port, site, "POST", "/api/apps", egg(), { cookie })).body.toString()) as { id: string };
    await closeServer(first.server);

    const dbFile = path.join(dir, "homestead.sqlite");
    assert.equal(fs.existsSync(dbFile), true);
    const db = new DatabaseSync(dbFile);
    assert.ok((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version >= 1);
    db.close();
    fs.writeFileSync(path.join(dir, "apps.json"), JSON.stringify({
      "late-app": { id: "late-app", name: "Late", owner: "mallory", createdAt: "2026-01-01T00:00:00.000Z" },
    }));
    fs.writeFileSync(path.join(dir, "users.json"), JSON.stringify({ mallory: hashPassword("password123") }));

    const second = await start(dir);
    try {
      const again = await call(second.port, site, "POST", "/api/login", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
      assert.equal(again.status, 200);
      const cookie2 = String(again.headers["set-cookie"] ?? "").split(";")[0];
      const list = JSON.parse((await call(second.port, site, "GET", "/api/apps", undefined, { cookie: cookie2 })).body.toString()) as Array<{ id: string }>;
      assert.ok(list.some((app) => app.id === published.id));
      assert.equal((await call(second.port, site, "GET", "/alice/demo")).status, 200);
      const moved = await call(second.port, site, "GET", `/a/${published.id}`);
      assert.equal(moved.status, 302);
      assert.equal(moved.headers.location, "/alice/demo");
      assert.equal((await call(second.port, site, "POST", "/api/login", JSON.stringify({ username: "mallory", password: "password123" }), { "content-type": "application/json" })).status, 401);
      const explore2 = JSON.parse((await call(second.port, site, "GET", "/api/explore")).body.toString()) as Array<{ id: string }>;
      assert.equal(explore2.some((app) => app.id === "late-app"), false);
    } finally {
      await closeServer(second.server);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+server_database_test)
