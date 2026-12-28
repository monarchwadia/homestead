import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { packArchive } from "../../src/store/archive.ts";
import { createServer } from "../../src/server/server.ts";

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

function egg(version: string, connect = false): Buffer {
  return packArchive([
    { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ name: "Journey App", card: { emoji: "🧪", bgColor: "#112233" } })) },
    {
      path: "app/homestead.json",
      type: "file",
      data: Buffer.from(JSON.stringify({
        id: "journey",
        name: "Journey App",
        description: `Version ${version} description`,
        ...(connect ? { connect: ["https://fonts.googleapis.com"] } : {}),
      })),
    },
    { path: "app/index.html", type: "file", data: Buffer.from(`<h1>Version ${version}</h1>`) },
  ]);
}

// d~start(+publish_journey_test, :server.publish, :server.serving, :server.homepage)
test("journey: publish, play, embed, and update keep one app and URL", async () => {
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
    assert.match(info.id, /^journey-app/);
    const appHost = `${info.id}.uprising.localhost`;

    const listed = await call(port, site, "GET", "/api/apps", undefined, { cookie: ownerCookie });
    const list = JSON.parse(listed.body.toString());
    assert.equal(list.length, 1);
    assert.equal(list[0].id, info.id);
    assert.equal(list[0].card.emoji, "🧪");
    assert.equal(list[0].description, "Version one description");

    const played = await call(port, site, "GET", `/a/${info.id}`, undefined, { cookie: ownerCookie });
    assert.equal(played.status, 200);
    assert.match(played.body.toString(), /createPlayer/);
    assert.match(String(played.headers["content-security-policy"]), /frame-src http:\/\/[^;]+uprising\.localhost/);
    assert.equal((await call(port, appHost, "GET", "/index.html")).body.toString().includes("Version one"), true);

    const embedded = await call(port, site, "GET", `/embed/${info.id}`);
    assert.equal(embedded.status, 200);
    assert.doesNotMatch(String(embedded.headers["content-security-policy"] ?? ""), /frame-ancestors/);
    assert.match(embedded.body.toString(), /Saving is not available in embeds/);

    const updated = await call(port, site, "PUT", `/api/apps/${info.id}`, egg("two"), { cookie: ownerCookie });
    assert.equal(updated.status, 200);
    const updatedInfo = JSON.parse(updated.body.toString());
    assert.equal(updatedInfo.id, info.id);
    assert.equal(updatedInfo.url, info.url);
    assert.equal((await call(port, appHost, "GET", "/index.html")).body.toString().includes("Version two"), true);
    const after = await call(port, site, "GET", "/api/apps", undefined, { cookie: ownerCookie });
    assert.equal(JSON.parse(after.body.toString()).length, 1);

    assert.equal((await call(port, site, "PUT", `/api/apps/${info.id}`, egg("three"))).status, 401);
    assert.equal((await call(port, site, "PUT", `/api/apps/${info.id}`, egg("three"), { cookie: guestCookie })).status, 404);
    assert.equal((await call(port, site, "PUT", "/api/apps/nope", egg("three"), { cookie: ownerCookie })).status, 404);
    const bad = await call(port, site, "PUT", `/api/apps/${info.id}`, Buffer.from("not an egg"), { cookie: ownerCookie });
    assert.equal(bad.status, 400);
    assert.equal((await call(port, appHost, "GET", "/index.html")).body.toString().includes("Version two"), true);

    const connect = await call(port, site, "POST", "/api/apps", egg("connect", true), { cookie: ownerCookie });
    assert.equal(connect.status, 201);
    const connectId = JSON.parse(connect.body.toString()).id;
    const connectEmbed = await call(port, site, "GET", `/embed/${connectId}`);
    assert.equal(connectEmbed.status, 200);
    assert.match(connectEmbed.body.toString(), /Open on the full page/);
    assert.match(connectEmbed.body.toString(), new RegExp(`/a/${connectId}`));
  } finally {
    server.close();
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
        { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ name: "No Contract" })) },
      ]),
      packArchive([
        { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ name: "Bad Card", card: { emoji: "xx" } })) },
        { path: "app/homestead.json", type: "file", data: Buffer.from("{}") },
      ]),
    ];
    for (const bad of badEggs) {
      const response = await call(port, site, "POST", "/api/apps", bad, { cookie });
      assert.equal(response.status, 400);
    }
    assert.deepEqual(JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie })).body.toString()), []);

    const first = await call(port, site, "POST", "/api/apps", egg("first"), { cookie });
    assert.equal(first.status, 201);
    const firstInfo = JSON.parse(first.body.toString());
    const second = await call(port, site, "POST", "/api/apps", egg("second"), { cookie });
    assert.equal(second.status, 201);
    const secondInfo = JSON.parse(second.body.toString());
    assert.notEqual(firstInfo.id, secondInfo.id);
    assert.equal(JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie })).body.toString()).length, 2);

    // A bad update leaves the prior content and card untouched.
    const badUpdate = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ name: "Broken", card: { emoji: "ab" } })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from("{}") },
      { path: "app/index.html", type: "file", data: Buffer.from("corrupt") },
    ]);
    assert.equal((await call(port, site, "PUT", `/api/apps/${firstInfo.id}`, badUpdate, { cookie })).status, 400);
    const appHost = `${firstInfo.id}.uprising.localhost`;
    assert.match((await call(port, appHost, "GET", "/index.html")).body.toString(), /Version first/);
    const listAfterBad = JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie })).body.toString());
    assert.equal(listAfterBad.find((app: { id: string }) => app.id === firstInfo.id).card.emoji, "🧪");

    // A valid update changes the card and description in the listing.
    const changed = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ name: "Journey App", card: { emoji: "🚀", bgColor: "#445566" } })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "journey", name: "Journey App", description: "Updated description" })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>Version changed</h1>") },
    ]);
    assert.equal((await call(port, site, "PUT", `/api/apps/${firstInfo.id}`, changed, { cookie })).status, 200);
    const refreshed = JSON.parse((await call(port, site, "GET", "/api/apps", undefined, { cookie })).body.toString());
    const row = refreshed.find((app: { id: string }) => app.id === firstInfo.id);
    assert.equal(row.card.emoji, "🚀");
    assert.equal(row.card.bgColor, "#445566");
    assert.equal(row.description, "Updated description");
    assert.match((await call(port, appHost, "GET", "/index.html")).body.toString(), /Version changed/);
    assert.match((await call(port, `${secondInfo.id}.uprising.localhost`, "GET", "/index.html")).body.toString(), /Version second/);

    const connect = await call(port, site, "POST", "/api/apps", packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ name: "Connect App" })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ description: "Needs external fonts", connect: ["https://fonts.googleapis.com"] })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>connect</h1>") },
    ]), { cookie });
    assert.equal(connect.status, 201);
    const connectEmbed = await call(port, site, "GET", `/embed/${JSON.parse(connect.body.toString()).id}`);
    assert.match(connectEmbed.body.toString(), /Needs external fonts/);
    assert.doesNotMatch(connectEmbed.body.toString(), /createPlayer/);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
// d~end(+publish_journey_edge_test)
