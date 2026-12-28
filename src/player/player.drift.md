# player

The player is the parent-side library that wraps one application frame. Desktop
and web both use it. It owns the iframe rules and the message protocol; the host
supplies storage, confirmation, capability requests, file saves, and error
reporting. The player never decides whether a capability is granted and never
stores anything itself.

## player_contract

`createPlayer(iframe, { host, app, appOrigin })` returns a player for one app.
`app` is `{ id, name }`. `appOrigin` is the origin the app must load from.
When the caller passes `allowSameOrigin: false`, the sandbox omits
`allow-same-origin`, so the app has an opaque origin, and the handshake is posted
with `"*"` while the player still requires the message source to be its frame.

The player owns the frame's security boundary. It sets the frame's sandbox
before it navigates and never lets the caller supply the sandbox. On load it
calls `host.getState()` and `host.getCapabilities()`, then connects a dedicated
`MessagePort` by posting `{ type: "homestead:port", protocol: 1, state,
capabilities, app }` to the app origin and transferring one port. It never posts
with `"*"`. If either host call rejects, it calls `host.onError` with the reason
and does not connect.

`invoke(action, input)` sends an action to the app and resolves with its result.
A call before the port is connected rejects with an error. `notifyCapability(
name, state)` sends a capability change once connected and does nothing before.

`destroy()` closes the port, rejects pending invokes with an error, and disposes
the frame listeners, so messages on the old port are ignored. A later `load(url)`
on the same player starts a fresh handshake.

The player refuses a frame that already had a page before the player took it
over: an empty `src` or `about:blank` is accepted, anything else is refused. A
`load` URL whose origin differs from `appOrigin` is also refused, and the frame
is left unchanged.

## player_messages

The app and the player speak one versioned protocol on the dedicated port. Every
message is an object with a `type`. The parent ignores messages that are null,
not objects, or carry an unknown type, and it never throws into the message
handler.

The app sends:

- `{ type: "state:set", key, value }` — the player calls `host.setState(key,
  value)`.
- `{ type: "confirm", id, title, content }` — the player calls `host.confirm(
  title, content)` and replies `{ type: "confirm-result", id, ok, error? }`.
- `{ type: "capability", id, name }` — the player calls `host.requestCapability(
  name)` and replies `{ type: "capability-result", id, state }`, or `{ type:
  "capability-result", id, error }` when the request fails.
- `{ type: "save", id, name, mimeType, data }` — the player calls
  `host.saveFile(name, mimeType, data)` and replies `{ type: "save-result", id,
  ok: true, value }`, or `{ type: "save-result", id, ok: false, error }` when it
  fails.
- `{ type: "error", message }` — the player calls `host.onError(message)`.
- `{ type: "result", id, ok, value?, error? }` — the reply to an `invoke`. An
  `ok` reply resolves the matching invoke with `value`; a failure rejects it
  with `error`, defaulting to `"The action failed."`. A result for an unknown id
  is ignored.

The player sends:

- `{ type: "invoke", id, action, input }` — a new id for each call, so several
  invokes can be in flight at once and replies match their own call.
- `{ type: "capability-changed", name, state }` — from `notifyCapability`.

The player replies to a failing `host.confirm` with `{ ok: false, error }` where
the error is the thrown message, and never lets the rejection escape.
