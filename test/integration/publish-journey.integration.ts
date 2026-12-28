import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { packArchive } from "../../src/store/archive.ts";
import { createServer } from "../../src/server/server.ts";

function closeServer(server: import("node:http").Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

function start(dataDir: string): Promise<{ server: http.Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer({
      dataDir,
      siteHost: "geekandrobot.localhost",
      appDomain: "uprising.localhost",
      secret: "test-secret-for-journey",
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
    const req = http.request({ host: "127.0.0.1", port, method, path: route, headers: { host, ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function egg(version: string, connect = false, manifestId = "journey"): Buffer {
  return packArchive([
    { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: manifestId, name: "Journey App", card: { emoji: "🧪", bgColor: "#112233" } })) },
    {
      path: "app/homestead.json",
      type: "file",
      data: Buffer.from(JSON.stringify({
        id: manifestId,
        name: "Journey App",
        description: `Version ${version} description`,
        ...(connect ? { connect: ["https://fonts.googleapis.com"] } : {}),
      })),
    },
    { path: "app/index.html", type: "file", data: Buffer.from(`<h1>Version ${version}</h1>`) },
  ]);
}

// d~start(+publish_journey_test, :server.publish, :server.serving, :server.homepage)
test("journey: publish, play, and update keep one app and URL", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-journey-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const ownerSignup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const ownerCookie = String(ownerSignup.headers["set-cookie"] ?? "").split(";")[0];
    const guestSignup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "bob", password: "password123" }), { "content-type": "application/json" });
    const guestCookie = String(guestSignup.headers["set-cookie"] ?? "").split(";")[0];

    const published = await call(port, site, "POST", "/api/apps", egg("one"), { cookie: ownerCookie });
    assert.equal(published.status, 201);
    const info = JSON.parse(published.body.toString());
    assert.match(info.id, /^journey/);
    assert.match(info.url, /\/alice\/journey$/);
    assert.equal(info.visibility, "public");
    const appHost = `${info.id}.uprising.localhost`;

    const listed = await call(port, site, "GET", "/api/apps", undefined, { cookie: ownerCookie });
    const list = JSON.parse(listed.body.toString());
    assert.equal(list.length, 1);
    assert.equal(list[0].id, info.id);
    assert.equal(list[0].url, info.url);
    assert.equal(list[0].card.emoji, "🧪");
    assert.equal(list[0].description, "Version one description");

    const played = await call(port, site, "GET", "/alice/journey", undefined, { cookie: ownerCookie });
    assert.equal(played.status, 200);
    assert.match(played.body.toString(), /createPlayer/);
    assert.match(String(played.headers["content-security-policy"]), /frame-src http:\/\/[^;]+uprising\.localhost/);
    assert.equal((await call(port, appHost, "GET", "/index.html")).body.toString().includes("Version one"), true);
    const legacy = await call(port, site, "GET", `/a/${info.id}`);
    assert.equal(legacy.status, 302);
    assert.equal(legacy.headers.location, "/alice/journey");

    assert.equal((await call(port, site, "GET", `/embed/${info.id}`)).status, 404);

    const updated = await call(port, site, "POST", "/api/apps", egg("two"), { cookie: ownerCookie });
    assert.equal(updated.status, 200);
    const updatedInfo = JSON.parse(updated.body.toString());
    assert.equal(updatedInfo.id, info.id);
    assert.equal(updatedInfo.url, info.url);
    assert.equal(updatedInfo.updated, true);
    assert.equal((await call(port, appHost, "GET", "/index.html")).body.toString().includes("Version two"), true);
    const after = await call(port, site, "GET", "/api/apps", undefined, { cookie: ownerCookie });
    assert.equal(JSON.parse(after.body.toString()).length, 1);

    const bob = await call(port, site, "POST", "/api/apps", egg("bob", false, "journey"), { cookie: guestCookie });
    assert.equal(bob.status, 201);
    const bobInfo = JSON.parse(bob.body.toString());
    assert.notEqual(bobInfo.id, info.id);
    assert.match(bobInfo.url, /\/bob\/journey$/);
    assert.equal((await call(port, appHost, "GET", "/index.html")).body.toString().includes("Version two"), true);
    assert.equal((await call(port, site, "GET", "/alice/journey")).status, 200);

    const noId = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ name: "No Id" })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from("{}") },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>no id</h1>") },
    ]);
    assert.equal((await call(port, site, "POST", "/api/apps", noId, { cookie: ownerCookie })).status, 400);
    assert.equal((await call(port, appHost, "GET", "/index.html")).body.toString().includes("Version two"), true);

    const connect = await call(port, site, "POST", "/api/apps", egg("connect", true, "journey-connect"), { cookie: ownerCookie });
    assert.equal(connect.status, 201);
    const connectInfo = JSON.parse(connect.body.toString());
    assert.equal(connectInfo.url.endsWith("/alice/journey-connect"), true);
    assert.equal((await call(port, site, "GET", `/embed/${connectInfo.id}`)).status, 404);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+publish_journey_test)

