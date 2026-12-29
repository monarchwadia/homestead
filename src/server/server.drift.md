# server

## accounts

The server keeps accounts with a username and password hash. A username is 3
to 32 characters of lowercase letters, digits, or `_`, is not `a`, `api`, `by`,
or `posts`, and is unique. A password
is at least 8 characters. Login accepts any stored username, so accounts created
before this rule still sign in. Passwords are stored as a salted scrypt hash; the plain
password is never stored or returned. Signup returns a JWT session and sets an
HttpOnly cookie scoped to the site origin. Login returns a token for a correct
username and password and rejects a wrong one. A JWT is signed with HMAC-SHA256
and the server rejects an invalid, expired, or tampered token. The signup form
says usernames are public and a lost password cannot be reset, and shows: Be
kind, and do not publish spam, malware, or apps that collect data about
visitors. A signed-in visitor signs out with `POST /signout`, which clears the
session cookie and answers a 303 redirect to `/`. The token itself stays valid
until it expires; signing out only forgets it in the browser. The signup and
sign-in forms and Homestead's account actions follow
[account_access](../../manage-account/manage-account.drift.md#account_access).

## publish

A signed-in human publishes an egg with `POST /api/apps`. The request without a
valid session is rejected. The egg must unpack, carry a `manifest.json` with a
name and an id, and carry `app/homestead.json`; invalid eggs are rejected without
writing. The manifest id is lowercase letters, digits, and hyphens, starting
with a letter or digit, up to 48 characters. The server stores only the files
under `app/` (the manifest, `data/`, and any other top-level entries are
discarded), keeps a valid card from the manifest, and returns the app's URL.

An app is named by its owner and the manifest id: `/<username>/<manifest id>`.
Publishing an egg whose manifest id already exists for the same signed-in owner
replaces that app's files in place. Its internal key, address, visibility,
hidden state, saved state, permissions, and owner stay the same; its name and
card come from the new egg. A first publish answers 201 with `id`, `name`,
`url`, and `visibility`; an in-place update answers 200 with the same fields
and `updated: true`. Publishing under another account with the same manifest id
is a different app. `PUT /api/apps/<id>` does not exist.

The publish form shows: Be kind. Do not publish spam, malware, or apps that
collect data about visitors.

## serving

On the site origin, `/<username>/<manifest id>` serves the app page. The page
has a viewport and a bar with `← Arcade` linking to `/`, the app name, the
Hosted badge, and a Permissions control only when the viewer is signed in. The
legacy address `/a/<internal id>` redirects to the maker address when the app
exists and the viewer may see it, and answers 404 otherwise. Every site page sends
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

## app_egg

`GET /<owner>/<manifest id>/egg` downloads a published app as an `.egg`: status
200, `Content-Type: application/octet-stream`, and `Content-Disposition:
attachment; filename="<manifest id>.egg"`. The egg contains `manifest.json`
with the published manifest id, name, and card, plus the stored `app/` files;
it omits saved state, grants, claps, and other `data/`. Visibility follows
[serving](#serving): public and link apps download for anyone; private and
hidden apps require the owner, a signed-in session with permission, or the
signed `__access` token from the owner's app page; unknown or invisible apps
are JSON 404. The app page shows an Edit this app handoff and instructions
following [edit_app](../../manage-apps/manage-apps.drift.md#edit_app).

## homepage_state

The homepage app page saves per-user state on the server. `GET` and `PUT` on
`/api/apps/<id>/state` require a signed-in session, return `{ state }`, and store
one JSON object per user and app. An unknown app is 404 and an unauthenticated
request is 401. The app page uses the shared player with a host that reads that
state, writes each `state:set` back through the API, and asks `window.confirm`
for confirmations. Capability requests ask for the declared capability, record
the answer, and reload the app; file saves are not offered.

A signed-out visitor's app page keeps progress in the browser tab, keyed by the
app, and saves each `state:set` to the tab instead of the server. Once there
is tab progress, a notice outside the bar offers “Sign in to keep your
progress”, linking to `/signin` with the same game as the return address. When a signed-in visitor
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
surface and following
[published_permissions](../../manage-apps/manage-apps.drift.md#published_permissions).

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
version; later starts never read the legacy JSON files again. A later migration gives every stored app a manifest id from its
`app/homestead.json`, falling back to its internal id when that id is missing
or invalid; within one owner, the oldest app keeps a repeated id and the others
get a numeric suffix.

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
The publish form on `/make` has a Visibility selector offering Public,
Private link, and Private only, defaulting to Public, and sends the chosen mode.

## delete

The owner of an app can delete it with `DELETE /api/apps/<id>`. A request
without a session is 401. A non-owner or an unknown id is 404, as if the app did
not exist, and changes nothing. Deleting removes the app's stored files, its
entry in the app list, the saved state of every user of that app, its claps, and the saved
permissions of every user of that app, including temporary grants. The response
is 200 with `{"ok": true}`. Afterwards the app is absent from `/api/explore`, and
its page on `/a/<id>` and its files on the app origin are 404. Other apps are
untouched. On `/make`, each app in the owner's list has a Delete button
that asks for confirmation before calling the endpoint. The confirmation says
the app, its saved data, and its permissions are removed for everyone and cannot
be brought back. Cancelling changes nothing, and the page reports a failed
delete instead of removing the row.

## site_chrome

Every site page declares a viewport so a phone lays the site out at device
width. Every site page except a game page shares one header: a brand link to
`/` with the site icon, and navigation to the pages that exist. The navigation
holds Arcade (`/`), Blog (`/posts`), Put your app here (`/make`), and either Sign
in (`/signin`) when signed out or the signed-in username linked to `/make` with
a Sign out control when signed in. The Sign out control posts to `/signout` and
works without scripts, so it works on every page that has the header.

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
accepted. A hidden app leaves `/api/explore`, and on its maker address and its
app origin it answers 404 as if absent to everyone except its owner, who sees a
notice that the app is hidden from the arcade and can still play it. Replacing
the app's contents keeps it hidden.

## claps

"👏 Nice" lets a signed-in visitor clap once for an app and take it back.
`POST /api/apps/<id>/clap` requires a session (401 otherwise), answers 404 for an
unknown app or one the viewer cannot see, and toggles the viewer's clap,
answering `{"count": n, "clapped": true|false}`. Each person counts at most
once per app. A game page shows the clap control only to a signed-in viewer and
shows a count only when it is above zero. The owner's app list on `/make` shows
an app's clap count when above zero, and deleting an app removes its claps.

## homepage

`GET /` serves the public arcade: the shared header, the slogan "Documenting
the renaissance", a "Play something" section first, and "From the blog" below.
The public app list is newest first. Each app card holds the app's emoji, title,
description when set, and a Play label as a link to the game, in the app's card
colors, plus a "by <maker>" link to the maker's page. The last card is "Put your
app here", linking to `/make`. "From the blog" lists the three newest posts,
newest first. The page links to `/make` and GitHub; `GET /api/explore` lists
published apps publicly, newest first, with each app's maker and its maker
address. The app list says so when no apps are published or when the list
cannot load. The pages use `/site.js` plus `/site.css`. Each page's script runs
without errors for a signed-in and a signed-out visitor, and touches only the
parts that page has. The page sends `frame-ancestors 'self'` and a CSP allowing
only its own scripts, styles and connect calls. `GET /api/apps` requires a
session and returns only the signed-in user's apps, each with `id`, `name`,
`url`, `visibility`, and `claps`. An unauthenticated request is 401. A signed-in user's
name appears on the game page.

## makers

`GET /by/<username>` serves a public maker page with the shared header, the
maker's name, and their public non-hidden apps as cards linking to each game.
Only public non-hidden apps appear; link-only and private apps never do. An
unknown username is 404. A known maker with no public apps sees "No public apps
yet." Public app cards and the game bar show "by <username>" linking to the
maker page. The game bar keeps the Arcade link, app title and maker, claps,
and the edit or remix action. Signed-in visitors find Permissions and, where
allowed, moderation inside More actions. At narrow widths the maker and claps
are hidden to keep the core navigation and actions on one row.

## make

`GET /make` serves the making page with the shared header: three steps (get
Homestead, build with your AI, publish an egg — your app's `.egg` file, exported
from Homestead), the latest release's three download links, and a note visible
on a phone that Homestead needs a computer. Signed out, it links to
`/signin?next=/make` and shows no forms. Signed in, it shows the upload form
with the visibility selector and notice, the maker's own apps with a visibility
label and Open, Copy link, Permissions, and Delete controls, following
[own_published_apps](../../manage-apps/manage-apps.drift.md#own_published_apps),
and the publish result. Publishing a
public app shows "Your app is in the arcade!" with a Play link and a Copy link
button; link-only and private publishes get wording that fits them. `GET
/homestead` redirects to `/make`.

## posts

A post is a dated article kept in the source tree, with a slug, a title, a
publish date, paragraphs, and optionally the maker address of an app it is
about. Paragraph text is plain text with optional inline marks and links:
`[text](url)` links, where `url` is `https://`, `http://`, or a site path
starting with one `/`; an unsafe or malformed URL renders as plain text. Three
reader marks style a phrase: `[term:...]` is a word to know, `[try:...]` is
something to try, and `[watch:...]` is something to watch out for; a mark may
also carry a link as `[term:...](url)`. Each mark renders with its own color and
underline shape so it never relies on color alone. When an article uses any
mark, the page shows a legend under the byline for the marks it uses, naming
each one and its purpose. `GET /posts` serves the blog index with the shared header and every
post newest first, each with its date, linked title, and first paragraph.
`GET /posts/<slug>` serves one post to anyone, as a page with its title, byline,
date, and every paragraph, ending with a link back to `/`. When the post names
an app, the post shows a card linking to that app's game if the app exists and is
public and not hidden; otherwise the card is left out. Post text is escaped, so
it cannot add markup to the page. The pages use the shared header and run no
scripts: their CSP allows only the site's own styles and images and sends
`frame-ancestors 'self'`. An unknown slug is 404. "From the blog" on `/` lists
the three newest posts, newest first, with each post's date, title linked to its
page, and first paragraph. A game whose app is named by a post shows "Rivet wrote
about this" linking to that post.

## releases

`GET /api/releases` lists the latest GitHub Releases for the installer builds,
with each release's version, tag, publish time, and downloadable assets. Asset
labels identify Windows, macOS, and Linux builds; metadata files and blockmaps
are omitted. The response is cached in server memory for five minutes. If GitHub
is unavailable, the endpoint still returns 200 with an empty list and an error
message, and the website links to GitHub Releases as a fallback.

`GET /api/download/<platform>`, where the platform is `windows`, `mac`, or
`linux`, redirects with 302 to that platform's installer in the latest release,
so a page can offer the download from the site's own address. Any other platform
is JSON 404.

## entrypoint

The production entrypoint reads its settings from the environment and fails fast
with a clear error and exit code 1 when any value is missing or malformed.
`PORT` is an integer from 1 to 65535. `HOMESTEAD_DATA_DIR` must be an absolute
path. `HOMESTEAD_JWT_SECRET` is at least 32 characters. `HOMESTEAD_SITE_HOST`
and `HOMESTEAD_APP_DOMAIN` are plain hostnames (no scheme, port, or path) and
must differ. `HOMESTEAD_SCHEME` is `http` or `https`. `HOMESTEAD_SECURE_COOKIES`
is `true` or `false`, and must be `true` when the scheme is `https`. A malformed
environment stops the process before it listens.
