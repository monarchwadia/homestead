# Homestead plan

## How we work

Work in a steel-cable run: pick the thinnest end-to-end slice that proves the
whole path, then thicken it one small increment at a time. Every increment runs
the full loop: spec → red → code → green → review. Write only the spec for the
current increment; never write all the specs up front.

The agent captures the human's intent in the specs and the code. The specs exist
so that intent is preserved. The agent reviews the specs; the human does not
review specs. Drift is the spec layer.

---

## Phase 0 — Move to TypeScript (done)

`src/` is TypeScript, except the renderer scripts and preloads, which stay `.js`
(Chromium cannot load `.ts`, and Electron does not strip types in preloads).
`npm test` runs typecheck + lint + `node --test`.

---

## Phase 1 — The app partner cable (steps 1–9)

Thin end-to-end first, then thicken. Each step is one full loop.

1. **Bridge + `app_invoke`** (done). The agent calls an action on an open app;
   the invisible shell relays it to the frame; the result returns. One hardcoded
   action.
2. **Action registry.** The app declares its actions in `homestead.json`, the SDK
   registers handlers by name, and `app_describe` returns the registry.
3. **Store layout.** `manifest.json` + `app/` + `data/`; re-root the `app://`
   protocol and the app edit tools at `app/`; reject traversal.
4. **State.** `data/state.json` is loaded and saved through one serialized atomic
   writer; the SDK reads and writes state.
5. **`app_read_state`.** Read one key through the running app.
6. **Confirmation.** A contract-gated action prompts before dispatch; the SDK
   exposes `homestead.confirm`.
7. **broken :-)** A broken `homestead.json` or a `dataSchema` mismatch opens the
   "broken :-(" screen and gives the app edit tools access to `data/*`.
8. **Skill + docs.** `CALL_ME_FIRST_homestead_mcp_skill` and `homestead_docs`.
9. **Self-documenting screens.** Tie the docs to the UX/UI specs so doc drift
   shows up.

---

## Later

- Phase 2 — thicken: the rest of the SDK surface, more actions, more screens.
- Deferred: `.checkpoints/` versioning, SQLite storage, code version registry.
