# server

## accounts

The server keeps accounts with a username and password hash. A username is 3
to 32 characters of lowercase letters, digits, or `_`, and is unique. A password
is at least 8 characters. Login accepts any stored username, so accounts created
before this rule still sign in. Passwords are stored as a salted scrypt hash; the plain
password is never stored or returned. Signup returns a JWT session and sets an
HttpOnly cookie scoped to the site origin. Login returns a token for a correct
username and password and rejects a wrong one. A JWT is signed with HMAC-SHA256
and the server rejects an invalid, expired, or tampered token. The signup form
says usernames are public and a lost password cannot be reset, and shows: Be
kind, and do not publish spam, malware, or apps that collect data about
visitors.

## publish

A signed-in human publishes an egg with `POST /api/apps`. The request without a
valid session is rejected. The egg must unpack, carry a `manifest.json` with a
name, and carry `app/homestead.json`; invalid eggs are rejected without writing.
The server stores only the files under `app/` (the manifest, `data/`, and any
other top-level entries are discarded), assigns a unique id, keeps a valid card
from the manifest, and returns the app's URL. The owner can replace the app's contents with
`PUT /api/apps/<id>`; a non-owner receives the same 404 as an absent app, and an
unauthenticated request is 401. The id and URL stay the same, and a
rejected egg leaves the existing app and listing unchanged. The publish form
shows: Be kind. Do not publish spam, malware, or apps that collect data about
visitors.

## serving

On the site origin, `/a/<id>` serves the app page. The page has a viewport and a
bar with `← Arcade` linking to `/`, the app name, the Hosted badge, and a
Permissions control only when the viewer is signed in. Every site page sends
`frame-ancestors 'self'`. The app page sets `frame-src` to the app origin and
plays the app through the shared player. On `<id>.<app-domain>`, the server
serves the app's files from its own storage only when the app exists in the app
list, and sends the app content policy with inline-script hashes. An app id with
no app entry is 404 even if a folder with that name is left on disk. A path that escapes the app folder is rejected with
404. On `/a/<id>`, a signed-out visitor gets an in-memory anonymous session: the
preflight sheet offers “Allow for this visit” or “Deny for this visit” for
declared capabilities, explains that choices are not saved, and those choices
vanish when the page closes. Anonymous connect may be allowed after that prompt
as an advisory choice; the app then receives a connect token for its declared
origins without an account. A signed-in app with any declared capability not yet granted, denied,
or temporarily granted opens a preflight permissions sheet before the app
loads; the app loads only after the viewer answers each unresolved capability. An HTML file that loads
`homestead://sdk/sdk.js` has that address rewritten to the same-origin
`/__sdk.js`, which serves the SDK. The permission sheet says what the app wants
in plain words, such as “wants to use your microphone.” A missing app, unknown
article, or unknown site address returns 404 as a friendly HTML page with the
shared header and a link to `/`; `/api/` requests still return JSON.

## homepage_state

The homepage app page saves per-user state on the server. `GET` and `PUT` on
`/api/apps/<id>/state` require a signed-in session, return `{ state }`, and store
one JSON object per user and app. An unknown app is 404 and an unauthenticated
request is 401. The app page uses the shared player with a host that reads that
state, writes each `state:set` back through the API, and asks `window.confirm`
for confirmations. Capability requests ask for the declared capability, record
the answer, and reload the app; file saves are not offered.

A signed-out visitor's app page keeps progress in the browser tab, keyed by the
app, and saves each `state:set` to the tab instead of the server. The game bar
offers a signed-out visitor “Sign in to keep your progress”, linking to
`/signin` with the same game as the return address. When a signed-in visitor
opens an app and the account has no saved state for it, the app page saves the
tab's progress to the account and uses it. When the account already has saved
state, the account's state wins. Once sign-in is resolved the tab's copy is
removed.

## homepage_capabilities

