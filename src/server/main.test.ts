import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readConfig } from "./main.ts";
// d~start(+server_entrypoint_test, :server.entrypoint)

const good = {
  PORT: "8080",
  HOMESTEAD_DATA_DIR: "/var/lib/homestead",
  HOMESTEAD_JWT_SECRET: "x".repeat(32),
  HOMESTEAD_SITE_HOST: "geekandrobot.com",
  HOMESTEAD_APP_DOMAIN: "uprising.lol",
  HOMESTEAD_SCHEME: "https",
  HOMESTEAD_SECURE_COOKIES: "true",
};

test("accepts a complete production environment", () => {
  const config = readConfig(good);
  assert.equal(config.port, 8080);
  assert.equal(config.siteHost, "geekandrobot.com");
  assert.equal(config.appDomain, "uprising.lol");
  assert.equal(config.secureCookies, true);
});

test("rejects every malformed environment value", () => {
  const cases: Array<[string, Record<string, string>]> = [
    ["PORT", { PORT: "0" }],
    ["PORT", { PORT: "65536" }],
    ["PORT", { PORT: "80.5" }],
    ["PORT", { PORT: "abc" }],
    ["PORT", { PORT: "" }],
    ["HOMESTEAD_DATA_DIR", { HOMESTEAD_DATA_DIR: "relative/data" }],
    ["HOMESTEAD_JWT_SECRET", { HOMESTEAD_JWT_SECRET: "short" }],
    ["HOMESTEAD_SITE_HOST", { HOMESTEAD_SITE_HOST: "https://geekandrobot.com" }],
    ["HOMESTEAD_SITE_HOST", { HOMESTEAD_SITE_HOST: "geekandrobot.com/path" }],
    ["HOMESTEAD_SITE_HOST", { HOMESTEAD_SITE_HOST: "geekandrobot.com:8080" }],
    ["HOMESTEAD_APP_DOMAIN", { HOMESTEAD_APP_DOMAIN: "*.uprising.lol" }],
    ["HOMESTEAD_APP_DOMAIN", { HOMESTEAD_APP_DOMAIN: "geekandrobot.com" }],
    ["HOMESTEAD_SCHEME", { HOMESTEAD_SCHEME: "ftp" }],
    ["HOMESTEAD_SECURE_COOKIES", { HOMESTEAD_SECURE_COOKIES: "1" }],
    ["HOMESTEAD_SECURE_COOKIES", { HOMESTEAD_SCHEME: "https", HOMESTEAD_SECURE_COOKIES: "false" }],
  ];
  for (const [name, patch] of cases) {
    assert.throws(() => readConfig({ ...good, ...patch }), new RegExp(name));
  }
});

test("a mangled environment makes the entrypoint exit non-zero", async () => {
  const child = spawn(process.execPath, ["src/server/main.ts"], {
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stderr.on("data", (chunk: Buffer) => { out += String(chunk); });
  const code = await new Promise<number | null>((resolve) => child.on("exit", resolve));
  assert.notEqual(code, 0);
  assert.match(out, /Invalid environment: PORT/);
});
// d~end(+server_entrypoint_test)
