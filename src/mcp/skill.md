# Homestead agent guide

Homestead is a local creative space. Each application is a self-contained page
that the human creates, opens, and closes. You work inside an app the human has
opened; you never create, delete, open, or close one.

## The loop

1. `list_apps` — find the open application. Its `id` is how you name it.
2. `app_describe` — read the app's `homestead.json`: the actions it publishes,
   the capabilities it declares, and the prose for each. A broken app returns
   the reason.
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

## Inspecting media

An app can hand you images, audio, and video. A single call may return several
blocks at once: text, then images, then a file. In this guide "media" means a
result shaped `{ mimeType, data, uri? }`, where `data` is base64.

- Images arrive as image blocks. Ask an app for a frame at a timestamp and its
  action can return the frame, so your own model sees it.
- Audio and video arrive as a binary resource with a `uri`. Your harness saves
  the bytes (pi writes them to a temp file and gives you the path), so you can
  read the clip or send it to a media model yourself. Homestead never calls a
  model; it only carries the bytes.
- One call can return text and several images together — for example a caption
  plus keyframes — and each block arrives in order.

An app action may take longer when it renders frames or reads a clip; Homestead
waits for it. Reading a media file from the app's code folder with
`read_app_file` returns the same kind of block, so `clip.mp4` comes back as a
resource, not as text.

Spec: `mcp.drift.md#content_blocks`, `mcp.drift.md#read_app_file`.

## App layout

- `manifest.json` — the app's identity. Not yours to edit.
- `app/` — the code: `homestead.json`, `index.html`, `assets/`.
- `data/` — the app's saved state. Off limits unless the app is broken :-).

`homestead.json` may also carry a short plain-text `description`. It appears in
the app list and screens as context, not as a security warning. Declare only
capabilities the app actually needs: every declared capability adds a preflight
prompt before the app opens, and any declaration blocks the app in embeds.

## Building apps

An app publishes actions in `homestead.json` and registers them in JavaScript
with `homestead.action(name, handler)`. It reads and writes `homestead.state`.
It can ask the human with `await homestead.confirm(title, content)`.

When you change an app's code, call `reload_app` so the human sees it.

## Capabilities

An app declares the capabilities it needs in `homestead.json`:

```json
"capabilities": ["capture.screen"]
```

A declaration is a request, not a grant. An app with declared capabilities shows
a preflight prompt before loading; the human chooses Allow once (temporary for
this app window), Always allow (saved), Deny once (not recorded), or Never allow
(permanent). The prompt cannot be dismissed. An app can never grant itself, and
grants are machine-local: they are not carried by an `.egg`, and an imported app
starts with none.

```js
const state = await homestead.requestCapability("capture.screen");
// "approved" | "denied" | "permanently-denied"
```

The states:

- `waiting` — the prompt is open. `homestead.capability(name)` reports it while
  the request is in flight.
- `approved` — allowed for this window or saved on this machine.
- `denied` — the human chose deny once. The app may ask again later.
- `permanently-denied` — the human chose Never allow, or disabled it in
  Permissions. Do not re-prompt or redirect. Point the human at Permissions
  (the key button in the app bar).

For external origins, declare `"connect": ["https://example.com"]` in
`homestead.json` (exact HTTPS origins; no paths, queries, wildcards, or
credentials). The human grants it like any other capability; while granted,
those origins are added to the app policy. Embeds block apps that declare any
capability, so provide a full-page fallback. On the website, signed-in grants
are saved to the account; signed-out visitors may allow a capability for the
visit only, with an explicit explanation that it is not saved or enforced like
an account grant.

Helpers:

- `homestead.capability(name)` — the current state.
- `homestead.capabilities()` — the known capability names.
- `homestead.onCapabilityChange(({ name, state }) => {})` — fires when the human
  changes a permission.

Capturing the screen:

```js
const state = await homestead.requestCapability("capture.screen");
if (state !== "approved") return;
const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
```

Asking for `audio: true` adds system audio to the same stream, but only if the
app also holds `capture.audio.system`; ask for it like any other capability.
Without it the stream still carries the picture, with no audio track.

The human picks the screen or window in a launcher picker. Cancelling that picker
rejects `getDisplayMedia` with an abort; treat it as a cancellation, not an
error.

Recording the microphone is a separate grant:

```js
const state = await homestead.requestCapability("capture.mic");
if (state !== "approved") return;
const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
```

A camera request is always refused; Homestead grants no camera.

An app that stores large files can request `storage.persist`, so the browser
does not evict its saved recordings under storage pressure.

Saving a file:

```js
const result = await homestead.saveFile("short.webm", "video/webm", bytes);
// { canceled, filePath }
```

`bytes` is an `ArrayBuffer` or `Uint8Array`. The human chooses the path; the app
never supplies one.

Spec: `sandbox.drift.md#capability_registry`, `#capability_consent`,
`#capture_source`, `#write_file`.

## Publishing and the website

The human publishes from the desktop card or the website upload form. A desktop
publish updates the same remote app URL when it has published before. Full-page
play is `/a/<id>`; embeds are `/embed/<id>`. If the app declares any capability,
point the human to the full page instead of an embed.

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
- Declare every capability you use, and request only what you declared.
- On `permanently-denied`, stop asking and send the human to Permissions.
- Read `homestead_docs` to understand the screens the human sees.
