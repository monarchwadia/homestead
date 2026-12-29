# manage-apps

## own_published_apps

The website's `/make` page and Homestead's tray manage the signed-in maker's own
published apps with the same list, wording, and actions. Both list only that
maker's apps, never another maker's apps or the arcade.

Each app card shows the app's emoji, title, description, visibility label, and
its clap count when above zero. The visibility label is `Public`, `Private
link`, or `Private only` from the app's visibility, and `Hidden from the arcade`
when a curator hid it. The clap count is `👏 N`.

Each card offers Open, Copy link, and Delete. Open opens the app's live URL: on
the website it is a link to that URL, and in Homestead it opens in the human's
browser. Copy link copies the live URL and reports `Link copied.`. Delete asks
`Delete "<title>" for everyone? This removes its saved data and permissions and
cannot be undone.` Cancelling changes nothing. Confirming deletes the app on the
site, reports `Deleted <title>.`, and removes the card. A failed delete reports
`Could not delete <title>: <reason>` and leaves the card.

Signed out, neither surface lists any app. The website links to sign in;
Homestead keeps the Published heading and says `Sign in to see your published
apps.`.
