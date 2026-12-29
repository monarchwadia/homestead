import fs from "node:fs";
import path from "node:path";

export type Account = { username: string; token: string };

// d~start(+account_session_store, :main.account_session)
export function readAccount(file: string): Account | null {
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf-8"));
    if (
      saved &&
      typeof saved.username === "string" &&
      saved.username &&
      typeof saved.token === "string" &&
      saved.token
    ) {
      return { username: saved.username, token: saved.token };
    }
  } catch {
    // No saved account, or the file is unreadable.
  }
  return null;
}

export function saveAccount(file: string, account: Account): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    `${JSON.stringify({ username: account.username, token: account.token }, null, 2)}\n`,
  );
}

export function clearAccount(file: string): void {
  fs.rmSync(file, { force: true });
}

export function siteBaseUrl(): string {
  return String(process.env.HOMESTEAD_SITE_URL || "https://geekandrobot.com").replace(/\/+$/, "");
}
// d~end(+account_session_store)

// d~start(+account_session_signin, :main.account_session)
export async function signInToSite(site: string, username: unknown, password: unknown): Promise<Account> {
  if (typeof username !== "string" || typeof password !== "string" || !username || !password) {
    throw new Error("Enter your site username and password.");
  }
  let parsed: URL;
  try {
    parsed = new URL(site);
  } catch {
    throw new Error("The site address is invalid.");
  }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Signing in requires an HTTPS site address.");
  }
  let response: Response;
  try {
    response = await fetch(`${site}/api/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    throw new Error("Could not reach the site.");
  }
  if (!response.ok) throw new Error("Could not sign in. Check your username and password.");
  const data = (await response.json()) as { token?: unknown };
  if (typeof data.token !== "string" || !data.token) throw new Error("The site did not return a session.");
  return { username, token: data.token };
}
// d~end(+account_session_signin)

// d~start(+account_session_signup, :main.account_session, :manage-account.account_access)
export async function createAccountOnSite(site: string, username: unknown, password: unknown): Promise<Account> {
  if (typeof username !== "string" || typeof password !== "string") {
    throw new Error("Enter a username and password.");
  }
  let parsed: URL;
  try {
    parsed = new URL(site);
  } catch {
    throw new Error("The site address is invalid.");
  }
  if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new Error("Creating an account requires an HTTPS site address.");
  }
  let response: Response;
  try {
    response = await fetch(`${site}/api/signup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    throw new Error("Could not reach the site.");
  }
  const data = (await response.json().catch(() => ({}))) as { username?: unknown; token?: unknown; error?: unknown };
  if (!response.ok) {
    throw new Error(typeof data.error === "string" && data.error ? data.error : "Could not create the account.");
  }
  if (typeof data.token !== "string" || !data.token) throw new Error("The site did not return a session.");
  return { username: typeof data.username === "string" && data.username ? data.username : username, token: data.token };
}
// d~end(+account_session_signup)
