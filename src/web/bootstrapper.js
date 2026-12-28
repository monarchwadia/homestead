// d~start(+web_bootstrapper, :web.play_egg)
import { unpackEgg } from "./egg.js";

function readParentOrigin() {
  const value = window.__HOMESTEAD_PARENT_ORIGIN__;
  if (typeof value !== "string" || !value) return "";
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}
const parentOrigin = readParentOrigin();
const CACHE = "homestead-app";

const TYPES = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  json: "application/json",
  css: "text/css; charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  svg: "image/svg+xml",
  wav: "audio/wav",
  mp4: "video/mp4",
};

function contentType(path) {
  const ext = path.split(".").pop().toLowerCase();
  return TYPES[ext] ?? "application/octet-stream";
}

async function storeEgg(eggBytes) {
  if (!parentOrigin) throw new Error("The bootstrapper has no parent origin.");
  const entries = await unpackEgg(eggBytes);
  const cache = await caches.open(CACHE);
  let files = 0;
  for (const entry of entries) {
    if (!entry.path.startsWith("app/")) continue;
    const relative = entry.path.slice(4);
    if (!relative || entry.type === "dir") continue;
    await cache.put(
      new URL(`/${relative}`, location.origin).href,
      new Response(entry.data, { headers: { "Content-Type": contentType(relative) } }),
    );
    files += 1;
  }
  if (files === 0) throw new Error("That egg has no app files.");
}

window.addEventListener("message", (event) => {
  if (!parentOrigin || event.origin !== parentOrigin || event.source !== window.parent) return;
  if (!event.data || event.data.type !== "boot-egg") return;
  const egg = event.data.egg;
  if (!(egg instanceof ArrayBuffer) && !(egg instanceof Uint8Array)) return;
  storeEgg(egg)
    .then(() => location.replace("/index.html"))
    .catch((error) => {
      window.parent.postMessage(
        { type: "boot-error", error: String((error && error.message) || error) },
        parentOrigin,
      );
    });
});

navigator.serviceWorker
  .register("/sw.js", { scope: "/" })
  .then(() => navigator.serviceWorker.ready)
  .then(() => {
    if (parentOrigin) window.parent.postMessage({ type: "boot-ready" }, parentOrigin);
  })
  .catch((error) => {
    if (parentOrigin) {
      window.parent.postMessage(
        { type: "boot-error", error: String((error && error.message) || error) },
        parentOrigin,
      );
    }
  });
// d~end(+web_bootstrapper)
