# server

## accounts

The server keeps accounts with a username and password hash. A username is 3
to 32 characters of letters, digits, `_`, or `-`, and is unique. A password is
at least 8 characters. Passwords are stored as a salted scrypt hash; the plain
password is never stored or returned. Signup returns a JWT session and sets an
HttpOnly cookie scoped to the site origin. Login returns a token for a correct
username and password and rejects a wrong one. A JWT is signed with HMAC-SHA256
and the server rejects an invalid, expired, or tampered token.

## publish

A signed-in human publishes an egg with `POST /api/apps`. The request without a
valid session is rejected. The egg must unpack, carry a `manifest.json` with a
name, and carry `app/homestead.json`; invalid eggs are rejected without writing.
The server stores only the files under `app/` (the manifest, `data/`, and any
other top-level entries are discarded), assigns a unique id, and returns the
app's URL and embed URL.

## serving

On the site origin, `/a/<id>` serves the app page and `/embed/<id>` the embed
page. Only the embed page is frameable by another site; every other site page
sends `frame-ancestors 'self'`. The app page sets `frame-src` to the app origin.
On `<id>.<app-domain>`, the server serves the app's files from its own storage
and sends the app content policy with inline-script hashes plus
`frame-ancestors` naming only the site origin. A path that escapes the app
folder is rejected with 404.

## embed_save_policy

Embed hosts have no save ability. App state is kept in memory per page. A
`state:set` from an app is accepted in memory only and is not persisted, and
file saves and capability requests are rejected.
