# geekandrobot.com plan: an arcade with a community

## Goal

A first-time visitor thinks: "Oh, this is an arcade! And there's a blog too,
cool. Oh, and I can upload my own apps here? Cool!!!" Then they notice the people
behind the apps, and want to be one of them.

The site is one loop: **play → notice who made it → make your own → get played.**
Every page moves a person one step around the loop. No page is a dead end.

**Scale:** up to 100 published apps and 10 articles. One plain grid and one short
list are enough. Do not build search, categories, pagination, or feeds.

## Where we start

- The home page puts the blog first and calls the arcade "Available apps". The
  `server.homepage` spec asks for that layout, so step 1 changes the spec too.
- Home, Homestead, and game pages have no viewport tag, so phones show a shrunken
  desktop page.
- "← Homestead" on a game leads to downloads and signup, not to the games.
- A signed-out player's progress is lost without a word.
- The server ignores the manifest id and names an app from its title. Publishing
  the same app twice makes two listings, and the desktop app keeps a
  `published.json` map to work around it.
- Nothing shows who made an app.
- Anyone can sign up and publish, but there is no way to hide an app.

## Journeys

| Person | Path |
|---|---|
| **Player** | Home or a shared link → game → maker's page or another game |
| **Player who wants to keep progress** | Game → "Sign in to keep your progress" → same game, progress intact |
| **Reader** | Article → linked card → game → "Rivet wrote about this" → another article |
| **New maker** | "Put your app here" → get Homestead → build with their AI → publish → "Your app is in the arcade!" → share the link |
| **New maker on a phone** | "Put your app here" → "Homestead needs a computer" |
| **Returning maker** | Sign in → `/make` → see claps → upload a new build or delete an app |
| **Desktop maker** | Publish from Homestead → open the app on the site → copy the link |
| **Lost visitor** | Broken, private, or removed link → friendly page → arcade, or sign in |
| **Curator (Monarch)** | Spot a bad app → hide it from its game page |

## Pages

| Address | What it is for | Arrives in |
|---|---|---|
| `/` | Arcade: games newest first, then up to three blog teasers | Step 1 |
| `/a/<id>` | Temporary game address; redirects to the maker address in step 3 | Step 1 |
| `/<username>/<manifest id>` | A game under a slim bar, from step 3 on | Step 3 |
| `/signin` | Sign in or create an account, then return | Step 1 |
| `/make` | How to make and publish an app, the latest downloads, and (signed in) upload and your apps | Step 3 |
| `/by/<name>` | A maker's public apps | Step 3 |
| `/posts` | Every article | Step 4 |

`/homestead` redirects to `/make` from step 3, so old links keep working.

Every page except the game shares one header, which ends up as **Arcade · Blog ·
Put your app here · Sign in** (or your name). A link joins the header only when
its page exists.

## App addresses and publishing

An app belongs to its maker and to its manifest id:
`/<username>/<manifest id>`.

- The manifest id is required and is `[a-z0-9][a-z0-9-]`, up to 48 characters.
  Homestead already writes a unique id into every manifest.
- Publishing an egg whose manifest id already exists for the same signed-in
  maker replaces that app's files in place, keeping its address, visibility,
  hidden state, saved state, and permissions. Publishing under another account
  with the same manifest id is a different app.
- The name, card, and description come from the latest upload.
- There is no version history. Publishing means publish.
- The internal app key stays for stored files and the `<key>.uprising.lol`
  origin. Usernames can contain `_`, which is not valid in a hostname, and the
  origin stays the same when the app is updated.
- `a`, `api`, `by`, and `posts` are reserved usernames, because they start
  other two-part paths. Signup rejects them.
- On migration, each stored app takes the id from its `app/homestead.json`. If
  two apps by the same owner have the same id, the oldest keeps it and the
  others get a suffix. `/a/<id>` redirects to the maker address. Old
  `published.json` files in the desktop app are no longer read.

## Rules

- Playing and reading never need an account. Saving, clapping, publishing, and
  hiding do.
- Signing in returns people to where they were. The return address must be a path
  on this site; anything else goes to `/`.
- Every public app shows a person, and that name links to all their public apps.
- Never show a zero count or an empty section.
- Names and descriptions are untrusted text and are always escaped. New
  usernames are 3 to 32 lowercase letters, digits, or `_`.
