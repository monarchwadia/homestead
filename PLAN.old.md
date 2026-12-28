# Homestead plan

## How we work

Work in a steel-cable run: pick the thinnest end-to-end slice that proves the
whole path, then thicken it one small increment at a time. Every increment runs
the full loop: spec → red → code → green → review. Write only the spec for the
current increment; never write all the specs up front.

The agent captures the human's intent in the specs and the code. The specs
exist so that intent is preserved. The agent reviews the specs; the human does
not review specs.

Commit between steps. Do not stop between steps unless there is a real
decision point for the human.

Drift is the spec layer. Review each closure diff before accepting; never
accept a closure you have not read.

---

## Where we are

The **capability platform** is done: the registry, the `App` object, consent,
capture gated on a grant, the source picker, persistence, revoke, capability
declaration, the write capability, and the recording indicator. See the history
below.

Now we build the **media path**: the plumbing that lets a dumb app hand audio
and video to a harness over MCP, so the harness can drive a recorder and
annotator. Homestead stays pure plumbing — no model, no API key, no AI inside
it or inside an app. The harness does the thinking.

---

## The oracle flow

The target is a recorder + annotator: an app records screen and microphone,
stores the clip, and a harness inspects and edits it. The harness is any MCP
client (pi is the one we test with). Media never enters the harness's own model
context — the harness either projects it to images and text, or makes a
straight API call to a media-capable model ("the oracle") and reads the text
back.

```
app (dumb)                  Homestead main (plumbing)         harness / agent
  │ record A/V → storage          │                                │
  │                               │ ◀─ MCP: app_invoke(get_clip) ──┤
  │ ─── { mimeType, data } ──────▶│                                │
  │                               │ ── MCP: resource(blob) ───────▶│ (saved to a temp path)
  │                               │                                │── POST ──▶ OpenRouter/Gemini
  │                               │                                │◀─ transcript / edit JSON
  │ ◀── app_invoke(set_notes) ────┤ ◀─ MCP: app_invoke(set_notes) ─┤
```

Two facts from the spikes shape the plumbing:

- **Images are the only media a harness model reads directly.** A multiblock
  result — text plus several images — flows straight through. The app turns a
  video into timestamped keyframes and the harness's own model sees them.
- **Audio and video travel as opaque bytes.** The harness's model cannot read
  them, so the harness either makes the oracle call itself or hands the media
  to a tool that does. pi saves a non-image binary `resource` to a temp file and
  gives the agent its path, which is exactly what the oracle call needs. pi
  throws away an `audio` block, so Homestead sends A/V as a `resource`, not an
  `audio` block.

Homestead's job is to carry the bytes faithfully and to give the app a way to
record audio. It does not call a model.

### The oracle flow at a glance

- `app_invoke(get_clip, …)` returns `{ mimeType, data }`; Homestead routes it as
  a `resource` block with an extension-bearing URI, so pi writes
  `/tmp/pi-mcp-*.mp4` and the agent can read it.
- `app_invoke(get_frames, …)` returns `{ content: [text, image, image, …] }`;
  Homestead expands it to multiblock MCP content, and the harness's model sees
  every frame.
- The agent makes the oracle call (a straight HTTP request) and writes the
  result back with `app_invoke(set_notes, …)`. The clip is sent once; later
  questions work from the notes.

---

## Slices

Each slice runs the full loop: spec → red → code → green → review. We write
only the current increment's spec.

1. **MCP media plumbing.** Multiblock content, MIME-aware routing (image →
   `image`, audio/video → a `resource` blob with a real extension in the URI),
   audio/video file reads, and a longer invoke timeout for media actions. Red:
   unit.
2. **Audio capture plumbing.** A `capture.mic` capability, the frame's
   `allow="microphone"`, main gating `media` on the grant, and system-audio
   loopback on `capture.screen`. Red: unit plus integration.
3. **Large media.** MCP `resources/read` plus `resource_link`, so a clip too
   large to inline is pulled only when the harness wants it. Red: unit.
4. **Permission split (done).** `capture.audio.system` is its own grant rather
   than riding `capture.screen`, and `storage.persist` keeps a recorder's clips
   from being evicted.

Slice 1 and Slice 2 are the current work. Slice 3 waits until a clip outgrows
an inline payload.

---

## Slice 1 — increments (done)

Each increment ran spec → red → code → green → review → commit.

