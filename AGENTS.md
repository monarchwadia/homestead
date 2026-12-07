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

## Workflow

- Work in a steel-cable run. Pick the thinnest end-to-end slice that proves the
  whole path, then thicken it one small increment at a time. Every increment
  runs the full loop: spec → red → code → green → review. Write only the spec
  for the current increment; never write all the specs up front.
- The agent captures the human's intent in the specs and the code. The specs
  exist so that intent is preserved. The agent reviews the specs; the human does
  not review specs.
- Commit between steps. Do not stop between steps unless there is a real
  decision point for the human.
- Drift is the spec layer. Review each closure diff before accepting; never
  accept a closure you have not read.