- Private and link-only apps never appear on the arcade, on public maker pages,
  or in articles.
- A missing app and a private app give the same page, so the page reveals nothing.
- Use plain words. "Egg" is always explained as "your app's `.egg` file, exported
  from Homestead".

## Steps

Each step ships on its own. Within a step, each bullet is one or more increments
through the loop in [AGENTS.md](./AGENTS.md): spec → red → code → green → review.

### 1. Make it an arcade

- Home: "Play something" on top, whole card clickable, a Play label, newest first,
  blog teasers below. The version list leaves the home page.
- Phones: viewport tag on every page, one column, games before the blog.
- Shared header on every page except the game.
- Game bar: "← Arcade" replaces "← Homestead". Hide 🔑 when signed out.
- `/signin` with a safe return address.
- Signed-out progress: keep it in the browser tab and offer "Sign in to keep your
  progress". After sign-in, save it only if the account has no progress for that
  game; otherwise the account's progress wins. No chooser.
- Friendly pages for a missing app, article, or address. The API still returns
  JSON.
- Fix the "wants to microphone" wording.

**Done when** a visitor on a phone or a computer can go home → game → home, and
can sign in from a game without losing their place or progress.

### 2. Make it safe to invite people

- Curator: the server has one curator account, `monarchwadia`, as a constant in
  the server code. The page never contains that name; the server tells the page
  whether the signed-in person is the curator. Only the curator sees the Hide
  control.
- Hide: the app leaves the arcade and its page and files stop loading for everyone
  but its owner, who sees that it was hidden. Updating the app does not unhide it.
- Signup and publish each show two sentences: be kind, and do not publish spam,
  malware, or apps that collect data about visitors.
- Signup says that usernames are public and that a lost password cannot be reset.

**Done when** the curator can hide an app from its game page without touching the
server.

### 3. Give makers a path and a home

- `/make`: get Homestead, build with your AI, publish. It shows the latest
  release's three download links. On a phone it says Homestead needs a computer.
- "Put your app here" in the header and as the last card in the arcade.
- "by <name>" on cards and in the game bar.
- `/by/<name>`: public apps only. Editing stays on `/make`: signed in, `/make`
  holds the upload form, the maker's own apps, visibility, permissions, and
  delete.
- App addresses become `/<username>/<manifest id>`, with publishing updating in
  place as described above. Remove `PUT /api/apps/<id>` and the desktop
  `published.json` map.
- After a public publish: "Your app is in the arcade!" with Play and Copy link.
  Link-only and private apps get wording that fits them.
- Correct `main.purpose` and the README: nothing leaves your machine unless you
  publish it.

**Done when** a new maker can get from the home page to a shared link without
help, and publishing the same app again updates it instead of making a second
listing.

### 4. Connect the blog to the makers

- `/posts` lists every article, newest first. Add Blog to the header.
- An article can name an app, which appears in it as a card linking to the game.
  No player inside the article. If the app is gone or no longer public, the card
  is left out.
- That app's game page links back: "Rivet wrote about this".
- Every article ends with a way back to the arcade.

**Done when** a reader can go article → game → article without the home page.

### 5. Let people respond

- "👏 Nice": one per person per app, signed in, and it can be taken back.
- Makers see their claps on `/make`.

The app's existing `description` is where a maker says why they made it. It needs
no new field.

**Done when** a maker can come back and see that someone liked their app.

## Checking that it works

After steps 1 and 3, show the home page to three people for five seconds. Ask what
the site is and what they could do there.

- After step 1 we want to hear "an arcade".
- After step 3 we also want to hear "I could put mine here".

If we do not hear it, fix the home page before starting the next step.

## Not now

- Version history, pinned old versions, and restoring an old version.
- Comments, follows, chat, leaderboards, play counts, and reports.
- Email and password reset.
- Display names. Usernames are the public names.
- A separate rules page.

Carried over from the previous plan, which is in git history:

- Dropping an `.egg` into the desktop app or a browser to play it.
- Known gap: a determined app may still reach WebRTC through a child frame's
  window reference. Closing it needs browser-level control or a stricter app
  frame.