1. **Multiblock.** The MCP server expands a tool result shaped
   `{ content: [ … ] }` into several content blocks, and still serializes an
   ordinary array as one text block.
2. **MIME routing.** A tool result shaped `{ mimeType, data, uri? }` becomes an
   `image` block for `image/*` and a `resource` block (inline base64 `blob`)
   for anything else, with the URI carrying a real extension.
3. **Media file reads.** `read_app_file` returns audio and video as binary
   resources instead of reading them as UTF-8 text.
4. **Invoke timeout.** An app action that renders frames or reads a clip may
   take longer than five seconds, so the invoke timeout is thirty seconds.

## Slice 2 — increments (done)

1. **`capture.mic` capability.** Added to the registry and the catalog with a
   consent row.
2. **Microphone in the frame.** `allow="display-capture microphone"` on the app
   iframe, and main allows `media` only for the microphone and only when the app
   holds `capture.mic`; a camera request is always refused.
3. **System audio.** `capture.screen` also carries loopback system audio when
   the app asks for audio. A spike proved loopback works on Linux in Electron 45
   (the docs say Windows only); the single code path adds it only when the app
   requests audio, and a platform without loopback yields no track rather than
   an error.

---

## The capability platform (done)

### Security model

- Apps stay iframes. We accept the rare Chromium renderer-exploit risk.
- The control plane is Homestead main plus the launcher. The per-app wrapper is
  chrome and a relay, never an authority.
- Main enforces capabilities. A renderer cannot grant itself anything.
- The registry is the source of truth. It lives in main and persists in
  Homestead settings, never in an app's `app/` or `data/`.
- Consent is the launcher's. An app requests a capability; main raises a prompt
  in the launcher (reopening and focusing it if closed); the human grants. The
  grant IPC is sender-authenticated, so only the launcher can write the
  registry.
- Network is out of scope. Apps keep the open internet for now. Blocking web
  access is a separate effort; the WebRTC finding is recorded for that day.
- Capture is direct. The app frame calls `getDisplayMedia`; main decides whether
  (registry) and what (source), so the app never controls the source. The frame
  carries `allow="display-capture"` and `allow-same-origin`, and the shell's
  `frame-src app:` keeps it off `homestead://` so the app origin never equals
  the shell origin.
- Revocation is coarse. Revoke lives on the app's card in the launcher, and the
  app window's top bar has a shell-only settings button that opens/focuses the
  launcher on that app. Kill = revoke, then reload the app frame.
- One code path. No `useSystemPicker`, no per-OS branches, Homestead-drawn
  picker and indicator.

### Deliberately cut

- A permission scope enum. A grant is granted or not, and revocable.
- An app-callable navigation primitive. Main raises the launcher on capability
  requests; the top-bar settings button is shell chrome only.
- A live frame relay. The app gets a direct stream.
- A full settings page. V1 is a launcher prompt plus a revoke control on the
  app's card.
- A full red-team matrix. A short, high-signal battery.
- Network isolation. Apps keep the open internet in this phase.
- The `WebContentsView` split. Iframes stay.

---

## Spike — `getDisplayMedia` in sandboxed iframe (done)

Verified: the frame must have both `allow="display-capture"` and
`allow-same-origin`. Without `allow-same-origin` the origin is opaque and Chrome
rejects with `SecurityError: Invalid security origin`; without the `allow`
attribute it is rejected by permissions policy. With both, the handler sees
`securityOrigin: app://<id>/` and `frameUrl: app://<id>/index.html`. Finding in
`sandbox.drift.md#capture_iframe`.

---

## Spike — WebRTC (done)

Can WebRTC be blocked for an app, and by what means? Candidates:
`setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`,
`setWebRTCUDPPortRange`, a main-world patch of `RTCPeerConnection` via
`registerPreloadScript` / `executeInMainWorld`, permission handlers, CSP, and
any Chromium disable flag. The probe is an app-like sandboxed frame that
constructs an `RTCPeerConnection` on its first line, gathers ICE candidates
(a server-reflexive candidate proves network reach), and repeats from a
`Worker`. The result is one Drift section: blocked, limited, or no effect, and
the recommendation. Time-box: one sitting.

