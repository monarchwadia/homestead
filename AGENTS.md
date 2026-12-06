# AGENTS.md

Guidance for agents working in the Homestead repo.

## Rules

- **Never install dependencies.** Do not run `npm install`, `npm i`, `pnpm add`,
  `pip install`, or any equivalent. You may *suggest* a dependency, but the human
  installs it.
- Record feedback from the human as individual Markdown files in the gitignored
  `.feedbacks/` folder.

## Decisions

- **The Homestead MCP server runs inside the Electron main process.** It is not a
  separate external process. Homestead hosts the server and manages the
  connection. This keeps `reload_app` and `screenshot_app` live against the
  running app windows.
- **Tests use the built-in `node:test` runner.** Add no test framework.

## Workflow

- Spec → red → code → green → the human manually tests the app → spec review.
  Use the steel-cable / walking-skeleton approach.
- Drift is the spec layer. Review each closure diff before accepting; never
  accept a closure you have not read.