The homepage has per-user, per-app grants and denials, stored on the server and
changed only by a signed-in session. `GET` and `POST /api/apps/<id>/capabilities`
return the same permission rows as the desktop launcher. `POST` accepts
`capability` plus `action` (`grant`, `grant-once`, `deny`, `revoke`, or `reset`);
unknown capabilities, actions, and apps are rejected without changing state.
`grant-once` is a server-memory temporary grant that is not written to disk and
expires after one hour. The site
page lists a Permissions control per app that opens a dialog with each row's
label, consequence, icon, declared state, and switch, matching the desktop
surface.

An app may include a bounded plain-text `description` in `homestead.json`; the
homepage and permissions dialog show it as context, never as the security
warning itself.

The app page asks for the capability in the shared host with the capability's
label, description, and for `connect`, the declared origins. The prompt offers
allow once, always allow, deny once, and never allow; the app reloads after a
persistent or temporary grant records.

`connect` is enforced on the app origin: the app page passes a signed token
carrying the granted origins in the app URL, and the app origin adds those
origins to the content policy only when the token verifies and names the app's
declared origins. Without the grant, the token is absent and the policy stays
self-only.

## database

Accounts, app metadata, saved app state, and saved permissions live in a SQLite
database at `<HOMESTEAD_DATA_DIR>/homestead.sqlite`. Published app files remain
under `apps/<id>/app`. Schema changes run as ordered migrations on server start,
each in a transaction, and the applied version is stored in
`PRAGMA user_version`. On the first migration, existing `users.json`,
`apps.json`, `states/`, and `capabilities/` files are imported into the database
if present, so accounts, apps, saved state, and permissions keep working after
the upgrade. Later starts use the database rather than those JSON files. Data
written through the API is still there after the server restarts. Deleting an
app removes its database rows along with its files. A migration that throws
rolls back its partial changes and leaves the recorded version unchanged, so the
next start retries it. The legacy import runs only while migrating to the first
version; later starts never read the legacy JSON files again.

## visibility

Publishing takes a visibility mode: `public`, `link`, or `private`, sent as
`?visibility=` on `POST /api/apps`. With no parameter the app is public. Any
other value is rejected with 400 and nothing is written. An app is listed in
`/api/explore` only when it is public; `link` and `private` apps are omitted.
Any visitor can open `/a/<id>` and the app origin files for a public or `link`
app. A `private` app's `/a/<id>` page is 404 to a signed-out visitor and to any
signed-in user who is not its owner; the owner can open it. For a private app
the app origin files are also 404 unless the request carries a valid signed
access token, which the owner's app page supplies, or the cookie that token
sets. Replacing an app's contents with `PUT /api/apps/<id>` keeps its visibility.
The signed-in owner's list from `GET /api/apps` includes the app's `visibility`.
The publish form on `/homestead` has a Visibility selector offering Public,
Private link, and Private only, defaulting to Public, and sends the chosen mode.

## delete

The owner of an app can delete it with `DELETE /api/apps/<id>`. A request
without a session is 401. A non-owner or an unknown id is 404, as if the app did
not exist, and changes nothing. Deleting removes the app's stored files, its
entry in the app list, the saved state of every user of that app, and the saved
permissions of every user of that app, including temporary grants. The response
is 200 with `{"ok": true}`. Afterwards the app is absent from `/api/explore`, and
its page on `/a/<id>` and its files on the app origin are 404. Other apps are
untouched. On `/homestead`, each app in the owner's list has a Delete button
that asks for confirmation before calling the endpoint. The confirmation says
the app, its saved data, and its permissions are removed for everyone and cannot
be brought back. Cancelling changes nothing, and the page reports a failed
delete instead of removing the row.

## site_chrome

Every site page declares a viewport so a phone lays the site out at device
width. Every site page except a game page shares one header: a brand link to
`/` with the site icon, and navigation to the pages that exist. The navigation
holds Arcade (`/`), Homestead (`/homestead`), and either Sign in (`/signin`) when
signed out or the signed-in username.

