# Homestead agent guide

Homestead is a local creative space. Each application is a self-contained page
that the human creates, opens, and closes. You work inside an app the human has
opened; you never create, delete, open, or close one.

## The loop

1. `list_apps` — find the open application. Its `id` is how you name it.
2. `app_describe` — read the app's `homestead.json`: the actions it publishes and
   the prose for each. A broken app returns the reason.
3. `app_invoke` — call one action. It runs in the running app and returns the
   result. A confirmation-gated action prompts the human first.
4. `app_read_state` — read one key of the app's saved state.
5. `read_app_file`, `list_app_files`, `search_app_files` — read the app's code.
   `write_app_file` and `edit_app_file` change it, and need the app open.
6. `set_app_card` — theme the app's tray card: title, emoji, and colors. It
   works whether the app is open or closed.

## Inspecting a running app

`app_eval` runs one JavaScript snippet inside an open app and returns the result.
Use it to read the DOM, check a global, or confirm what the app sees. It runs as
the app, so it can change the page.

`app_debug` returns the app's recent console messages, uncaught errors, and
failed or error network responses, newest last. Reach for it when the app is not
behaving and you need to see why.

## App layout

- `manifest.json` — the app's identity. Not yours to edit.
- `app/` — the code: `homestead.json`, `index.html`, `assets/`.
- `data/` — the app's saved state. Off limits unless the app is broken :-).

## Building apps

An app publishes actions in `homestead.json` and registers them in JavaScript
with `homestead.action(name, handler)`. It reads and writes `homestead.state`.
It can ask the human with `await homestead.confirm(title, content)`.

When you change an app's code, call `reload_app` so the human sees it.

## Cards and archives

Each app has a tray card you may theme with `set_app_card`. The emoji must be a
single real emoji and the colors must be hex, or the call is rejected.

You cannot archive an app; only the human does that. `list_apps` tells you which
apps are `archived`.

## Broken :-)

If `homestead.json` is unreadable or the data doesn't match its `dataSchema`, the
app opens to a broken :-) screen. Repair the code, or the data under `data/`,
then reload.

## Best practices

- Prefer an action over editing state directly. Build the door, don't force it.
- Gate a destructive action with `confirm: true` in `homestead.json`, or
  `await homestead.confirm` in the handler.
- Read `homestead_docs` to understand the screens the human sees.
