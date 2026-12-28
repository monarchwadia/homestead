# AGENTS.md

Guidance for agents working in the Homestead repo.

## Rules

- **Never install dependencies.** Do not run `npm install`, `npm i`, `pnpm add`,
  `pip install`, or any equivalent. You may *suggest* a dependency, but the human
  installs it.
- **Never read or use the human's stored credentials.** Do not call
  `git credential`, read credential stores, or reuse a token found in the
  environment or git config. A credential-gated action (such as deleting a
  GitHub Release) waits for the human, or for a scoped token the human hands
  over on purpose.
- **Never add an agentic harness as a commit co-author.** Do not add a
  `Co-authored-by:` trailer for a coding agent. Commits are authored by the
  human.
- Record feedback from the human as individual Markdown files in the gitignored
  `.feedbacks/` folder.
- **Write self-explaining output.** When the app or a tool emits a message,
  state what happened, why it matters, and how to fix it.
- **No per-task scratch files.** Work state lives in the commits and the drift
  state, not in scratch files.
- **Format only the files you touched.** Never format the whole tree.

## Decisions

- **The Homestead MCP server runs inside the Electron main process.** It is not a
  separate external process. Homestead hosts the server and manages the
  connection. This keeps `reload_app` and `screenshot_app` live against the
  running app windows.
- **Tests use the built-in `node:test` runner.** Add no test framework.
- **App file writes require the app to be open.** Read tools may run while the
  app is closed; write and edit tools must not.
- **`package.json` version is the source of truth for releases.** Cut releases
  with `npm version` (it bumps the version, commits, and tags `vX.Y.Z`). Never
  tag by hand; CI fails when the tag does not match the version.
- **Validate inputs strongly.** Reject anything that is not exactly right and
  leave the state unchanged on a rejection. An app card's emoji must be a single
  real emoji, its colors must be hex, and its title is bounded.

## Session start

- Run `drift skill` before touching code. It is the live contract: the drift
  model, the marker rules, and the loop. Do not work from memory of this file.

## Workflow

- Work in a steel-cable run. Pick the thinnest end-to-end slice that proves the
  whole path, then thicken it one small increment at a time. Build end to end,
  never by layer.
- Every increment runs the full loop: spec → red → code → green → review.
- **Spec first.** If a behavior is not in a spec, do not build it. When the spec
  is ambiguous, ask; do not guess. When running code falsifies the spec, correct
  the spec in the same change. Write only the spec for the current increment;
  never write all the specs up front.
- **Red before green.** Write the failing test first, at the level where the
  behavior lives: through the real entry point for a command or a state change;
  the unit level is right for a pure function, but it is not enough on its own
  for those. A test that was never red is a rubber stamp. Cover the happy path,
  the edges (empty input, a boundary value, a missing file, a malformed record),
  and the errors.
- **The minimum fix.** Write the smallest code that passes; add nothing the spec
  does not require. Note opportunities for the human instead of building them.
- **Link the change.** Put new or changed behavior inside a marker that cites
  the spec. Unmarked behavior fails the coverage check. Every behavior change
  needs its spec section, code marker, and test marker in the same commit,
  including UI pages, routes, and small helpers. If no spec fits, write or amend
  one first.
- **Test the real outcome.** Every new endpoint, page, UI action, and security
  boundary needs an integration-level test, not only a unit test or a
  source-text check. A test must assert the outcome, not just that code ran.
  Never ship a probe that cannot distinguish allowed from blocked.
- **Say what cannot be automated.** When a harness cannot automate a behavior
  (gestures, platform pickers), say so in the spec. Do not add a test that
  always passes or guess at the result.
- **Verify, then commit.** Run the repo's full checks (`npm test` = typecheck +
  lint + `node --test`) on every target, not only the host. A spec change, a code
  change, and a link change belong in the same commit. Read the full
  `git diff` before committing, and report uncommitted or untested work.
  Commit between steps; do not stop between steps unless there is a real
  decision point for the human.
- **Repair procedure slips.** When you notice a process was skipped (for
  example, a closure was accepted blind or a spec/test gap was found), stop and
  fix the missing specs and tests before continuing.
- The agent captures the human's intent in the specs and the code. The specs
  exist so that intent is preserved. The agent reviews the specs; the human does
  not review specs.
- Drift is the spec layer. Review, then accept: read each closure diff before
  accepting it, and decide whether the code, the spec, or the link is wrong.
  Review one closure per pass, never batch, and review your own closures. Never
  script or loop `drift accept` over a list of hashes. Accept one reviewed
  closure, then look at the next.
