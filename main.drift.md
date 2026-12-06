# main

## Imports

- [devcontainer](./.devcontainer/devcontainer.drift.md)
- [dev](./src/dev/dev.drift.md)
- [store](./src/store/store.drift.md)
- [sandbox](./src/sandbox/sandbox.drift.md)
- [splash](./src/splash/splash.drift.md)
- [mcp](./src/mcp/mcp.drift.md)

## purpose

Homestead is a local creative space for tinkerers to build and run their own
applications. Each application is a self-contained microfrontend. Everything
runs and stays on the user's own machine; nothing leaves it.

The primary audience is LLM enthusiasts who are not developers; developers are
a secondary audience. The default experience assumes the user does not write or
run code.

## human_control

Some actions belong to the human alone: creating, deleting, opening, and closing
an application. Homestead never exposes these to an LLM agent. The agent can
change what is inside an application, but the human decides which applications
exist and which one is open. This is part of [purpose](#purpose).

## main_window

The first step toward [purpose](#purpose): it starts the local Homestead window.
On launch it opens the [launch_menu](./src/splash/splash.drift.md#launch_menu)
splash window, and in development it prints the dev banner.