Result: WebRTC *can* be blocked. `setWebRTCIPHandlingPolicy('disable_non_proxied_udp')`
is webContents-wide and prevents every ICE candidate; the main-world patch is
not sufficient because it does not reach sub-frames. But network isolation is
out of scope, so we do not apply it now. The finding is recorded in
`sandbox.drift.md#webrtc` for when network isolation is revisited.

---

## Spike — harness media handling (done)

Ran a mock MCP server against pi with a vision model. Result: text and images
pass through, including a multiblock result; `audio` becomes a text placeholder;
a non-image binary `resource` is saved to a temp file and the agent gets the
path; `resource_link` names the read tool; text over 20 KB is truncated. This is
why Slice 1 routes A/V as `resource` and keeps multiblock.

## Spike — display-audio loopback (done)

A standalone Electron 45 probe on Linux called `getDisplayMedia({ video: true,
 audio: true })` with a handler that answered `{ video, audio: "loopback" }`. It
resolved with one video track and one audio track labeled "System audio", so
loopback works here even though the docs say Windows only. Slice 2 adds it on a
audio request with no OS branch.

---

## Capability platform slices (done)

1. **Registry as data.** `app → capabilities`, lookup, default-deny, strict
   capability allowlist.
2. **`App` object.** Session, window(s), grants, state, error, and debug;
   replace the title-based window lookup.
3. **Consent round-trip.** `requestCapability` → launcher prompt (reopening and
   focusing the launcher if closed) → registry; sender-authenticated grant.
4. **Capture, default-deny.** `allow="display-capture"` and `allow-same-origin`
   on the app iframe; the shell's `frame-src app:` keeps the frame off
   `homestead://`.
5. **Capture, grant.** Main auto-selects the primary screen.
6. **Trusted source picker.** Homestead-drawn; no `useSystemPicker`.
7. **Persist, revoke, reload-kill.** Grants persist; revoke on the app's card;
   shell-only settings button in the app window's top bar.
8. **Capability declaration.** `homestead.json` may request capabilities;
   declaration is not a grant.
9. **Write capability.** A save dialog; the app never supplies the path.
10. **Recording indicator.** App-blind, shell-drawn indicator while capture is
    active.

---

## Testing

A spike gathers knowledge and is thrown away. A test proves the feature behaves
as designed, and it is written fresh for the feature.

Two tiers:

- **Unit** (`node:test`, no Electron): policy and data — registry lookups,
  default-deny, the capability allowlist, the sender-authorization predicate,
  grant lifecycle, "declaration is not a grant", MCP content shaping, and media
  file reads.
- **Integration** (real Electron): behaviour that depends on Chromium — capture
  denied without a grant, capture works with one, the app frame cannot load
  `homestead://`, a forged sender cannot grant, revoke kills the stream, the app
  cannot supply a write path, the indicator cannot be removed, and microphone
  capture gated on `capture.mic`.

Every deny test is paired with a positive control, so a broken app is not
mistaken for a secure one. The integration harness boots the real wiring, runs
the attack cases, and prints one JSON result for the `node:test` wrapper to
assert. It runs once on Linux CI under `xvfb`, with hidden windows and
test-controlled handlers so no OS prompt appears. `npm test` stays fast;
`npm run test:integration` runs the real-app battery separately.

A small config test reads the shell's iframe and asserts the load-bearing
attributes: `allow="display-capture"`, `allow-same-origin`, and
`allow="microphone"` present; `allow-top-navigation` absent.

Write the test first: watch it fail, then implement until it passes.

## Guards

- `node:test`; no new dependencies.
- Strict input validation; reject anything that is not exactly right.
- App file writes require the app to be open.
- Homestead stays pure plumbing: no model, no API key, no AI in it or in an app.
- Commit between increments; record human feedback in `.feedbacks/`.
- Drift is the spec layer; review each closure diff before accepting it.

---

## Current

The capability platform is complete. Slice 1 (MCP media plumbing), Slice 2
(audio capture plumbing), and Slice 4 (permission split) are done: the MCP
server carries multiblock image and binary-resource content, `read_app_file`
returns audio and video as resources, an app action may take thirty seconds, and
an app may record the microphone and system audio under separate grants and keep
its clips with `storage.persist`. Slice 3 (large media) waits until a clip
outgrows an inline payload. Egress is the known unenforced gap: capture consent
is not sharing consent, and nothing stops an app or the agent from sending a
clip off the machine until network isolation is in scope. The WebRTC finding
stays in `sandbox.drift.md#webrtc`.
