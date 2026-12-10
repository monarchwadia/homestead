import type { Session } from "electron";

// d~start(+harden_session, :sandbox.local_isolation)
function hardenSession(partitionSession: Session, allowPermission?: (permission: string) => boolean) {
  // No camera, mic, geolocation, notifications, or other capabilities unless a
  // caller allows one.
  partitionSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(allowPermission ? allowPermission(permission) : false);
  });
  partitionSession.setPermissionCheckHandler((_webContents, permission) => {
    return allowPermission ? allowPermission(permission) : false;
  });

  // The application content may reach the open internet, but never the
  // user's local machine.
  partitionSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: isBlockedRequest(details.url) });
  });
}
// d~end(+harden_session)

function isBlockedRequest(rawUrl: string): boolean {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return true;
  }

  // Homestead's own interface and the isolated application content.
  if (url.protocol === "app:" || url.protocol === "homestead:") return false;
  if (url.protocol === "devtools:" || url.protocol === "blob:" || url.protocol === "data:") {
    return false;
  }

  // Only the open internet. No file:// and no exotic schemes.
  if (url.protocol !== "http:" && url.protocol !== "https:") return true;

  return isPrivateHost(url.hostname);
}

function isPrivateHost(host: string): boolean {
  if (!host) return true;
  const h = host.toLowerCase();

  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".home.arpa")) return true;
  if (h === "0.0.0.0" || h === "::" || h === "[::]") return true;

  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }

  // IPv6 loopback, unique-local, and link-local.
  if (h === "[::1]" || h === "::1") return true;
  if (h.startsWith("[fc") || h.startsWith("[fd") || h.startsWith("[fe80")) return true;

  return false;
}

export { hardenSession };
