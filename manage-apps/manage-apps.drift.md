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

## edit_app

Every hosted app page visible to a viewer shows Edit this app. Its link is a
`homestead://import?url=<encoded egg URL>` handoff, so one click asks the
computer to open Homestead and import the app. The same click opens an
instructions panel with:

- an Open in Homestead link with the same handoff;
- the app link URL shown as text, with Copy link copying it;
- a Download .egg link to that URL;
- a Download Homestead link to `/make#download`;
- the steps: open the link in Homestead or paste it into Import app, edit the
  imported app with your AI, then publish it from Homestead, which updates the
  same live app.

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
