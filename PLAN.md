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

Phases 0 and 1 are done. `src/` is TypeScript, and the app partner cable is in
place: the bridge and action registry, the store layout, state, confirmation,
the broken :-) screen, the skill and docs, and the self-documenting screens.
The specs live in Drift.

Now we build the **capability platform**: the machinery that lets a sandboxed
app request a dangerous capability, a human grant it, and Homestead enforce it.
This is framework work. The Shorts tool is an app that will sit on top of it,
and it is not part of this plan.

---

## The capability platform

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

## Slices

Each slice runs the full loop: spec → red → code → green → review. We write
only the current slice's spec.

1. **Registry as data.** `app → capabilities`, lookup, default-deny, strict
   capability allowlist. Red: unit.
2. **`App` object.** Session, window(s), grants, state, error, and debug;
   replace the title-based window lookup. Red: unit and lifecycle.
3. **Consent round-trip.** `requestCapability` → launcher prompt (reopening and
   focusing the launcher if closed) → registry; sender-authenticated grant. Red:
   grant recorded, deny recorded, forged sender rejected (the keystone). No
   capability is enforced yet, so nothing can break.
4. **Capture, default-deny.** Add `allow="display-capture"` and
   `allow-same-origin` to the app iframe; the shell's `frame-src app:` keeps
   the frame off `homestead://`. Red: `getDisplayMedia` is rejected without a
   grant, and a frame navigation to `homestead://` cannot load the shell.
5. **Capture, grant.** Main auto-selects the primary screen. Red: after a grant,
   `getDisplayMedia` resolves with a stream.
6. **Trusted source picker.** Homestead-drawn; no `useSystemPicker`. Red: the
   chosen source is what the app receives.
7. **Persist, revoke, reload-kill.** Grants persist; revoke control on the
   app's card in the launcher; shell-only settings button in the app window's
   top bar focuses the launcher on that app. Red: a grant survives restart; a
   revoke mid-stream stops media.
8. **Capability declaration.** `homestead.json` may request capabilities;
   declaration is not a grant. Red: unit and integration.
9. **Write capability.** A save dialog; the app never supplies the path.
   Reconcile `allow-downloads`. Red: writes, and an arbitrary path is rejected.
10. **Recording indicator.** App-blind, shell-drawn indicator in the top bar
    while capture is active. Red: the indicator is present while capture is
    active, and the app cannot remove it.

---

## Testing

A spike gathers knowledge and is thrown away. A test proves the feature behaves
as designed, and it is written fresh for the feature.

Two tiers:

- **Unit** (`node:test`, no Electron): policy and data — registry lookups,
  default-deny, the capability allowlist, the sender-authorization predicate,
  grant lifecycle, and "declaration is not a grant."
- **Integration** (real Electron): behaviour that depends on Chromium — capture
  denied without a grant, capture works with one, the app frame cannot load
  `homestead://`, a forged sender cannot grant, revoke kills the stream, the app
  cannot supply a write path, and the indicator cannot be removed.

Every deny test is paired with a positive control, so a broken app is not
mistaken for a secure one. The integration harness boots the real wiring, runs
the attack cases, and prints one JSON result for the `node:test` wrapper to
assert. It runs once on Linux CI under `xvfb`, with hidden windows and
test-controlled handlers so no OS prompt appears. `npm test` stays fast;
`npm run test:integration` runs the real-app battery separately.

A small config test reads the shell's iframe and asserts the load-bearing
attributes: `allow="display-capture"` and `allow-same-origin` present,
`allow-top-navigation` absent.

Write the test first: watch it fail, then implement until it passes.

## Guards

- `node:test`; no new dependencies.
- Strict input validation; reject anything that is not exactly right.
- App file writes require the app to be open.
- Commit between slices; record human feedback in `.feedbacks/`.
- Drift is the spec layer; review each closure diff before accepting it.

---

## Current

Slices 1–8 are done: the registry, the App object, the consent round-trip,
capture gated on the grant, the per-capture source picker, persistence +
revoke + reload-kill, and capability declaration. The current slice is **9 —
the write capability**: a save dialog; the app never supplies the path;
reconcile `allow-downloads`. Network isolation is deferred; no capability
blocks web access. The WebRTC finding stays in `sandbox.drift.md#webrtc` for
when that is revisited.
