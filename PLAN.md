# Homestead plan: play an egg anywhere

The previous plan (capability platform and media path) is in
[PLAN.old.md](./PLAN.old.md). Its "How we work", "Testing", and "Guards"
sections still apply.

## Goal

**Phase 1: hosted.** Publish an egg to Homestead's servers once, then share it by
link or embed it on any website, like a YouTube video.

**Phase 2: drop.** Drag an `.egg` into Homestead desktop or into a browser. It is
picked up, registered, and playable.

The browser spike has run and passed in Chromium (see below). Nothing else in
this plan is built yet.

---

## Architecture

```
Parent site            homestead.example, or our embed page
└─ Player library      runs in the parent page
   └─ Iframe           <random-id>.homestead-apps.example
      ├─ Bootstrapper, then the app
      └─ Service worker
```

Domain names here are placeholders.

| Layer | Does | Trusted |
|---|---|---|
| Parent site | Stores eggs and `homestead.state`, shows cards, asks the human about permissions, makes the decisions | Yes |
| Player library | Locks down the iframe, passes in the egg, relays messages | Yes |
| Bootstrapper | Accepts the egg from the parent, unpacks it, stores the files, opens the app | Our code, on the app's origin |
| App | Runs the egg's code and uses the Homestead SDK | No |
| Service worker | Answers the app's requests for its own files | Our code, but the app can tamper with it |

The security line is between the player library and the iframe. The separate
origin, the sandbox, and the CSP enforce it. The service worker does not.

### Topology

Solid lines are phase 1. Dotted lines are phase 2.

```mermaid
flowchart TB
  subgraph servers["Our servers"]
    site["homestead.example<br/>site, player library, embed page"]
    apps["*.homestead-apps.example<br/>static /__boot and /sw.js, same for every app"]
    api["Small API<br/>sign in, publish, report, take down"]
    db[("Accounts and app listings")]
    eggs[("Published eggs")]
  end

  subgraph browser["Visitor's browser"]
    blog["Someone's website"]
    subgraph parent["Parent page: homestead.example (trusted)"]
      ui["Cards and permission decisions"]
      player["Player library"]
      store[("Eggs and homestead.state<br/>master copy")]
    end
    subgraph frame["Iframe: random-id.homestead-apps.example (untrusted)"]
      app["Bootstrapper, then the app and SDK"]
      sw["Service worker"]
      cache[("Cache Storage<br/>disposable copy")]
    end
  end

  subgraph desktop["Homestead desktop"]
    main["Main process<br/>permission decisions"]
    shell["Shell with the same player library"]
    dapp["App iframe: app://id"]
    folder[("Live app folder")]
  end

  site -->|"serves the page"| parent
  apps -->|"serves the loader"| frame
  api --- db
  ui --- player
  player --- store
  player <-->|"messages only"| app
  app -->|"file requests"| sw
  app -->|"unpacked files"| cache
  sw --- cache

  main <-.-> shell
  shell <-.->|"same messages"| dapp
  folder -.->|"app://"| dapp

  blog -->|"embeds"| parent
  eggs -->|"egg download"| player
  api -->|"stores published eggs"| eggs
  parent -->|"human publishes, without data"| api
```

### Homestead's servers

The servers hand out files. Apps run in the visitor's browser, never on the
servers.

| Piece | Kind |
|---|---|
| Site, player, and embed page | Static |
| Boot page and worker, on a wildcard subdomain | Static |
| Published eggs | File storage behind a CDN |
| Sign in, publish, report, take down | Small API with a database |

`/a/<id>` is an app's page and `/embed/<id>` is the embed. Both download the egg
and play it as below. The player checks that the app has not been taken down
each time it opens. A takedown cannot recall copies people already have.

### Playing an egg in the browser

This shows a dropped egg (phase 2). A published egg replaces the drop with a
download from file storage. The rest is the same.


