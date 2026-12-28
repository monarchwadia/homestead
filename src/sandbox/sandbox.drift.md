# sandbox

## local_isolation

Each application runs in its own content window. It is embedded in an iframe
with a restricted sandbox and no same-origin access, it has no Node or Electron
access, and it uses its own session separate from Homestead's own interface.

The point is simple: code inside an application stays inside its sandbox and
cannot modify or run anything outside it. Reading is allowed. It cannot reach
another origin: its content policy allows only its own origin, so scripts,
styles, images, fetch and WebSocket to any other origin are blocked. See
[app_content_policy](#app_content_policy). WebRTC is closed by the window policy
in [webrtc](#webrtc). This is a lightweight first pass; isolation will be
tightened over time.

## app_content_policy

Every document served from `app://` carries a Content-Security-Policy response
header:

`default-src 'self'; script-src 'self' homestead://sdk/; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; form-action 'self'; base-uri 'self'; object-src 'none'; worker-src 'none'; frame-src 'none'`

The header is the authority: a policy in the app's own markup can only make it
stricter. A script, style, image, fetch, or WebSocket to another origin is
blocked by the browser. Inline scripts are allowed only when their exact
content matches a SHA-256 hash computed from the served HTML file, so existing
inline app scripts keep working and newly injected inline scripts do not. CRLF
line endings are normalised before hashing, so a Windows file keeps the same
hash. Homestead's `homestead://sdk/` stays allowed. Forms can only submit to the
app's own origin, a `<base>` element cannot point elsewhere, plugins and objects
are blocked, and the frame's sandbox does not allow popups, so an app cannot open
another window to pass data out. `worker-src 'none'` stops app workers, and
`frame-src 'none'` stops the app loading another document in a child frame.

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

While an application's window is open, Homestead listens to that window and
collects a debug stream: console messages, uncaught errors, page-load failures,
and failed or error network responses. The stream is bounded, newest last, and
discarded when the window closes. Capturing changes nothing about the app.

## app_bridge

Homestead wraps the app frame in an invisible shell. The shell uses the shared
player library to hold a `MessagePort` to the frame and relay the frame's calls
and Homestead's results between the frame and the main process — actions,
confirmations, file saves, and capability requests alike. The frame registers an
action handler; Homestead forwards a call to it and returns its result.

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

## webrtc

WebRTC is the one network path that neither `webRequest` nor a document CSP
governs. An app that can open an `RTCPeerConnection` can exfiltrate over a data
channel even when every network request is blocked, so the capability platform
must close it.

Measured against Electron 45.6.1, from an app-like frame under deny-all
permissions:

- Baseline: the top frame and `file:`, `blob:`, and `data:` sub-frames all
  construct an `RTCPeerConnection` and gather a host and a server-reflexive
  ICE candidate. Full network reach.
- `webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')` yields no
  ICE candidates in the top frame or any sub-frame, with no proxy configured.
- `webContents.setWebRTCUDPPortRange` does not block; a server-reflexive
  candidate still appears.
- A CSP of `connect-src 'none'` does not block WebRTC.
- `session.registerPreloadScript({ type: 'frame', matchOriginAsFallback: true })`
  with `contextBridge.executeInMainWorld` neutralizes `RTCPeerConnection` in
  the top frame and runs before the page's own scripts. It does not reach
  sub-frames: a `file:`, `blob:`, or `data:` child still constructs one.
- Dedicated and shared workers do not expose `RTCPeerConnection` in Electron 45.

Posture: applied. Every app window calls
`webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`, which is
webContents-wide and covers the app's sub-frames. Pin it to this Electron
version and keep the regression test asserting an app frame gathers no ICE
candidates. Residual: behind a UDP-capable proxy, WebRTC could still reach a
peer; with no proxy, it cannot. The web player also neutralises
`RTCPeerConnection` in the app frame before app scripts run.

## capture_iframe

`getDisplayMedia` only works from an app frame that is allowed by permissions
policy and has a real (non-opaque) origin. Measured with the real
`homestead://shell` → `app://<id>` setup on Electron 45.6.1:

- Sandbox without `allow-same-origin`, no `allow` attribute: rejected with
  `NotAllowedError` ("disallowed by permissions policy"). The display-media
  handler is never called.
- `allow="display-capture"` but still no `allow-same-origin`: rejected with
  `SecurityError: Invalid security origin`. The handler is never called.
- `allow-same-origin` but no `allow` attribute: rejected by permissions policy.
- `allow-same-origin` plus `allow="display-capture"`: works. The handler sees
  `securityOrigin: "app://<id>/"` and `frameUrl: "app://<id>/index.html"`, and the
  frame receives a stream.

So the app iframe keeps its other sandbox restrictions but adds
`allow-same-origin`, and the shell sets `allow="display-capture; microphone"` on
it; main still answers each request from the registry. The app now has a real
origin (`app://<id>`), not an opaque one, so it can use storage in its own
session.

`allow-same-origin` with `allow-scripts` is only safe while the app origin
differs from the shell origin. It does: `app://<id>` versus `homestead://shell`.
To keep it that way, the app frame must never load a `homestead://` document.
The shell's CSP `frame-src app:` does that: the frame may navigate only to
`app:` URLs, so a `homestead:` or `https:` navigation fails to an error page.
Otherwise a same-origin child could reach the shell and strip its own sandbox.

The app id for the registry comes from `request.securityOrigin` or
`request.frame.url`.

## permission_answers

Main answers Chromium's permission requests from the registry. A
`display-capture` request is allowed only while the app holds `capture.screen`.
A `media` request is allowed only for the microphone, and only while the app
holds `capture.mic`; a camera request is never allowed, because no capability
grants one. A `persistent-storage` request is allowed only while the app holds
`storage.persist`, so a recorder's clips are not evicted under storage pressure.
Every other permission is denied. The request handler and the check handler
share one rule, so there is a single code path.

## capability_registry

The registry is the source of truth for which app may use which capability. It
is plain data in main: a map from app id to the set of capabilities that app has
been granted. It starts empty, so every capability is denied until a grant is
recorded.

Only known capabilities can be granted. A name outside the allowlist is rejected
and the registry is unchanged. An app id must be lowercase letters, digits, and
dashes, start with a letter or a digit, and be at most 64 characters. A grant is
idempotent. A revoke records a permanent denial, whether or not a grant came
first. An invalid app id or capability is rejected and leaves the registry
unchanged.

Main owns the live instance. Grants persist in `capabilities.json` under
Homestead's user data: the file is read at boot and written after every grant
or revoke. Unknown capabilities, unsafe app ids, and malformed entries are
ignored, so a corrupt file denies everything rather than granting anything.

Grants are machine-local. `capabilities.json` sits beside the app folders, never
inside one, so an `.egg` never carries a grant. Importing an app starts it with
no grants, even if its id matches an earlier install.

An allow-once grant is temporary: it lives in memory for the app window and is
never written to the file, so closing the window removes it.

A revoke is the launcher's. Only its web contents can change the registry. A
revoke removes the grant and writes the file. If the app is capturing, its
window reloads, which ends the capture. Otherwise the app receives a live
capability change. A reset clears the grant and the denial the same way.

## capability_catalog

Each capability has a human label, a one-line consequence, and an icon. The
permissions surface lists the union of what the app declares, what it has been
granted, and what it has been denied, so revoking a capability leaves the row
visible with its switch off. A row that is granted but no longer declared is
marked as such.

Homestead ships `capture.screen`, which shares the screen, `capture.mic`, which
hears the microphone while the app records, `capture.audio.system`, which hears
everything the machine plays, `storage.persist`, which keeps the app's saved
clips from being evicted under storage pressure, and `connect`, which loads
declared websites. They are separate grants: a human can allow the screen and
refuse the microphone or the system audio.

## connect_declaration

An app declares the websites it connects to with `"connect": ["https://..."]`
in `homestead.json`. Each entry must be an exact `https` origin: no wildcard,
path, query, fragment, credentials, or non-https scheme. Duplicates collapse and
malformed entries are ignored. The declaration is a request, not a grant.

## connect_policy

While an app holds `connect`, its content policy adds the declared origins to
the script, style, font, image, media, and connection directives; it does not
weaken any other directive. Without the grant, or without a declaration, the
policy stays self-only. Embeds never hold `connect`, so their external origins
remain blocked. Inline event handlers and `eval` stay blocked regardless.

## permission_categories

Permissions are grouped for nontechnical users by what the app does, not by
browser internals. The categories are "See & hear" (screen, microphone, system
audio), "Keep data" (persisted files), "Connect" (websites the app loads from or
sends to, named by the prompt), and "Run on your computer" (future backend
scripts). The user sees these labels, never CSP, CDN, origin, or cross-origin
terms. The "Connect" prompt names each site and warns that missing sites may
break the app and that those sites see the app was opened.

## capability_declaration

An application may list the capabilities it needs in its `homestead.json`:
`"capabilities": ["capture.screen"]`. The list is a request in the contract, not
a grant. Unknown names are ignored. Declaring a capability does not make it
available; the app must still ask at runtime and the human must grant it.
`app_describe` returns the contract, so the agent and the human can see the
declared intent.

## write_file

An app saves a file through the SDK. It supplies the bytes and a suggested
name, never a path. Main shows a save dialog on the trusted surface, and the
human chooses where the file goes; cancel writes nothing. The suggested name is
reduced to a basename and stripped of control characters, so it can only seed
the dialog, never escape it. The app frame has no `allow-downloads`, so the
dialog is the only way to write a file.

## recording_indicator

While an app is capturing, the shell shows a red Recording badge in the app
window's top bar. The badge is drawn by the shell, not the app, so the app
cannot remove or hide it. It turns on when a capture source is chosen and clears
when the window reloads or closes. A stream the app stops without reloading
leaves the badge on until the next reload; a false positive is safer than a
hidden recording.

## capability_consent

An app asks for a capability through the SDK. Main checks the registry: a
capability that is already granted returns approved at once, and one that is
permanently denied returns permanently-denied at once. Otherwise main raises a
prompt in the launcher, naming the app and what it wants to do, with Allow once,
Always allow, Deny once, and Never allow; the launcher reopens and focuses if it
was closed. For `connect`, the prompt also lists the declared website origins and
warns that missing sites may break the app and that those sites see the app was
opened.

Only the launcher can answer the prompt. Always allow grants the capability and
returns approved. Allow once grants it for the app window and returns approved.
Deny once returns denied without recording anything, so the app may ask again.
The prompt cannot be dismissed with Escape or by clicking outside; the human
must pick one of the four choices. Never allow records a permanent denial and
returns permanently-denied. An answer from any other sender, an unknown decision,
or an unknown request id is ignored, and the prompt stays open.

Only the launcher's own web contents can answer. A result from any other sender
is ignored, so an app or a compromised wrapper cannot grant itself. An allow
records the grant in the registry; a deny, or the launcher closing, leaves it
ungranted. Prompts are shown one at a time.

## capture_source

When a granted app starts capture, Homestead asks which screen or window to
share. Main lists the sources with thumbnails, the launcher shows them as a
modal, and the human picks one or cancels. Only the launcher's own web contents
can answer; a result from any other sender is ignored. Cancel, or the launcher
closing, returns no source and the capture fails with an abort. An app should
treat that abort as a cancellation, not an error. The chosen source is what the
app receives.

When the app also asks for audio and holds `capture.audio.system`, Homestead
sends loopback system audio alongside the screen. Without that grant the stream
still carries the picture, with no audio track. System audio does not ride the
`capture.screen` grant, because seeing a screen and hearing everyone the machine
plays are different risks. A platform without loopback audio also yields a
stream with no audio track rather than an error, so there is one code path.
