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
- The website upload always creates a new listing. Only the desktop app updates
  an existing one.
- Nothing shows who made an app.
- Anyone can sign up and publish, but there is no way to report or hide an app.

## Journeys

| Person | Path |
|---|---|
| **Player** | Home or a shared link → game → maker's page or another game |
| **Player who wants to keep progress** | Game → "Sign in to keep your progress" → same game, progress intact |
| **Reader** | Article → playable card → game → "Rivet wrote about this" → another article |
| **New maker** | "Put your app here" → get Homestead → build with their AI → publish → "Your app is in the arcade!" → share the link |
| **New maker on a phone** | "Put your app here" → "Homestead needs a computer" → copy the link for later |
| **Returning maker** | Sign in → their page → see claps → update or delete an app |
| **Desktop maker** | Publish from Homestead → open the app on the site → copy the link |
| **Lost visitor** | Broken, private, or removed link → friendly page → arcade, or sign in |
| **Curator (Monarch)** | See reports → hide an app; choose the staff pick; pick a maker for Rivet to write about |

## Pages

| Address | What it is for | Arrives in |
|---|---|---|
| `/` | Arcade: games newest first, then up to three blog teasers | Step 1 |
| `/a/<id>` | A game under a slim bar | Step 1 |
| `/signin` | Sign in or create an account, then return | Step 1 |
| `/rules` | What may be published, and what happens to reports | Step 2 |
| `/make` | Three steps to publishing, and the latest download | Step 3 |
| `/by/<name>` | A maker's public apps. The owner also manages their apps here | Step 3 |
| `/posts` | Every article | Step 4 |

`/homestead` redirects to `/make` from step 3, so old links keep working.

Every page except the game shares one header, which ends up as **Arcade · Blog ·
Put your app here · Sign in** (or your name). A link joins the header only when
its page exists.

## Rules

- Playing and reading never need an account. Saving, clapping, and publishing do.
- Signing in returns people to where they were. The return address must be a path
  on this site; anything else goes to `/`.
- Every public app shows a person, and that name links to all their public apps.
- Never show a zero count or an empty section.
- Names, bios, and descriptions are untrusted text and are always escaped.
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
  progress". After sign-in, save it. If the account already has progress for that
  game, ask which one to keep.
- Friendly pages for a missing app, article, or address. The API still returns
  JSON.
- Fix the "wants to microphone" wording.

**Done when** a visitor on a phone or a computer can go home → game → home, and
can sign in from a game without losing their place or progress.

### 2. Make it safe to invite people

- Curator: one server setting names the curator's username. Only that account can
  hide apps, read reports, and choose staff picks.
- Report: a link on every game, with a short reason. No account needed. Length and
  rate are limited.
- Hide: the app leaves the arcade and its page and files stop loading for everyone
  but its owner, who sees that it was hidden. Updating the app does not unhide it.
- `/rules`, linked from the footer, signup, and publishing.
- Signup says that usernames are public and that a lost password cannot be reset.
- Signup rejects a name that differs from an existing one only by capital letters.
- Publishing warns that anyone can read a public app's code, so it must not
  contain passwords or API keys.

**Done when** a stranger can report an app and the curator can hide it without
touching the server.

### 3. Give makers a path and a home

Before release, existing makers are told that their usernames will be public.

- `/make`: get Homestead, build with your AI, publish. It shows only the newest
  version that has a download for the visitor's system. On a phone it offers "Copy
  link for later".
- "Put your app here" in the header and as the last card in the arcade.
- "by <name>" on cards and in the game bar.
- `/by/<name>`: public apps for everyone; upload, visibility labels, permissions,
  and delete for the owner. A one-line bio is optional.
- Update an existing app from the website, keeping its address and saved data.
- After a public publish: "Your app is in the arcade!" with Play and Copy link.
  Link-only and private apps get wording that fits them.
- After a game: "More from <name>", only when there is more.
- Correct `main.purpose` and the README: nothing leaves your machine unless you
  publish it.

**Done when** a new maker can get from the home page to a shared link without
help, and can update that app without creating a second listing.

### 4. Connect the blog to the makers

- `/posts` lists every article, newest first. Add Blog to the header.
- An article can name an app, which appears in it as a playable card. If the app is
  gone or no longer public, the card is left out.
- That app's game page links back: "Rivet wrote about this".
- Every article ends with a way back to the arcade.
- Rivet writes about makers, with their agreement.

**Done when** a reader can go article → game → article without the home page.

### 5. Let people respond

- "👏 Nice": one per person per app, signed in, and it can be taken back.
- Makers see their claps on their own page.
- Staff pick: the curator chooses one app for the top of the arcade.
- "New" tag on apps published in the last 14 days.

The app's existing `description` is where a maker says why they made it. It needs
no new field.

**Done when** a maker can come back and see that someone liked their app.

## Checking that it works

After steps 1 and 3, show the home page to three people for five seconds. Ask what
the site is and what they could do there.

- After step 1 we want to hear "an arcade".
- After step 3 we also want to hear "I could put mine here".

If we do not hear it, fix the home page before starting the next step.

## For the human

- Remove the spare Pulse listings. `pulse-demo-3` and `pulse-demo-4` serve
  identical pages.
- Give Space Opera Simulator and fancy their own icon, colors, and description.
- Before step 2: choose the curator account, set it on the server, and approve the
  text of `/rules`.
- Before step 3: tell existing makers that usernames become public.

## Not now

- Comments, follows, chat, leaderboards, and play counts. They look empty with few
  members, and comments need moderating.
- Email and password reset.
- Display names. Usernames are the public names.

Carried over from the previous plan, which is in git history:

- Dropping an `.egg` into the desktop app or a browser to play it.
- An automatic scan for API keys before publishing. Step 2 only warns.
- Known gap: a determined app may still reach WebRTC through a child frame's window
  reference. Closing it needs browser-level control or a stricter app frame.