```mermaid
sequenceDiagram
    actor User
    participant Parent as Parent site + player<br/>homestead.example
    participant Frame as Iframe<br/>random-id.homestead-apps.example
    participant SW as Service worker<br/>same origin as the iframe

    Note over User,Parent: Drop
    User->>Parent: Drops an egg
    Parent->>Parent: Checks it, reads the card, saves the egg
    Parent-->>User: Card appears

    Note over User,SW: Play
    User->>Parent: Clicks play
    Parent->>Frame: Opens /__boot
    Frame->>SW: Registers /sw.js
    SW-->>Frame: Activated
    Frame-->>Parent: Ready
    Parent->>Frame: Sends the egg
    Frame->>Frame: Unpacks it into Cache Storage
    Frame->>SW: Navigates to /index.html
    SW-->>Frame: Serves the app's files, with the CSP

    Note over User,SW: Use
    Parent->>Frame: Connects to the SDK, sends saved state
    User->>Frame: Uses the app
    Frame->>Parent: Asks to save a change
    Parent->>Parent: Checks and saves it

    opt Worker or files are gone
        Frame->>Parent: /__boot loads again and asks for the egg
        Parent->>Frame: Resends the egg, reconnects, resends state
    end
```

1. The player opens `/__boot` on the app's own subdomain.
2. The bootstrapper registers `/sw.js` with scope `/` and waits until it is
   activated.
3. The player sends the whole egg. The bootstrapper accepts it only from the
   expected parent origin.
4. The bootstrapper unpacks the egg, stores each file in Cache Storage with its
   content type, and confirms the writes finished.
5. It calls `location.replace("/index.html")`. The worker serves the app.
6. The player connects to the SDK and sends the saved state.

The server returns the boot page for any unknown navigation. If the worker or
its files are gone, the frame asks the parent for the egg again, and the player
reconnects and resends the state.

### Desktop

Desktop uses the same player library and message protocol. Main still makes
every permission decision, consent stays in the launcher, and `app://` serves
the live app folder. Desktop needs no bootstrapper and no service worker.

---

## Spike result

The spike ran in Chromium, driven by Electron, with `*.localhost` hostnames. It
passed: first load, reload with no resend from the parent, recovery after the
files and worker are removed, an app nested in a third site, and a fresh browser
process served from the cache. One audio clip needed Range support.

- **The worker handles Range requests.** A media element only worked once the
  worker answered with a `206` status and `Content-Range`.
- **Cache Storage is partitioned by the top-level site.** Clearing the app's
  cache while visiting the app directly does not clear the copy used inside the
  iframe on another site. Repair after a lost cache therefore matters, and
  "clear site data" is per site.
- An app served from the cache after a restart needed no boot request. When
  the cache is gone, the app address loads `/__boot` and the parent resends
  the egg.

Not tested: Firefox, a 10-minute idle, Private Browsing, and clearing site data
from the browser's own settings. `*.localhost` is secure without HTTPS; real
domains need HTTPS.

## Rules

- Each app gets its own random subdomain, on a separate domain from the site.
- The iframe keeps `allow-same-origin`, which is safe only because the app's
  origin differs from the parent's.
- The player sets the sandbox before the iframe loads, and refuses an iframe
  that has already loaded something.
- The player connects only to the app's origin. The parent's CSP `frame-src`
  keeps the iframe there.
- The parent treats every message as untrusted. An app cannot name another app
  or approve its own permissions.
- The parent reads the card's name, icon, and permissions from the egg itself,
  with strict size limits, and shows them as plain text.
- The app's CSP allows no internet access by default. The server sends it with
  `/__boot`, and the worker sends it with every app page. An app that needs the
  internet lists exact sites, which the human sees before play.
- WebRTC is a known gap: the CSP does not reliably close it on the web.
- The worker reads from Cache Storage, never from variables, and answers range
  requests with `206` so audio and video play in Safari.
- An egg that cannot run on a platform still gets a card that says why.
- Dropping an egg never opens it. The human clicks to play.
- An imported egg starts with no grants, and import never overwrites an app.

## Storage on the web

