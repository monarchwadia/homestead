# main

## Imports

- [devcontainer](./.devcontainer/devcontainer.drift.md)
- [dev](./src/dev/dev.drift.md)
- [store](./src/store/store.drift.md)
- [sandbox](./src/sandbox/sandbox.drift.md)
- [player](./src/player/player.drift.md)
- [web](./src/web/web.drift.md)
- [server](./src/server/server.drift.md)
- [app contract](./app-contract/app-contract.drift.md)
- [manage apps](./manage-apps/manage-apps.drift.md)
- [manage account](./manage-account/manage-account.drift.md)
- [splash](./src/splash/splash.drift.md)
- [mcp](./src/mcp/mcp.drift.md)

## purpose

Homestead is a local creative space for tinkerers to build and run their own
applications. Each application is a self-contained microfrontend. Everything
runs and stays on the user's own machine unless the user publishes an app to
geekandrobot.com; nothing leaves it otherwise.

The primary audience is LLM enthusiasts who are not developers; developers are
a secondary audience. The default experience assumes the user does not write or
run code.

## welcome

The README is the front door, written for someone who does not write code. It
explains, in plain words: what Homestead is (a local place to build small apps
with your own AI); that it works with any agent that speaks MCP; the steps
(install, connect an agent, make an app, tell the agent what to build); that an
app must be open for the agent to change it; that everything stays on the user's
machine unless they publish an app to geekandrobot.com; and where to find
install instructions. It explains any technical word
it uses, and assumes no developer background.

## release_builds

A release tag does not need to rebuild everything. CI computes a content
checksum for each target from the files that target actually uses: the web
checksum covers the server entry point, the files it imports, the runtime
assets it serves, its Docker and Fly configuration, and the module type from
`package.json`; the desktop checksum covers the Electron entry point, the files
it imports, the interface directories it serves, its builder configuration,
and its manifest and lockfile with the version fields removed. A target whose
checksum matches the previous version tag is skipped, unless the workflow is
started by hand. A version-only bump therefore deploys nothing; a web-only
change deploys the web and skips the installers; shared code rebuilds both.

## human_control

Some actions belong to the human alone: creating, deleting, opening, and closing
an application. Homestead never exposes these to an LLM agent. The agent can
change what is inside an application, but the human decides which applications
exist and which one is open. This is part of [purpose](#purpose).

## account_session

Homestead holds one geekandrobot account. The human signs in from the launcher
with a username and password, and Homestead verifies them with the site at
`HOMESTEAD_SITE_URL` (default `https://geekandrobot.com`) by calling `POST
/api/login`. On success Homestead keeps the account's username and the returned
session token in memory and writes them to `account.json` under Homestead's data
folder, so the account is still signed in after Homestead restarts. Homestead
never writes the password. A missing username or password, credentials the site
rejects, or a site Homestead cannot reach leaves any saved account unchanged and
reports a plain reason. The site address is HTTPS, or local HTTP for
development.

Checking an app's published status, listing or deleting the maker's published
apps, managing permissions for them, and publishing reuse the saved session
token. Only the tray can call these operations. With no account signed in,
Homestead refuses the operation and asks the human to sign in. A site 401 clears
that session and tells the human to sign in again, unless a newer session has
replaced it; then the newer session stays and the human is asked to try again.

Homestead checks published status in the signed-in owner's app list, matching
the canonical address by account and manifest ID, not the display name. A local
app's manifest ID is its remembered published id when it has one, otherwise its
local id. A
publish must name a [visibility](./src/server/server.drift.md#visibility).
Homestead rejects an invalid visibility before it contacts the site.

Homestead can also create an account from the launcher, following
[account_access](./manage-account/manage-account.drift.md#account_access). It
posts the username and password to `/api/signup`, and on success keeps the
returned username and session as signing in does. A rejected signup reports the
site's reason and leaves any saved account unchanged.

Signing out forgets the account: Homestead clears it from memory and removes
`account.json`, so Homestead is signed out again after a restart.

## main_window

The first step toward [purpose](#purpose): it starts the local Homestead window.
On launch it opens the [launch_menu](./src/splash/splash.drift.md#launch_menu)
splash window, and in development it prints the dev banner. When the launcher
window closes, it dismisses any pending capability prompt and cancels any open
source picker, so nothing keeps waiting on a window that is gone.

## app_object

An App is the one entity for a running application. It owns its session, its
window, its saved state, its last error, its debug log, and its capability
grants. Opening the app creates the window once; opening it again focuses the
same window. A state change is written through the one atomic writer. The app is
the unit that the IPC layer, the agent tools, and the registry all address.

## composition_root

Homestead is built in one place. The builder creates the registry, reuses or
creates an App for a record, and hands the App its session, data folder, code
folder, saved state, registry, and window factory. Nothing inside the App
reaches for a global. The IPC layer and the agent tools call the builder; the
builder calls the App.

## app_links

Homestead registers the `homestead` protocol for `homestead://import?url=`
links. A link received on launch, from a second launch, or from macOS `open-url`
imports the egg from its `url` parameter through the same path as an app link
pasted into Import app. The egg URL must be HTTPS (or local HTTP for
development), on the configured site origin, and have the
`/<owner>/<manifest id>/egg` path; anything else is rejected without an import.
When an account is signed in, the request carries its bearer token. A failed
download or invalid egg reports the reason and creates nothing. The protocol
link is [edit_app](./manage-apps/manage-apps.drift.md#edit_app).

## how_we_link

Every leaf section is the one place intent lives. It is linked three ways: the
section heading in the module's `.drift.md` is the spec marker; a marker in the
code, `// d~start(+name, :module.section)`, links the section to what implements
it; and a marker in the tests, `// d~start(+name_test, :module.section)`, links
the same section to what proves it. A test file may cover more than one section,
so it gets a marker block per section. The agent guide and the screen docs name
the section they describe. A change to code, tests, or docs then traces back to
one section, and a section traces to everything that implements, proves, or
describes it.

## test_isolation

The integration battery runs in its own Electron process with its own throwaway
root. It points `userData` at that root, so it never reads or writes the human's
apps, grants, or state, and it does not start the MCP server, so it cannot touch
a running Homestead's port. The wrapper creates the root before the process
starts and removes it after the process exits, because Electron recreates files
under `userData` as it quits. The process loads the real repo code, so the
battery proves the product rather than a stand-in. Unit tests that touch disk
make their directories with `tempDir`, which records each one and removes it on
process exit, so no run leaves anything behind.
