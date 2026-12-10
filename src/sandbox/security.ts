import type { Session } from "electron";

type AllowPermission = (permission: string, mediaTypes: string[]) => boolean;

// d~start(+permission_answers, :sandbox.permission_answers)
function allowPermission(
  isGranted: (capability: string) => boolean,
  permission: string,
  mediaTypes: readonly string[] = [],
): boolean {
  if (permission === "display-capture") return isGranted("capture.screen");
  if (permission === "persistent-storage") return isGranted("storage.persist");
  if (permission === "media") {
    const audio = mediaTypes.includes("audio");
    const video = mediaTypes.includes("video");
    return audio && !video && isGranted("capture.mic");
  }
  return false;
}
// d~end(+permission_answers)

// d~start(+harden_session, :sandbox.local_isolation)
function hardenSession(partitionSession: Session, allow: AllowPermission = () => false) {
  // No camera, mic, geolocation, notifications, or other capabilities unless a
  // caller allows one.
  partitionSession.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    const mediaTypes = (details as { mediaTypes?: string[] }).mediaTypes ?? [];
    callback(allow(permission, mediaTypes));
  });
  partitionSession.setPermissionCheckHandler((_webContents, permission, _origin, details) => {
    const mediaType = (details as { mediaType?: string }).mediaType;
    return allow(permission, mediaType ? [mediaType] : []);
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

export { hardenSession, allowPermission };
