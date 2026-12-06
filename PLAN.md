# Homestead plan

## How we work

Always the full cycle: **spec → red → code → green → the human manually tests
the app → spec review.** Steel-cable / walking-skeleton: one thin end-to-end
slice, then thicken. Drift is the spec layer.

---

## Phase 0 — Move to TypeScript

First thing: all of `src/` becomes TypeScript with no behavior change. Green
means the app still launches, tests pass, and `drift check` is PASS.

**Decided:**

- **Scope** — all of `src/` (main + `shell`/`splash` renderer + preloads).
- **Module style** — CommonJS output. Preloads run with `sandbox: true` and must
  stay CJS.
- **Tests** — written in `.ts`, run with `node --test` (Node 26 strips types).
  The test gate also runs the TypeScript check and the linter, so type and lint
  errors fail the tests.

**Work:**

1. Add `typescript`, `@types/node`, and the linter — ESLint +
   typescript-eslint (you install; we never install deps).
2. `tsconfig.json`: `strict`, CommonJS output, `outDir dist`, `src` root,
   `noEmit` for the check.
3. Convert `src/**/*.js` → `.ts`. No logic changes.
4. `package.json`: `main` → `dist/main.js`; `dev` builds then launches Electron;
   add `build` and `typecheck` scripts; `test` runs typecheck + lint + `node --test`.
5. Convert `*.test.js` → `.ts`.
6. Review the Drift closures from the moved markers; accept only after reading.

**Green check:** `npm test` clean (types, lint, tests), app launches,
`drift check` PASS.

---

## Phase 1 — Walking skeleton: app partner spine

Prove the whole spine end-to-end, then thicken. Each slice is its own
spec → red → code → green → you test → spec review.

**App layout (target):**

```
apps/<id>/
  manifest.json   # Homestead-owned identity (id, name, createdAt) — not agent-editable
  app/            # live code — homestead.json, index.html, assets/ — app edit tools root
  data/           # live data — state.json — off limits to app edit tools
```

1. **Store relayout.** `manifest.json` + `app/` + `data/`. Re-root the `app://`
   protocol and the app edit tools at `app/`; reject directory traversal.
   Update `createApp`, `listApps`, `getApp`.
2. **broken :-)** Broken `homestead.json`, or a `dataSchema` mismatch between
   `homestead.json` and `state.json`: the app still shows in `list_apps` (marked
   broken), opens to the "broken :-(" screen with the reason, the sandbox never
   starts, and the app edit tools get read/write on all of `data/*` to repair it.
3. **Bridge + one action.** Invisible Homestead shell relays a `MessagePort` to
   the sandboxed iframe; `homestead.json` declares one action; `app_invoke`
   dispatches it and awaits the async return.
4. **State.** `state.json` load/save through one serialized atomic writer
   (temp → fsync → rename, one `.bak`). `app_read_state` reads from the app's
   in-memory state through the running app.
5. **Confirmation.** A contract-gated action blocks the `app_invoke` call on an
   ok/cancel dialog drawn by the shell; a plain error goes back to the agent;
   only one dialog at a time.

**Specs to write:** `store.layout`, `store.broken`, `store.schema_compat`,
`store.persistence_atomic`, `sandbox.app_bridge`, `sandbox.confirmation`,
`mcp.spine`, `mcp.app_invoke`, `mcp.app_read_state`.

---

## Phase 2 — Thicken

- `app_describe`, `homestead_docs`, `CALL_ME_FIRST_homestead_mcp_skill`.
- The app SDK (`homestead.confirm`, state access, action registration).
- Self-documenting screens, tied to UX/UI specs in Drift so doc drift shows up.

---

## Deferred

- `.checkpoints/` versioning (copy-on-save).
- SQLite storage (`node:sqlite` is built in, if we ever need it).
- Code version registry.
