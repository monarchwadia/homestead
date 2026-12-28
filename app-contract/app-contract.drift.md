# app-contract

This is what an egg application can rely on on each platform. Anything not
listed as allowed is blocked. Platform details live in the sandbox, player, web,
and server specs.

## sdk_contract

| Feature | Desktop | Web homepage | Web embed |
|---|---|---|---|
| actions / invoke | yes | yes | yes |
| state.get / state.set | persisted | persisted per account | memory only |
| ready / identity / onClose | yes | yes | yes |
| error reporting | log + debug | console | console |
| confirm | Homestead dialog | in-page confirm | denied |
| saveFile | save dialog | rejected | rejected |
| requestCapability | consent prompt | consent prompt | rejected |
| capture.screen | granted + picker | not offered | not offered |
| capture.mic | granted | not offered | not offered |
| capture.audio.system | granted | not offered | not offered |
| storage.persist | granted | not offered | not offered |
| backend.run | future | no | no |

## browser_contract

| Feature | Desktop | Web homepage | Web embed |
|---|---|---|---|
| localStorage / sessionStorage / IndexedDB / cookies | blocked | blocked | blocked |
| app service worker / Web Worker | blocked | blocked | blocked |
| fetch / WebSocket to another origin | blocked | blocked | blocked |
| external scripts / styles / images / fonts | blocked | blocked | blocked |
| external form submission | blocked | blocked | blocked |
| same-origin form submission | allowed | allowed | allowed |
| window.open / popups | blocked | blocked | blocked |
| top-level navigation | blocked | blocked | blocked |
| downloads | blocked | blocked | blocked |
| nested iframes | blocked | blocked | blocked |
| WebRTC | blocked | blocked | blocked |
| alert / prompt | blocked | blocked | blocked |
| fullscreen | gesture only, not automated | gesture only, not automated | gesture only, not automated |
| pointer lock | gesture only, not automated | gesture only, not automated | gesture only, not automated |
| file input | allowed | allowed | allowed |
| clipboard | blocked | blocked | blocked |
| geolocation / notifications / camera | blocked | blocked | blocked |

## platform_support

Each platform's integration harness runs the same fixture app and reports one
result per row in `sdk_contract` and `browser_contract`. The shared expectation
table is the single source of truth for both harnesses; a missing row fails the
test.
