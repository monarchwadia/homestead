import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { createServer } from "../server/server.ts";
import { tempDir } from "../testing/temp.ts";
import { readAccount, saveAccount, clearAccount, signInToSite, createAccountOnSite } from "./account.ts";

// d~start(+account_session_store_test, :main.account_session)
test("account: saves and reloads the signed-in account", () => {
  const file = path.join(tempDir("homestead-account-"), "account.json");
  assert.equal(readAccount(file), null);
  saveAccount(file, { username: "alice", token: "token-1" });
  assert.deepEqual(readAccount(file), { username: "alice", token: "token-1" });
});

test("account: clears the saved account", () => {
  const file = path.join(tempDir("homestead-account-"), "account.json");
  saveAccount(file, { username: "alice", token: "token-1" });
  clearAccount(file);
  assert.equal(readAccount(file), null);
});

test("account: rejects a malformed saved file", () => {
  const file = path.join(tempDir("homestead-account-"), "account.json");
  fs.writeFileSync(file, JSON.stringify({ username: "alice" }));
  assert.equal(readAccount(file), null);
  fs.writeFileSync(file, "{not json");
  assert.equal(readAccount(file), null);
});
// d~end(+account_session_store_test)

// d~start(+account_session_signin_test, :main.account_session)
async function withLoginServer(run: (site: string) => Promise<void>): Promise<void> {
  const dir = tempDir("homestead-account-server-");
  const server = createServer({
    dataDir: dir,
    siteHost: "127.0.0.1",
    appDomain: "uprising.localhost",
    secret: "account-test-secret",
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const port = (server.address() as AddressInfo).port;
    const site = `http://127.0.0.1:${port}`;
    await fetch(`${site}/api/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "password123" }),
    });
    await run(site);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test("account: signs in with the right password and rejects the wrong one", async () => {
  await withLoginServer(async (site) => {
    const account = await signInToSite(site, "alice", "password123");
    assert.equal(account.username, "alice");
    assert.ok(account.token.length > 0);
    await assert.rejects(() => signInToSite(site, "alice", "wrong"), /Could not sign in/);
    await assert.rejects(() => signInToSite(site, "nobody", "password123"), /Could not sign in/);
    await assert.rejects(() => signInToSite(site, "", ""), /username and password/);
  });
});

test("account: refuses a site that is not HTTPS or local, or cannot be reached", async () => {
  await assert.rejects(() => signInToSite("http://example.com", "alice", "password123"), /HTTPS/);
  await assert.rejects(() => signInToSite("http://127.0.0.1:1", "alice", "password123"), /reach/);
});
// d~end(+account_session_signin_test)

// d~start(+account_creation_test, :main.account_session, :manage-account.account_access)
test("account: creates an account and reports site rejections", async () => {
  await withLoginServer(async (site) => {
    const account = await createAccountOnSite(site, "carol", "password123");
    assert.equal(account.username, "carol");
    assert.ok(account.token.length > 0);
    await assert.rejects(() => createAccountOnSite(site, "carol", "password123"), /That username is taken\./);
    await assert.rejects(() => createAccountOnSite(site, "Bad!", "password123"), /Username must be/);
    await assert.rejects(() => createAccountOnSite(site, "dave", "short"), /at least 8 characters/);
  });
  await assert.rejects(() => createAccountOnSite("http://example.com", "alice", "password123"), /HTTPS/);
  await assert.rejects(() => createAccountOnSite("http://127.0.0.1:1", "alice", "password123"), /reach/);
});
// d~end(+account_creation_test)
