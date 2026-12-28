// d~start(+web_worker, :web.play_egg,
// d~      :web.app_content_policy)
const CACHE = "homestead-app";
const FRAME_PARENT = "__HOMESTEAD_PARENT_ORIGIN__";
const FRAME_ANCESTORS =
  FRAME_PARENT.startsWith("__") || !FRAME_PARENT ? "'none'" : new URL(FRAME_PARENT).origin;
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'; worker-src 'none'; frame-src 'none'; frame-ancestors " +
  FRAME_ANCESTORS;

const GUARD = `(() => {
  const rtc = ["RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection"];
  const storage = ["localStorage", "sessionStorage", "indexedDB", "caches", "cookieStore"];
  const patch = (w) => {
    if (!w) return;
    for (const name of rtc) {
      try { Object.defineProperty(w, name, { value: undefined, configurable: false, writable: false }); } catch {}
    }
    for (const name of storage) {
      try {
        Object.defineProperty(w, name, {
          configurable: false,
          get() { throw new DOMException("Storage is not available.", "SecurityError"); },
        });
      } catch {}
    }
  };
  try {
    Object.defineProperty(Document.prototype, "cookie", { configurable: false, get() { return ""; }, set() {} });
  } catch {}
  patch(window);
  try {
    const cw = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
    if (cw && cw.get) {
      Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
        configurable: false,
        get() { const child = cw.get.call(this); patch(child); return child; },
      });
    }
  } catch {}
  try { Object.defineProperty(window, "frames", { configurable: false, get() { return { length: 0 }; } }); } catch {}
})();`;

async function hashScripts(html) {
  const hashes = [];
  const pattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  for (const match of html.matchAll(pattern)) {
    if (/\bsrc\s*=/i.test(match[1])) continue;
    const bytes = new TextEncoder().encode(match[2].replace(/\r\n?/g, "\n"));
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    let binary = "";
    for (const byte of digest) binary += String.fromCharCode(byte);
    hashes.push(`'sha256-${btoa(binary)}'`);
  }
  return hashes;
}

async function cspFor(type, bytes) {
  if (!type.startsWith("text/html")) return CSP;
  const html = new TextDecoder().decode(bytes);
  const hashes = await hashScripts(html);
  if (hashes.length === 0) return CSP;
  return CSP.replace("script-src 'self'", `script-src 'self' ${hashes.join(" ")}`);
}

function injectGuard(html) {
  const tag = '<script src="/__homestead_guard.js"></script>';
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (head) => head + tag);
  }
  return tag + html;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === "/__boot" || url.pathname === "/sw.js" || url.pathname === "/bootstrapper.js" || url.pathname === "/egg.js") {
    return;
  }
  if (url.pathname === "/__homestead_guard.js") {
    event.respondWith(new Response(GUARD, { headers: { "Content-Type": "text/javascript" } }));
    return;
  }
  event.respondWith(handle(event.request, url));
});

async function handle(request, url) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url.origin + url.pathname);
  if (!cached) return fetch(request);
  const type = cached.headers.get("Content-Type") || "application/octet-stream";
  const bytes = new Uint8Array(await cached.arrayBuffer());
  const csp = await cspFor(type, bytes);
  const range = request.headers.get("range");
  if (range && /^bytes=\d+-\d*$/.test(range)) {
    const [startText, endText] = range.replace("bytes=", "").split("-");
    const start = Number(startText);
    const end = endText ? Math.min(Number(endText), bytes.length - 1) : bytes.length - 1;
    return new Response(bytes.subarray(start, end + 1), {
      status: 206,
      headers: {
        "Content-Type": type,
        "Content-Range": `bytes ${start}-${end}/${bytes.length}`,
        "Accept-Ranges": "bytes",
        "Content-Security-Policy": csp,
      },
    });
  }
  const body = type.startsWith("text/html")
    ? injectGuard(new TextDecoder().decode(bytes))
    : bytes;
  return new Response(body, {
    headers: { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Security-Policy": csp },
  });
}
// d~end(+web_worker)
