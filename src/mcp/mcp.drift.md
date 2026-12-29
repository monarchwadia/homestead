# mcp

The Homestead MCP server lets an LLM agent read and modify the contents of an
existing application. It is the only interface an agent has to Homestead.

## server

Homestead hosts a single MCP server inside its main process and exposes it to
agents over loopback HTTP. The server is rooted at Homestead's applications
folder and can reach no other part of the filesystem. Every tool names its
target application by the `app` id.

The host binds to `127.0.0.1` on a stable port. It does not fall back to a
different port when the port is taken; it reports the failure so the user can
choose another port. The endpoint URL Homestead shows is the address the server
actually bound.

The agent can list and read applications, and can write files inside an existing
application. It can never create, delete, open, or close an application. Those
actions stay with the human, as [human_control](../../main.drift.md#human_control)
requires.

All paths are relative to the application's `app/` folder. The server rejects an
absolute path, a `..` segment, and a symlink that resolves outside the `app/`
folder. Read tools are marked read-only and write tools are marked destructive.

## content_blocks

A tool result becomes one or more MCP content blocks. A result shaped
`{ content: [ … ] }` is an explicit multiblock: Homestead returns each entry in
order as its own block, so one call can return text and several images. Every
entry uses the same shaping as a single result. Any other value is a single
block. A plain array without the `content` key stays a single text block,
because list tools return arrays and an array must never be mistaken for a
multiblock.

A media object is `{ mimeType, data, uri? }`. An `image/*` media object becomes
an image block. Any other media object becomes a resource block: its `blob` is
the base64 data, its `mimeType` is carried, and its `uri` is the caller's, or a
derived `homestead://media/attachment.<ext>` when none is given, so a reader
that names a saved file from the URI keeps a real extension.

## port_setting

The MCP port defaults to 4323. The user can choose another port under an
advanced option, and Homestead persists that choice in its own data folder.
Saving a port restarts the server on that port at once. A connected agent does
not delay the restart: the server drops its live connections when it stops, so
the new server can bind the same port again.

## agent_status

Homestead reports whether its MCP server is bound to its port as one of four
states: `attaching` while a bind is in flight, `attached` once the server is
listening, `errored` when the bind failed, and `unattached` when it is neither
attaching nor bound. While a bind is in flight the reported port is the one
being attempted, so the human can see the target even before it binds. The state is the server's port, not an agent: MCP here is
per-request, so Homestead cannot tell whether an agent is still listening. The
[Connect helper](../splash/splash.drift.md#connection) shows this state as a
live indicator.

## list_apps

`list_apps` returns every application as
`{ id, name, createdAt, broken, archived, card }`, sorted by name. It reads
`manifest.json`, and ignores any folder without a valid `manifest.json`. `card`
carries the app's resolved tray card.

## read_app_file

`read_app_file` returns the contents of one text file inside an application's
`app/` folder, or one media file as a block: an image as an image block, and
any other audio or video file as a binary resource with a URI that carries its
extension. An optional offset and limit select a line range. A missing file is
an error, not an empty result.

## list_app_files

`list_app_files` lists the files inside an application's `app/` folder, either
one directory or a glob pattern. It returns paths relative to the `app/` folder.

## search_app_files

`search_app_files` returns the lines that match a query across an application's
`app/` files, each with its path relative to the `app/` folder and its line
number. An optional glob narrows the files searched.

## write_app_file

`write_app_file` creates or overwrites one text file inside an application's
`app/` folder. It creates missing parent folders and writes atomically, so a
reader never sees a half-written file. The application must be open; a write to
a closed application is an error.

## edit_app_file

`edit_app_file` replaces one exact span of text in an existing `app/` file. It
fails without writing when the old text is absent or appears more than once, so
the same edit can never land in the wrong place. It writes atomically, so a
reader never sees a half-written file. The application must be open; an edit to a
closed application is an error.

## skill

`CALL_ME_FIRST_homestead_mcp_skill` returns Homestead's agent guide. The server's
initialize response tells the agent to call it first, before any other tool.
The guide names the leaf sections it describes, following
[how_we_link](../../main.drift.md#how_we_link).

## docs

`homestead_docs` returns Homestead's own documentation: a description of every
screen, so the agent can reason about what the user sees. The documentation
follows [launch_menu](../splash/splash.drift.md#launch_menu),
[account_control](../splash/splash.drift.md#account_control),
[account_access](../../manage-account/manage-account.drift.md#account_access),
[edit_app](../../manage-apps/manage-apps.drift.md#edit_app),
[app_links](../../main.drift.md#app_links),
[publish_sheet](../splash/splash.drift.md#publish_sheet),
[published_apps](../splash/splash.drift.md#published_apps),
[published_permissions](../splash/splash.drift.md#published_permissions),
[main_window](../../main.drift.md#main_window),
[confirmation](../sandbox/sandbox.drift.md#confirmation), and
[broken](../store/store.drift.md#broken), so a screen change surfaces the docs.
It names the sections it describes, following
[how_we_link](../../main.drift.md#how_we_link).

## app_describe

`app_describe` returns one app's `app/homestead.json`: the action registry, the
prose each action carries for the agent, and the app's `card`. A broken app
returns the reason instead.

## set_app_card

`set_app_card` sets an app's tray card: `title`, `emoji`, `textColor`,
`bgColor`, and `borderColor`. It validates with the same rules as the human
editor and fails without writing on invalid input. It works whether the app is
open or closed, because the card is Homestead's own metadata, not the app's
files.

## app_invoke

`app_invoke` calls one action on one open app. It names the app and the action,
passes the input, and waits for the action's result. Invoking an app that is not
open is an error. An action may take longer than a trivial command — rendering
video frames or reading a clip — so the wait is generous rather than a few
seconds; it still fails when the app stops answering.

## app_read_state

`app_read_state` reads one key from an app's state, through the running app. It
works only while the app is open; a closed app is an error.

## app_eval

`app_eval` runs one snippet of JavaScript inside an open application and returns
its result. It evaluates in the application's own frame, not Homestead's shell,
so the snippet sees the app's globals, DOM, and saved state. The application
must be open; evaluating a closed application is an error, like
[write_app_file](#write_app_file).

The snippet runs as the app, so it can change the app's page; the tool is marked
destructive. A snippet that throws is returned as an error. A result that cannot
be serialized is returned as its string form, so a DOM node or a function still
comes back readable.

## app_debug

`app_debug` returns the recent debug stream of an open application: console
messages, uncaught errors, log entries, and failed or error network responses,
newest last. An optional `limit` caps how many entries come back. The
application must be open; reading a closed application is an error. The stream
is bounded and clears when the window closes, as
[debug_capture](../sandbox/sandbox.drift.md#debug_capture) describes.

## reload_app

`reload_app` asks Homestead to reload the application's window so the user sees
the current files. It changes no files itself.

## screenshot_app

`screenshot_app` returns an image of the application as currently rendered in its
window, so the agent can check its work. It changes nothing.
