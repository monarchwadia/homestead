import { pathToFileURL } from "node:url";
import { createServer } from "./server.ts";

export type ServerEnv = Record<string, string | undefined>;

export type ProductionConfig = {
  port: number;
  dataDir: string;
  secret: string;
  siteHost: string;
  appDomain: string;
  scheme: "http" | "https";
  secureCookies: boolean;
};

const HOSTNAME = /^(?=.{1,253}$)[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)*$/;

// d~start(+server_entrypoint, :server.entrypoint)
export function readConfig(env: ServerEnv): ProductionConfig {
  const fail = (message: string): never => {
    throw new Error(`Invalid environment: ${message}`);
  };

  const portText = env.PORT ?? "";
  if (!/^\d+$/.test(portText)) fail("PORT must be an integer from 1 to 65535.");
  const port = Number(portText);
  if (port < 1 || port > 65535) fail("PORT must be an integer from 1 to 65535.");

  const dataDir = env.HOMESTEAD_DATA_DIR ?? "";
  if (!dataDir.startsWith("/") || dataDir.includes("\0")) {
    fail("HOMESTEAD_DATA_DIR must be an absolute path.");
  }

  const secret = env.HOMESTEAD_JWT_SECRET ?? "";
  if (secret.length < 32) fail("HOMESTEAD_JWT_SECRET must be at least 32 characters.");

  const siteHost = env.HOMESTEAD_SITE_HOST ?? "";
  if (!HOSTNAME.test(siteHost)) fail("HOMESTEAD_SITE_HOST must be a plain hostname.");

  const appDomain = env.HOMESTEAD_APP_DOMAIN ?? "";
  if (!HOSTNAME.test(appDomain)) fail("HOMESTEAD_APP_DOMAIN must be a plain hostname.");
  if (siteHost === appDomain) fail("HOMESTEAD_SITE_HOST and HOMESTEAD_APP_DOMAIN must differ.");

  const scheme = env.HOMESTEAD_SCHEME ?? "";
  if (scheme !== "http" && scheme !== "https") fail("HOMESTEAD_SCHEME must be http or https.");

  const secureText = env.HOMESTEAD_SECURE_COOKIES ?? "";
  if (secureText !== "true" && secureText !== "false") {
    fail("HOMESTEAD_SECURE_COOKIES must be true or false.");
  }
  const secureCookies = secureText === "true";
  if (scheme === "https" && !secureCookies) {
    fail("HOMESTEAD_SECURE_COOKIES must be true when HOMESTEAD_SCHEME is https.");
  }

  return {
    port,
    dataDir,
    secret,
    siteHost,
    appDomain,
    scheme: scheme as "http" | "https",
    secureCookies,
  };
}

export function buildFromEnv(env: ServerEnv) {
  const config = readConfig(env);
  const server = createServer({
    dataDir: config.dataDir,
    siteHost: config.siteHost,
    appDomain: config.appDomain,
    secret: config.secret,
    secureCookies: config.secureCookies,
    scheme: config.scheme,
  });
  return { config, server };
}

export async function main(env: ServerEnv = process.env): Promise<void> {
  const { config, server } = buildFromEnv(env);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, () => resolve());
  });
  console.log(`Homestead server listening on port ${config.port}`);
}
// d~end(+server_entrypoint)

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(String((error as { message?: string })?.message || error));
    process.exit(1);
  });
}
