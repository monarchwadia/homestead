# web

The web player runs on two origins: the host page (the site or a blog) and the
app frame, which lives on its own subdomain. The host page fetches an egg and
hands its bytes to the app frame. The app frame unpacks them, stores the files,
and serves them to the application.

## play_egg

A page with the player loads an egg by calling
`player.loadEgg(egg, bootUrl)`. `egg` is the packed bytes. `bootUrl` is the
`/__boot` address on the app's origin.

The player sets the frame's sandbox and navigates it to `bootUrl`, then waits
for the bootstrapper to post `{ type: "boot-ready" }`. Only the expected app
origin counts. The player then posts `{ type: "boot-egg", egg }` to that origin
and waits for the app to load. Once the app page loads, the player performs its
normal handshake, and `invoke` works. It refuses any egg message from another
origin and drops duplicate `boot-ready` messages.

The bootstrapper registers `/sw.js`, waits until the worker is ready, then
announces `boot-ready` to its parent. The server injects the expected parent
origin into the boot page, and the bootstrapper accepts `boot-egg` only from
that origin and only when its frame is the parent's child. It never trusts a
parent origin from the URL. The server also sends `frame-ancestors` naming only
the Homestead site, so another site cannot frame the app's boot page directly.
The service worker sends the same `frame-ancestors` with every cached app
response. It unpacks the egg
with the browser decoder, stores each file in Cache Storage with its content
type, and navigates to `/index.html`. The service worker answers the app's
file requests from Cache Storage and leaves other requests to the network. The
server falls back to the bootstrapper page for unknown navigations.

## egg_decode

`unpackEgg(bytes)` decodes a packed egg in the browser. It accepts a gzipped tar
stream, rejects gzip that is invalid, and rejects a tar header with a bad
checksum, an entry whose data is truncated, a path that is absolute or escapes
with `..`, or a payload that exceeds the size limit. It returns one entry per
file and folder with the normalized path, type, and data.

## app_content_policy

The service worker adds a Content-Security-Policy response header to every
cached app response, and the boot page is served with the same policy:

`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'; worker-src 'none'; frame-src 'none'`

The app's own markup cannot loosen it. Inline scripts are allowed only by a
SHA-256 hash computed from the served HTML, so existing inline app scripts work
and injected ones do not. A script, style, image, fetch, or WebSocket to another
origin is blocked by the browser, forms submit only to the app's origin,
`<base>` cannot point elsewhere, and plugins are blocked. The host page sets
`frame-src` to the app origin so the frame cannot navigate off it.

The cached app response also carries `frame-ancestors` naming only the
Homestead site, injected into the worker by the server. The worker injects a
guard script before app scripts that makes `RTCPeerConnection`, its vendor
aliases, and `window.frames` unavailable, and blocks the same WebRTC constructors
when an iframe's `contentWindow` is read. `worker-src 'none'` stops the app
registering its own service worker or any other worker, and `frame-src 'none'`
stops it loading another document in a child frame. Inline-script hashes
normalise CRLF to LF.
