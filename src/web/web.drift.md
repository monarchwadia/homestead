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
announces `boot-ready` to its parent. The player appends its own origin as the
`parent` query parameter to `bootUrl`, and the bootstrapper accepts `boot-egg`
only from that origin and only when its frame is the parent's child. It unpacks the egg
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
