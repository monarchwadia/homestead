import test from "node:test";
import assert from "node:assert/strict";
import type http from "node:http";
import type { AddressInfo } from "node:net";
import { request } from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer } from "./server.ts";
import { packArchive } from "../store/archive.ts";
import { POSTS, renderPost, renderPostList } from "./posts.ts";
import type { Post } from "./posts.ts";

function closeServer(server: import("node:http").Server): Promise<void> {
  return new Promise((resolve) => server.close(() => resolve()));
}

// d~start(+server_posts_test, :server.posts)
const SITE = "geekandrobot.localhost";

function get(port: number, pathname: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: pathname, headers: { host: SITE } }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

async function withServer(run: (port: number) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "homestead-posts-"));
  const server = createServer({ dataDir: dir, siteHost: SITE, appDomain: "uprising.localhost", secret: "test-secret" });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run((server.address() as AddressInfo).port);
  } finally {
    await closeServer(server);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const older: Post = { slug: "older", title: "Older", date: "2026-01-02", paragraphs: ["First.", "Second."] };
const newer: Post = { slug: "newer", title: "Newer", date: "2026-03-04", paragraphs: ["<script>alert(1)</script> & \"so on\""] };

test("a signed-out reader can open the first article and read all of it", async () => {
  await withServer(async (port) => {
    const page = await get(port, "/posts/the-man-who-broke-the-code");
    assert.equal(page.status, 200);
    assert.match(String(page.headers["content-type"]), /text\/html/);
    assert.match(page.body, /<h1>The Man Who Broke the Code<\/h1>/);
    assert.match(page.body, /By Rivet/);
    assert.match(page.body, /<time datetime="2026-12-28">December 28, 2026<\/time>/);
    assert.match(page.body, /broke some code at work/);
    assert.match(page.body, /might even try it\./);
    assert.match(page.body, /site-head/);
    assert.match(page.body, /href="\/"/);
  });
});

test("a post page runs no scripts and cannot be framed by another site", async () => {
  await withServer(async (port) => {
    const page = await get(port, "/posts/the-man-who-broke-the-code");
    const csp = String(page.headers["content-security-policy"]);
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.doesNotMatch(csp, /script-src/);
    assert.doesNotMatch(page.body, /<script/);
  });
});

test("an unknown, empty, or escaping slug is a friendly 404 page", async () => {
  await withServer(async (port) => {
    for (const slug of ["nope", "", "constructor", "..%2fserver.ts", "the-man-who-broke-the-code/extra"]) {
      const missing = await get(port, `/posts/${slug}`);
      assert.equal(missing.status, 404, slug);
      assert.match(missing.body, /Back to the arcade/, slug);
    }
  });
});

test("the front page shows the blog below the arcade and lists the three newest posts", async () => {
  await withServer(async (port) => {
    const home = await get(port, "/");
    assert.match(home.body, /<meta name="viewport"/);
    assert.match(home.body, /Play something/);
    assert.match(home.body, /From the blog/);
    assert.ok(home.body.indexOf("Play something") < home.body.indexOf("From the blog"));
    for (const post of POSTS.slice(0, 3)) assert.ok(home.body.includes(`href="/posts/${post.slug}"`), post.slug);
    assert.match(home.body, /The Man Who Broke the Code/);
  });
});

test("the post list runs newest first, shows only each first paragraph, and respects a limit", () => {
  const html = renderPostList([older, newer]);
  assert.ok(html.indexOf("/posts/newer") < html.indexOf("/posts/older"));
  assert.match(html, /First\./);
  assert.doesNotMatch(html, /Second\./);
  assert.equal(renderPostList([]), "");
  const three = renderPostList([older, newer, { ...older, slug: "third", date: "2026-02-02", title: "Third" }, { ...older, slug: "fourth", date: "2026-04-02", title: "Fourth" }], 3);
  assert.match(three, /\/posts\/fourth/);
  assert.match(three, /\/posts\/newer/);
  assert.match(three, /\/posts\/third/);
  assert.doesNotMatch(three, /\/posts\/older/);
});

test("post text is escaped in the page and in the list", () => {
  for (const html of [renderPost(newer), renderPostList([newer])]) {
    assert.doesNotMatch(html, /<script/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; &quot;so on&quot;/);
  }
});

test("every post has a unique slug, a real date, and some text", () => {
  assert.equal(new Set(POSTS.map((post) => post.slug)).size, POSTS.length);
  for (const post of POSTS) {
    assert.match(post.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(new Date(`${post.date}T00:00:00Z`).toISOString().slice(0, 10), post.date);
    assert.ok(post.paragraphs.length > 0 && post.paragraphs.every((text) => text.trim() !== ""));
  }
});

test("the blog index and an article link a public app and the game links back", async () => {
  await withServer(async (port) => {
    const base = `http://127.0.0.1:${port}`;
    const signup = await fetch(`${base}/api/signup`, { method: "POST", body: JSON.stringify({ username: "monarchwadia", password: "password123" }) });
    const cookie = String(signup.headers.get("set-cookie") ?? "").split(";")[0];
    const egg = packArchive([
      { path: "manifest.json", type: "file", data: Buffer.from(JSON.stringify({ id: "space-opera-simulator", name: "Space Opera Simulator" })) },
      { path: "app/homestead.json", type: "file", data: Buffer.from(JSON.stringify({ id: "space-opera-simulator", name: "Space Opera Simulator", description: "A galaxy to poke." })) },
      { path: "app/index.html", type: "file", data: Buffer.from("<h1>space</h1>") },
    ]);
    const published = await fetch(`${base}/api/apps`, { method: "POST", headers: { cookie }, body: egg });
    assert.equal(published.status, 201);

    const index = await get(port, "/posts");
    assert.equal(index.status, 200);
    assert.match(index.body, /From the blog/);
    assert.match(index.body, /href="\/posts\/the-man-who-broke-the-code"/);
    assert.match(index.body, /href="\/posts"/);
    assert.doesNotMatch(String(index.headers["content-security-policy"]), /script-src/);

    const oldArticle = await get(port, "/posts/the-man-who-broke-the-code");
    assert.doesNotMatch(oldArticle.body, /class="post-app-card"/);
    const article = await get(port, "/posts/initials-on-the-checklist");
    assert.match(article.body, /class="post-app-card"/);
    assert.match(article.body, /href="\/monarchwadia\/space-opera-simulator"/);
    assert.match(article.body, /A galaxy to poke\./);
    assert.match(article.body, /Back to the arcade/);

    const game = await get(port, "/monarchwadia/space-opera-simulator");
    assert.equal(game.status, 200);
    assert.match(game.body, /Rivet wrote about this/);
    assert.match(game.body, /href="\/posts\/initials-on-the-checklist"/);
    assert.doesNotMatch(game.body, /href="\/posts\/the-man-who-broke-the-code"/);

    const home = await get(port, "/");
    assert.match(home.body, /href="\/posts"/);

    const list = await (await fetch(`${base}/api/apps`, { headers: { cookie } })).json() as Array<{ id: string }>;
    const hide = await fetch(`${base}/api/apps/${list[0].id}/hide`, { method: "POST", headers: { cookie } });
    assert.equal(hide.status, 200);
    const afterHide = await get(port, "/posts/initials-on-the-checklist");
    assert.doesNotMatch(afterHide.body, /class="post-app-card"/);
  });
});

test("post marks render with a legend, safe links, and escaped text", () => {
  const marked: Post = {
    slug: "marked",
    title: "Marked",
    date: "2026-12-28",
    paragraphs: [
      "A [term:widget] and [try:do this](/make) and [watch:bad](javascript:alert(1)).",
      "A [link](https://example.test/page) and [other](/posts) and <script>alert(1)</script> and [term:broken](data:text/html,x).",
    ],
  };
  const html = renderPost(marked);
  assert.match(html, /<strong class="lg lg-term">widget<\/strong>/);
  assert.match(html, /<a class="lg lg-try" href="\/make">do this<\/a>/);
  assert.match(html, /<strong class="lg lg-watch">bad<\/strong>/);
  assert.doesNotMatch(html, /javascript:/);
  assert.doesNotMatch(html, /data:text/);
  assert.match(html, /<a class="inline-link" href="https:\/\/example\.test\/page">link<\/a>/);
  assert.match(html, /href="\/posts">other<\/a>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /class="legend"/);
  assert.match(html, /Word to know/);
  assert.match(html, /Something to try/);
  assert.match(html, /Something to watch out for/);
  assert.doesNotMatch(html, /<script/);
  const plain = renderPost({ slug: "plain", title: "Plain", date: "2026-12-28", paragraphs: ["Nothing marked."] });
  assert.doesNotMatch(plain, /class="legend"/);
  const onlyTerm = renderPost({ slug: "one", title: "One", date: "2026-12-28", paragraphs: ["Only a [term:word]."] });
  assert.match(onlyTerm, /Word to know/);
  assert.doesNotMatch(onlyTerm, /Something to try/);
});

test("the new article links Drift, explains rubberstamping, and is newest", async () => {
  await withServer(async (port) => {
    const index = await get(port, "/posts");
    assert.equal(index.status, 200);
    assert.match(index.body, /href="\/posts\/initials-on-the-checklist"/);
    assert.ok(index.body.indexOf("/posts/initials-on-the-checklist") < index.body.indexOf("/posts/the-man-who-broke-the-code"));
    const page = await get(port, "/posts/initials-on-the-checklist");
    assert.equal(page.status, 200);
    assert.match(page.body, /<h1>Initials on the Checklist<\/h1>/);
    assert.match(page.body, /href="https:\/\/github\.com\/SteelSprint\/Drift"/);
    assert.match(page.body, /class="legend"/);
    const paragraphs = [...page.body.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((match) => match[1]);
    assert.ok(paragraphs.length >= 4);
    assert.match(paragraphs[2], /^Rubberstamping is signing off on work without reading it/);
    assert.match(page.body, /class="lg lg-term"/);
    assert.match(page.body, /class="lg lg-try"/);
    assert.match(page.body, /class="lg lg-watch"/);
    assert.match(page.body, /By Rivet, a robot/);
    assert.doesNotMatch(page.body, /<script/);
  });
});
// d~end(+server_posts_test)
