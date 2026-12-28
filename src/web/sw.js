// d~start(+web_worker, :web.play_egg)
const CACHE = "homestead-app";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/__boot" || url.pathname === "/sw.js" || url.pathname === "/bootstrapper.js" || url.pathname === "/egg.js") {
    return;
  }
  event.respondWith(handle(event.request, url));
});

async function handle(request, url) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url.origin + url.pathname);
  if (!cached) return fetch(request);
  const type = cached.headers.get("Content-Type") || "application/octet-stream";
  const range = request.headers.get("range");
  if (range && /^bytes=\d+-\d*$/.test(range)) {
    const bytes = new Uint8Array(await cached.arrayBuffer());
    const [startText, endText] = range.replace("bytes=", "").split("-");
    const start = Number(startText);
    const end = endText ? Math.min(Number(endText), bytes.length - 1) : bytes.length - 1;
    return new Response(bytes.subarray(start, end + 1), {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Range": `bytes ${start}-${end}/${bytes.length}`,
        "Accept-Ranges": "bytes",
      },
    });
  }
  return new Response(await cached.arrayBuffer(), {
    headers: { "Content-Type": type, "Accept-Ranges": "bytes" },
  });
}
// d~end(+web_worker)
