# manage-apps

## own_published_apps

The website's `/make` page and Homestead's tray manage the signed-in maker's own
published apps with the same list, wording, and actions. Both list only that
maker's apps, never another maker's apps or the arcade.

Each app card shows the app's emoji, title, description, visibility label, and
its clap count when above zero. The visibility label is `Public`, `Private
link`, or `Private only` from the app's visibility, and `Hidden from the arcade`
when a curator hid it. The clap count is `👏 N`.

Each card offers Open, Copy link, Permissions, and Delete. Open opens the app's live URL: on
the website it is a link to that URL, and in Homestead it opens in the human's
browser. Copy link copies the live URL and reports `Link copied.`. Delete asks
`Delete "<title>" for everyone? This removes its saved data and permissions and
cannot be undone.` Cancelling changes nothing. Confirming deletes the app on the
site, reports `Deleted <title>.`, and removes the card. A failed delete reports
`Could not delete <title>: <reason>` and leaves the card.

Signed out, neither surface lists any app. The website links to sign in;
Homestead keeps the Published heading and says `Sign in to see your published
apps.`.

## published_permissions

Permissions on an own published app card in either surface opens a sheet titled
`Permissions — <name>` showing the app's description when set. It lists every
capability the app declares. Each row has the capability's icon, label, and
consequence. A `connect` row also lists the declared origins. Each row has a
Reset action and a toggle labelled `Allowed` when granted and `Off` otherwise.
The toggle grants or revokes that capability for the signed-in account and app,
and Reset clears both the grant and the denial back to unasked. An app with no
declared capability says `This app has not asked for any permissions.` The
choices are saved on the site for the signed-in account and apply when that
account plays the published app.

## app_bar_cta

The primary action in a web or desktop app bar stays at least 44 CSS pixels
high, with a bold, single-line label. Its treatment reflects the action:
Remix this app uses a vivid violet-to-berry gradient, Edit this app uses a
solid blue, and Edit with AI uses a quieter blue-gray. All three have light
text and a visible keyboard focus outline. The web action keeps its size on
narrow screens.

## desktop_first_edit

The desktop app window keeps Back to Homestead, the app name, and the active
recording indicator in its bar. Permissions and Developer tools sit in More
actions. Edit with AI opens a guide without closing the app or requiring
sign-in. The guide gives the local MCP address if the server is available,
with instructions for adding it to an AI client, and a copyable starter prompt
that names the open app. If the MCP server is unavailable it tells the user to
check Connect helper in Homestead. The bar does not assume an AI client is
connected just because the local server is listening.

## edit_app

Every visible hosted app page offers its owner Edit this app and everyone else
Remix this app. The button opens a matching instructions panel without trying
to launch Homestead. Remix explains that it makes a copy without changing the
original. Open in Homestead is the explicit one-click handoff at the top of
the panel, before installation and fallback help. The panel is self-contained: it holds every explanation a
newcomer needs, and none of its links opens another page or names another site.
Its links are only the handoff and downloads from the site's own address. It
says what Homestead is and that it needs a computer. It stays within the
viewport and scrolls on narrow and short screens. It gives four steps:

1. Get Homestead: a download for Windows, macOS, and Linux through
   [releases](../src/server/server.drift.md#releases), each with its own install
   steps, including how to pass the first-run warning for unsigned builds. Open
   Homestead once before continuing.
2. Open this app in Homestead: if the `homestead://import?url=<encoded egg URL>`
   handoff does not work, the app link URL is shown as text with Copy link, to
   paste into Import app; or a Download .egg link gives the file to choose there.
3. Edit it with your AI: what kind of AI app works, how to connect it with
   Connect helper, and that the app must be open while the AI changes it.
4. Publish it: Publish to site in the app card's More actions menu, then
   Publish for a new app or Update for an existing one. The owner reads that
   using the owner's account in Homestead updates the live app at the same
   address. Another signed-in viewer reads that publishing under their account
   leaves the original unchanged. A signed-out viewer reads both cases.

The app link's egg URL is
`<site>/<owner>/<manifest id>/egg`. Following the same visibility rule as the
app page, a public or link app's egg downloads for anyone; a private or hidden
app's egg downloads only for its owner or with the signed access token shown on
that app page. Unknown or invisible apps are 404. A successful download is an
`.egg` file named `<manifest id>.egg`, containing `manifest.json` (with the
published manifest id, name, and card) and the stored `app/` files. It carries
no saved state, grants, claps, or other top-level `data/` files.

The import on either surface keeps the downloaded egg's manifest id as the
app's published id while giving the local app its own fresh folder id. Exporting
that local app writes the published id into the egg's `manifest.json`, so
republishing updates the same live app URL. Importing an egg with no manifest
id keeps the local id as the published id.

The OS-level protocol handoff cannot be automated in the desktop test harness.
Tests assert the handoff link, the Homestead link parser, and the Homestead
import from a link.