## signin

`GET /signin` serves the sign-in page with the shared header, a sign-up form, a
sign-in form, and the message area, using `/site.js`. An already signed-in
visitor is redirected to the safe return address. The return address is the
`next` query value when it is a path on this site, otherwise `/`. After a
successful sign-up or sign-in from `/signin`, the page returns to that address.

## moderation

The curator is one account, `monarchwadia`, held as a constant in the server
code. The server decides whether the signed-in viewer is the curator and renders
the control; page scripts never compare the username. A game page shows a Hide
control only to the curator, except when the app is already hidden. Pressing Hide
asks for confirmation, calls `POST /api/apps/<id>/hide`, and returns to the
arcade. The hide endpoint requires a session and returns 401 without one, 403 to
any account other than the curator, 404 for an unknown app, and 200 with
`{"ok": true, "hidden": true}` otherwise; hiding an already hidden app is
accepted. A hidden app leaves `/api/explore`, and on `/a/<id>` and its app
origin it answers 404 as if absent to everyone except its owner, who sees a
notice that the app is hidden from the arcade and can still play it. Replacing
the app's contents keeps it hidden.

## homepage

`GET /` serves the public arcade: the shared header, the slogan "Documenting
the renaissance", a "Play something" section first, and "From the blog" below.
The public app list is newest first. Each app card is one link holding the
app's emoji, title, description when set, and a Play label, in the app's card
colors. "From the blog" lists the three newest posts, newest first. The page
links to `/homestead` and GitHub; `GET /api/explore` lists published apps
publicly, newest first. The app list says so when no apps are published or when
the list cannot load. `GET /homestead` serves the Homestead page with the shared
header, the signup and login forms, the publish form, the user's app list, and
the download links. The pages use `/site.js` plus `/site.css`. Each page's
script runs without errors for a signed-in and a signed-out visitor, and touches
only the parts that page has. The page sends `frame-ancestors 'self'` and a CSP
allowing only its own scripts, styles and connect calls. `GET /api/apps`
requires a session and returns only the signed-in user's apps, each with `id`,
`name`, and `url`. An unauthenticated request is 401. A signed-in user's name
appears on `/a/<id>`.

## posts

A post is a dated article kept in the source tree, with a slug, a title, a
publish date, and plain-text paragraphs. `GET /posts/<slug>` serves one post to
anyone, as a page with its title, byline, date, and every paragraph, and a link
back to `/`. Post text is escaped, so it cannot add markup to the page. The page
uses the shared header and runs no scripts: its CSP allows only the site's own
styles and images and sends `frame-ancestors 'self'`. An unknown slug is 404.
"From the blog" on `/` lists the three newest posts, newest first, with each
post's date, title linked to its page, and first paragraph.

## releases

`GET /api/releases` lists the latest GitHub Releases for the installer builds,
with each release's version, tag, publish time, and downloadable assets. Asset
labels identify Windows, macOS, and Linux builds; metadata files and blockmaps
are omitted. The response is cached in server memory for five minutes. If GitHub
is unavailable, the endpoint still returns 200 with an empty list and an error
message, and the website links to GitHub Releases as a fallback.

## entrypoint

The production entrypoint reads its settings from the environment and fails fast
with a clear error and exit code 1 when any value is missing or malformed.
`PORT` is an integer from 1 to 65535. `HOMESTEAD_DATA_DIR` must be an absolute
path. `HOMESTEAD_JWT_SECRET` is at least 32 characters. `HOMESTEAD_SITE_HOST`
and `HOMESTEAD_APP_DOMAIN` are plain hostnames (no scheme, port, or path) and
must differ. `HOMESTEAD_SCHEME` is `http` or `https`. `HOMESTEAD_SECURE_COOKIES`
is `true` or `false`, and must be `true` when the scheme is `https`. A malformed
environment stops the process before it listens.
