// d~start(+site_chrome, :server.site_chrome)
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** The header shared by every site page except a game page. */
export function siteHeader(user: { username: string } | null): string {
  const account = user
    ? `<a class="who" href="/make">${escapeHtml(user.username)}</a> <form class="signout" method="post" action="/signout"><button type="submit">Sign out</button></form>`
    : `<a href="/signin">Sign in</a>`;
  return `<header class="tray-head site-head">
  <a class="brand" href="/"><img class="mark" src="/icon.png" alt="" aria-hidden="true" /><span class="brand-name">geekandrobot</span></a>
  <nav class="site-nav"><a href="/">Arcade</a> · <a href="/posts">Blog</a> · <a href="/make">Put your app here</a> · ${account}</nav>
</header>`;
}
// d~end(+site_chrome)

// d~start(+safe_next, :server.signin)
/** Accepts only a path on this site; anything else returns to the arcade. */
export function safeNext(raw: string | null): string {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || /[\r\n]/.test(raw)) return "/";
  return raw;
}
// d~end(+safe_next)

// d~start(+site_error_page, :server.serving)
/** The friendly 404 page used for a missing app, post, or address. */
export function siteErrorPage(user: { username: string } | null): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Not found — geekandrobot</title><link rel="stylesheet" href="/theme.css">
<link rel="stylesheet" href="/site.css"></head><body>
${siteHeader(user)}
<main class="post-page not-found">
  <h1>We couldn't find that page</h1>
  <p>It may have been moved, or the link may be wrong.</p>
  <p><a class="button" href="/">Back to the arcade</a></p>
</main>
</body></html>`;
}
// d~end(+site_error_page)
