# sandbox

## local_isolation

Each application runs in its own content window. It is embedded in an iframe
with a restricted sandbox and no same-origin access, it has no Node or Electron
access, and it uses its own session separate from Homestead's own interface.

The point is simple: code inside an application stays inside its sandbox and
cannot modify or run anything outside it. Reading is allowed. This is a
lightweight first pass; isolation will be tightened over time.

## content_protocol

The `app://<id>/<path>` protocol serves files from one application's `app/`
folder, and the `homestead://<area>/<path>` protocol serves Homestead's own
interface files. Both reject any path that escapes its base folder. Homestead
registers the protocols once per session, so reopening an application does not
fail.

A text file is served as UTF-8, so non-ASCII app content — an emoji, an accent,
a punctuation dash — renders as written instead of as mojibake. A file that is
not a text type keeps its own content type.

## devtools

The human can open the developer tools for one application from its window: a
`{ }` control in the bar toggles them for that window's own content, so the
human can read the app's console, network, and DOM. It works in a packaged
build, not only in development.

## debug_capture

While an application's window is open, Homestead attaches to that window's
content and collects a debug stream: console messages, uncaught errors, log
entries, and failed or error network responses. The stream is bounded, newest
last, and discarded when the window closes. Capturing changes nothing about the
app.

## app_bridge

Homestead wraps the app frame in an invisible shell. The shell holds a
`MessagePort` to the frame and relays action calls and results between the frame
and Homestead's main process. The frame registers an action handler; Homestead
forwards a call to it and returns its result.

## app_actions

An app declares its actions in `homestead.json`. The SDK exposes
`homestead.action(name, handler)`, and the app registers a handler for each
declared action. Homestead forwards a call only to a name the app registered; an
unknown name is an error.

## action_input

`homestead.json` may declare an `input` schema for an action. Homestead checks
the input against that schema before it dispatches the action; an input that
does not match is an error and the handler does not run.

## app_state

The SDK exposes `homestead.state.get(key)` and `homestead.state.set(key, value)`.
An app's state carries over between runs. Homestead gives the frame the saved
state when the frame starts, and it saves a change to `data/state.json`.

## app_identity

`homestead.app.id` and `homestead.app.name` name the running app, so an app does
not parse the URL to learn its own identity.

## app_ready

`homestead.onReady(callback)` runs the callback after the frame has its port and
its saved state, so an app can render from state on first paint. If the frame is
already ready when the app registers, the callback runs at once.

## app_close

`homestead.onClose(callback)` registers a callback that runs when the app's
frame is about to go away, so the app can clean up.

## app_errors

`homestead.error(error)` reports an error to Homestead, so the agent and the user
can see it. An uncaught error in the app is reported the same way. Homestead
keeps the last error per app, and `app_describe` returns it.

## confirmation

Homestead draws every confirmation dialog in the shell around the app frame,
never inside the sandbox. `homestead.confirm(title, content)` returns a promise
that settles when the human answers. The dialog offers OK and Cancel only.

An action declared confirmation-gated in `homestead.json` prompts before
Homestead dispatches it. An action's handler may also await `homestead.confirm`.

Only one dialog is open at a time. A confirmation request that arrives while a
dialog is open fails immediately instead of queueing.