// d~start(+publish_journey_edge_test, :server.publish, :server.serving)
test("journey edges: bad eggs, bad cards, collisions, and ownership stay safe", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-journey-edge-"));
  const { server, port } = await start(dir);
  try {
    const site = "geekandrobot.localhost";
    const signup = await call(port, site, "POST", "/api/signup", JSON.stringify({ username: "alice", password: "password123" }), { "content-type": "application/json" });
    const cookie = String(signup.headers["set-cookie"] ?? "").split(";")[0];

    const unauth = await call(port, site, "POST", "/api/apps", egg("nope"));
    assert.equal(unauth.status, 401);

    let seed = 42;
    const nextByte = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % 256;
    };
    for (let i = 0; i < 20; i += 1) {
      const bytes = Buffer.alloc(1 + (nextByte() % 64));
      for (let j = 0; j < bytes.length; j += 1) bytes[j] = nextByte();
      assert.equal((await call(port, site, "POST", "/api/apps", bytes, { cookie })).status, 400);
    }
    const badEggs = [
      Buffer.from("not gzip"),
      packArchive([{ path: "manifest.json", type: "file", data: Buffer.from("{}") }]),
      packArchive([
        { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ name: "No Id" })) },
        { path: "app/homestead.json", type: "file", data: Buffer.from("{}") },
      ]),
      packArchive([
        { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "no-contract", name: "No Contract" })) },
      ]),
      packArchive([
        { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "bad-card", name: "Bad Card", card: { emoji: "xx" } })) },
        { path: "app/homestead.json", type: "file", data: Buffer.from("{}") },
      ]),
    ];
    for (const bad of badEggs) {
      const response = await call(port, site, "POST", "/api/apps", bad, { cookie });
      assert.equal(response.status, 400);
    }
    assert.deepEqual(JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie })).body.toString()), []);

    const first = await call(port, site, "POST", "/api/apps", egg("first", false, "journey-first"), { cookie });
    assert.equal(first.status, 201);
    const firstInfo = JSON.parse(first.body.toString());
    const second = await call(port, site, "POST", "/api/apps", egg("second", false, "journey-second"), { cookie });
    assert.equal(second.status, 201);
    const secondInfo = JSON.parse(second.body.toString());
    assert.notEqual(firstInfo.id, secondInfo.id);
    assert.equal(JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie })).body.toString()).length, 2);

    const badUpdate = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "journey-first", name: "Broken", card: { emoji: "ab" } })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from("{}") },
      { path: "app/index.html", type: "file", data: Buffer.from("corrupt") },
    ]);
    assert.equal((await call(port, site, "POST", "/api/apps", badUpdate, { cookie })).status, 400);
    const appHost = `${firstInfo.id}.uprising.localhost`;
    assert.match((await call(port, appHost, "GET", "/index.html")).body.toString(), /Version first/);
    const listAfterBad = JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie })).body.toString());
    assert.equal(listAfterBad.find((app: { id: string }) => app.id === firstInfo.id).card.emoji, "🧪");

    const changed = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "journey-first", name: "Journey App", card: { emoji: "🚀", bgColor: "#445566" } })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "journey-first", name: "Journey App", description: "Updated description" })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>Version changed</h1>") },
    ]);
    assert.equal((await call(port, site, "POST", "/api/apps", changed, { cookie })).status, 200);
    const refreshed = JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie })).body.toString());
    const row = refreshed.find((app: { id: string }) => app.id === firstInfo.id);
    assert.equal(row.card.emoji, "🚀");
    assert.equal(row.card.bgColor, "#445566");
    assert.equal(row.description, "Updated description");
    assert.match((await call(port, appHost, "GET", "/index.html")).body.toString(), /Version changed/);
    assert.match((await call(port, `${secondInfo.id}.uprising.localhost`, "GET", "/index.html")).body.toString(), /Version second/);

    const connect = await call(port, site, "POST", "/api/apps", packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "connect-app", name: "Connect App" })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "connect-app", name: "Connect App", description: "Needs external fonts", connect: ["https://fonts.googleapis.com"] })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>connect</h1>") },
    ]), { cookie });
    assert.equal(connect.status, 201);
    assert.equal((await call(port, site, "GET", `/embed/${JSON.parse(connect.body.toString()).id}`)).status, 404);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+publish_journey_edge_test)