The parent holds the master copy, and the worker's files are disposable. Safari
may clear the parent's storage too, after 7 days of browser use without a visit.

So the web version is a player, not a safe place to keep apps. It offers
"Download egg" with the data included and points to desktop for keeping apps.
Data an app stores outside `homestead.state` is not in that download.

---

## Slices

Each slice runs the full loop: spec → red → code → green → review.

### Phase 1: hosted

1. **Browser spike (done in Chromium).** One parent page, `/__boot`, `/sw.js`,
   and a few fixed files on `*.localhost`. Firefox and the remaining checks
   (10-minute idle, Private Browsing, browser UI clearing) are still open.
2. **Play one hosted egg.** The player library, browser egg decoder,
   bootstrapper, and worker play one egg we placed in file storage by hand. The
   message protocol gets a version. The old `homestead://sdk/sdk.js` address is
   rewritten on load.
3. **Publish and link.** A signed-in human uploads an `.egg` on the site and gets
   an unlisted link. The browser removes `data/` before the upload, so it never
   leaves the machine. Eggs have size limits. An egg that needs a permission the
   web cannot give is refused with the reason. The agent can never publish.
4. **Embed.** `/embed/<id>` plays the app on other websites.
5. **Open to the public.** A report button, takedowns, terms of use, and a scan
   for API keys before publishing. Publishing stays invite-only until this is
   done.

### Phase 2: drop

6. **Desktop drop.** Drop an egg on the launcher and a card appears. Adds a
   limit on unpacked size, which import does not have today.
7. **Browser drop.** Cards, local storage, and "Download egg".
8. **Desktop on the shared player.** Replace the player code in
   `src/shell/shell.js` with the library, with no change in behaviour.
9. **Portable egg.** Desktop writes a format version, a portable SDK address, and
   required and optional permissions.

If a browser fails the spike, published apps are unpacked on our server, and
dropped eggs fall back to packing the app into one page. Safari stays marked
untested until someone runs the same checks on it.

## Decided

- Site name: `geekandrobot.com`, branded as a game site like Flash games. The
  apps domain is still separate.
- Accounts: username and password stored hashed on the server, and a JWT for
  the session. No email, no password reset.
- Auth and user profiles live on the server, with password hashing and JWT
  sessions using Node's built-in crypto (no new dependencies).
- Embeds have no save ability: state is in memory, saved state and file saves
  are rejected, and capability requests are not offered.
- Domains: `geekandrobot.com` is the site; `*.uprising.lol` is the app origin.

## Security rules for the server

- The session cookie is scoped to the main site and is `HttpOnly` and `Secure`.
  The app origin never receives it.
- Site pages that have actions (login, upload, account) send
  `frame-ancestors 'self'`; only the embed page is frameable by other sites.
- App pages send `frame-ancestors` naming only the site origin, plus the app
  content policy with inline script hashes.
- Inline script hashes normalise CRLF before hashing.
- The boot/app config origin is injected by the server, never read from a
  query parameter, and is escaped.
- Published app files are served from the app subdomain; the site CSP sets
  `frame-src` to that origin; popups and child frames are restricted, and
  WebRTC is neutralised in the app frame.
- Known residual: a determined app can still reach a same-origin child frame's
  native constructors through an uncovered window reference such as `window[0]`.
  Closing that needs browser-level control or removing same-origin from the app
  frame.

## Open decisions

- The unpacked size limit. Proposed: 200 MB.
- The apps domain.
- Whether the server code lives in this repo or its own; the plan assumes this
  repo for now.
- Whether desktop adopts the same no-internet default as the web.
- `main.purpose` says nothing leaves the machine. Publishing changes that to
  "nothing leaves unless you publish it", in the same change as slice 3.

## Later, not in this plan

- `backend.run`: one full-trust permission per app to run code on the computer.
  It makes an egg desktop-only.
- npm packages managed by Homestead and carried in the egg.
- Saved data that follows a signed-in visitor between websites.
- Self-hosted export, a gallery, and remix.
