# store

Applications live as folders inside Homestead's own data folder (`apps/` under
the Electron user-data path). Keeping them as plain folders on disk means a
user can copy one out or bring one in without a special export format.

## layout

Each application folder has three parts:

- `manifest.json` — Homestead's own identity for the app: `id`, `name`, and
  `createdAt`. The app edit tools cannot reach it.
- `app/` — the app's live code: `homestead.json`, `index.html`, and `assets/`.
  Every app edit tool resolves its path inside `app/`.
- `data/` — the app's live data. The app edit tools cannot reach it.

The code and the data are separate, so a user can copy one without the other.

## app_list

`listApps` reads every application folder under Homestead's data folder and
returns each one's identity from `manifest.json`, sorted by name, with `broken`
set from the app's health. A folder without a valid `manifest.json` is ignored.

## app_create

`createApp` takes a name and creates a new application folder with a
`manifest.json`, an `app/` part holding a starter `index.html` and
`homestead.json`, and a `data/` part. It rejects an empty name and derives a
unique, filesystem-safe id from the name. It returns the new application record.

## app_card

Each app has a card in the tray: `title`, `emoji`, `textColor`, `bgColor`, and
`borderColor`. Homestead stores it in the app's `manifest.json` and fills
defaults from the app's name when a field is unset.

Inputs are validated before they are stored. The emoji must be a single emoji,
not a letter, digit, or punctuation. A color must be hex, such as `#161b22`. The
title must be non-empty, at most 40 characters, and free of control characters.
An invalid value is rejected and the card is left unchanged.

The system cards (New app, Connect helper, Help) are fixed and have no card.

## app_archive

An app can be archived. An archived app stays on disk, but it is hidden from the
tray's main view and shown under Archives, from where the human can restore it.

Only the human archives or restores an app. The agent reads each app's
`archived` flag from `list_apps` and `app_describe`, but no agent tool changes
it. There is no permanent deletion.

## persistence_atomic

An app's state is saved to `data/state.json` through one writer per app. The
writer writes a temporary file, renames it over `state.json`, and keeps one
`.bak` of the previous file. Writes for one app never interleave. Homestead
keeps no history; the last write wins.

## broken

An app is **broken :-)** when Homestead cannot read its `homestead.json`, or its
`dataSchema` does not match the one in `state.json`. A broken app still appears
in `listApps`, marked broken. Opening it shows the "broken :-(" screen with the
reason instead of the sandbox, so no half-initialized code runs.

While an app is broken, the app edit tools may read and write everything under
the application folder, so the agent can repair `data/`. While an app is not
broken, the app edit tools cannot reach `data/`.

## schema_compat

`homestead.json` and `state.json` each may carry a `dataSchema`. Homestead
compares them when it loads the app. A mismatch makes the app broken :-), so code
never runs against data it was not written for.

## app_bundle

An application travels as a single `.egg` file. The extension is friendly, and
the contents are a gzipped tar, built with Node's built-in `zlib`, so a travel
file adds no dependency.

An egg holds one entry per file and folder under an application folder, each
named by its path relative to that folder: `manifest.json`, `app/index.html`,
`data/state.json`. A folder entry's name ends in a separator, so an empty
`app/assets/` survives the round trip. Entries are packed in sorted order, so
one application always makes the same bytes.

Packing refuses a path that is absolute, that carries a `..` segment, or whose
name is too long for a tar header. Unpacking refuses bytes that are not a valid
gzip stream, a tar header whose checksum is wrong, or an entry whose data is
truncated. A rejection leaves everything unchanged.

## app_export

The human exports one application from its card. Export asks for a filename and
a place, then writes the application's whole folder — `manifest.json`, `app/`,
and `data/` — as one [egg](#app_bundle) file. Export only reads the
application; it never changes it.

Export rejects an unknown application, an id that is not filesystem-safe, and
an application folder that cannot be read. A rejection writes no file. When the
app remembers a published id, the exported `manifest.json` uses that published
id as its `id`.

## app_import

The human imports an application from the Import app system card. Import asks
for an [egg](#app_bundle) file, then creates a brand-new application from it. It
never overwrites an existing application: it derives a fresh, unique id from
the imported app's name, the same rule as [app_create](#app_create), and keeps
the imported name and tray card.

Import validates the egg before it writes anything. The egg must unpack, carry
a `manifest.json` with a non-empty `name`, and carry an `app/homestead.json`.
Every entry must sit at the top (`manifest.json`) or under `app/` or `data/`. A
present tray card must pass the same validation as
[app_card](#app_card). An egg that fails any check is rejected and no
application folder is created.

When the egg's `manifest.json` carries a valid manifest id, import remembers it
as the app's published id in the new local `manifest.json`, while the local
folder and `homestead.json` keep the fresh unique id. Exporting that app later
writes the published id as the egg manifest id, so publishing it updates the
same app URL.

The imported application's `app/homestead.json` names the new id, so a healthy
app's code and its folder agree. An unreadable contract is left untouched and
the app opens broken :-). The imported application's `createdAt` is the time of
import. Import returns the new application record.
