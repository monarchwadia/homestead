// d~start(+site_script, :server.homepage, :server.make)
const $ = (id) => document.getElementById(id);

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

function show(message) {
  const el = $("message");
  el.textContent = message;
  el.className = message ? "toast" : "";
}

async function openCapabilities(app) {
  const dialog = $("capabilities-dialog");
  const list = $("capabilities-list");
  $("capabilities-title").textContent = `Permissions — ${app.name}`;
  const render = async () => {
    const data = await api(`/api/apps/${encodeURIComponent(app.id)}/capabilities`);
    list.replaceChildren();
    if (data.description) {
      const intro = document.createElement("p");
      intro.className = "app-description";
      intro.textContent = data.description;
      list.append(intro);
    }
    if (!data.rows.length) {
      const empty = document.createElement("p");
      empty.textContent = "This app has not asked for any permissions.";
      list.append(empty);
      return;
    }
    for (const row of data.rows) {
      const item = document.createElement("div");
      item.className = "permission-row";
      const icon = document.createElement("span");
      icon.textContent = row.icon;
      const text = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = row.label;
      const description = document.createElement("p");
      description.textContent = row.description;
      text.append(title, description);
      if (row.name === "connect" && data.origins && data.origins.length) {
        const origins = document.createElement("ul");
        for (const origin of data.origins) {
          const entry = document.createElement("li");
          entry.textContent = origin;
          origins.append(entry);
        }
        text.append(origins);
      }
      const actions = document.createElement("div");
      const reset = document.createElement("button");
      reset.type = "button";
      reset.textContent = "Reset";
      reset.addEventListener("click", async () => {
        await api(`/api/apps/${encodeURIComponent(app.id)}/capabilities`, {
          method: "POST",
          body: JSON.stringify({ capability: row.name, action: "reset" }),
        });
        await render();
      });
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.textContent = row.granted ? "Allowed" : "Off";
      toggle.addEventListener("click", async () => {
        await api(`/api/apps/${encodeURIComponent(app.id)}/capabilities`, {
          method: "POST",
          body: JSON.stringify({ capability: row.name, action: row.granted ? "revoke" : "grant" }),
        });
        await render();
      });
      actions.append(reset, toggle);
      item.append(icon, text, actions);
      list.append(item);
    }
  };
  await render();
  if (!dialog.open) dialog.showModal();
}

/** One link filling the whole arcade card, with an emoji, title, description, and Play label. */
function publicCard(app) {
  const row = document.createElement("li");
  const card = app.card || {
    title: app.name, emoji: "🏡", textColor: "#e6edf3", bgColor: "#161b22", borderColor: "#30363d",
  };
  row.className = "app-card";
  row.style.color = card.textColor;
  row.style.background = card.bgColor;
  row.style.borderColor = card.borderColor;
  const link = document.createElement("a");
  link.className = "app-card-link";
  link.href = app.url;
  const emoji = document.createElement("span");
  emoji.className = "app-emoji";
  emoji.textContent = card.emoji;
  const title = document.createElement("strong");
  title.textContent = card.title || app.name;
  const description = document.createElement("p");
  description.className = "app-description";
  description.textContent = app.description || "";
  const play = document.createElement("span");
  play.className = "play-label";
  play.textContent = "Play";
  link.append(emoji, title, description, play);
  row.append(link);
  if (app.owner) {
    const by = document.createElement("a");
    by.className = "app-by";
    by.href = `/by/${encodeURIComponent(app.owner)}`;
    by.textContent = `by ${app.owner}`;
    row.append(by);
  }
  return row;
}

function inviteCard() {
  const row = document.createElement("li");
  row.className = "app-card invite-card";
  const link = document.createElement("a");
  link.className = "app-card-link";
  link.href = "/make";
  const title = document.createElement("strong");
  title.textContent = "Put your app here";
  const note = document.createElement("p");
  note.className = "app-description";
  note.textContent = "Build one with Homestead and publish it.";
  link.append(title, note);
  row.append(link);
  return row;
}

/** The card every app list shows: emoji, linked title, and description, in the app's colors. */
function appCard(app) {
  const row = document.createElement("li");
  const card = app.card || {
    title: app.name, emoji: "🏡", textColor: "#e6edf3", bgColor: "#161b22", borderColor: "#30363d",
  };
  const emoji = document.createElement("span");
  emoji.className = "app-emoji";
  emoji.textContent = card.emoji;
  row.style.color = card.textColor;
  row.style.background = card.bgColor;
  row.style.borderColor = card.borderColor;
  const title = document.createElement("strong");
  title.textContent = card.title || app.name;
  const description = document.createElement("p");
  description.className = "app-description";
  description.textContent = app.description || "";
  return { row, parts: [emoji, title, description] };
}

async function refresh() {
  if (!$("signed-in")) return;
  try {
    const me = await api("/api/me");
    if ($("signed-out")) $("signed-out").hidden = true;
    if ($("signed-in")) $("signed-in").hidden = false;
    $("who").textContent = me.username;
    const list = await api("/api/apps");
    $("apps").replaceChildren();
    if (!list.length) {
      const empty = document.createElement("li");
      empty.className = "empty";
      empty.textContent = "No apps yet. Publish an egg above.";
      $("apps").append(empty);
    }
    for (const app of list) {
      const { row, parts } = appCard(app);
      const open = document.createElement("a");
      open.className = "button";
      open.href = app.url;
      open.textContent = "Open";
      const copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = "Copy link";
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(app.url);
          show("Link copied.");
        } catch {
          show(app.url);
        }
      });
      const permissions = document.createElement("button");
      permissions.type = "button";
      permissions.textContent = "Permissions";
      permissions.addEventListener("click", () => openCapabilities(app));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        const title = app.card?.title || app.name;
        if (!confirm(`Delete "${title}" for everyone? This removes its saved data and permissions and cannot be undone.`)) return;
        try {
          await api(`/api/apps/${encodeURIComponent(app.id)}`, { method: "DELETE" });
          show(`Deleted ${title}.`);
          await refresh();
        } catch (error) {
          show(`Could not delete ${title}: ${error.message}`);
        }
      });
      const visibility = document.createElement("span");
      visibility.className = "visibility";
      visibility.textContent = app.hidden
        ? "Hidden from the arcade"
        : app.visibility === "link" ? "Private link" : app.visibility === "private" ? "Private only" : "Public";
      const claps = document.createElement("span");
      claps.className = "claps";
      claps.textContent = app.claps > 0 ? `👏 ${app.claps}` : "";
      const actions = document.createElement("div");
      actions.className = "app-actions";
      actions.append(open, copy, permissions, remove);
      row.append(...parts, visibility, claps, actions);
      $("apps").append(row);
    }
  } catch {
    if ($("signed-out")) $("signed-out").hidden = false;
    if ($("signed-in")) $("signed-in").hidden = true;
  }
}

const returnTo = document.body.dataset.return || "";
function afterAuth() {
  if (!returnTo) return false;
  window.location.assign(returnTo);
  return true;
}

if ($("signup-form")) $("signup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/signup", {
      method: "POST",
      body: JSON.stringify({ username: $("signup-username").value, password: $("signup-password").value }),
    });
    show("Account created.");
    if (afterAuth()) return;
    await refresh();
  } catch (error) {
    show(error.message);
  }
});

if ($("login-form")) $("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ username: $("login-username").value, password: $("login-password").value }),
    });
    show("Signed in.");
    if (afterAuth()) return;
    await refresh();
  } catch (error) {
    show(error.message);
  }
});

function showPublishResult(data) {
  const box = $("publish-result");
  if (!box) return;
  box.hidden = false;
  box.replaceChildren();
  const heading = document.createElement("h3");
  heading.textContent = data.visibility === "public"
    ? "Your app is in the arcade!"
    : data.visibility === "link"
      ? "Your app is ready to share by link."
      : "Your app is private. Only you can open it.";
  const play = document.createElement("a");
  play.className = "button";
  play.href = data.url;
  play.textContent = "Play";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.textContent = "Copy link";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(data.url);
      copy.textContent = "Copied!";
    } catch {
      copy.textContent = data.url;
    }
  });
  box.append(heading, play, copy);
}

if ($("publish-form")) $("publish-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = $("publish-file").files[0];
  if (!file) return show("Choose an .egg file first.");
  try {
    const response = await fetch(`/api/apps?visibility=${encodeURIComponent($("publish-mode")?.value || "public")}`, { method: "POST", body: await file.arrayBuffer() });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Publish failed.");
    show("");
    showPublishResult(data);
    await refresh();
  } catch (error) {
    show(error.message);
  }
});

if ($("capabilities-close")) $("capabilities-close").addEventListener("click", () => $("capabilities-dialog").close());

async function loadPublicApps() {
  const list = $("public-apps");
  if (!list) return;
  const note = (text) => {
    const item = document.createElement("li");
    item.textContent = text;
    list.replaceChildren(item);
  };
  try {
    const apps = await api("/api/explore");
    if (!apps.length) {
      const empty = document.createElement("li");
      empty.textContent = "No apps published yet.";
      list.replaceChildren(empty, inviteCard());
      return;
    }
    list.replaceChildren(...apps.map(publicCard), inviteCard());
  } catch {
    note("Could not load the apps. Reload the page to try again.");
    list.append(inviteCard());
  }
}

async function loadReleases() {
  const list = $("releases");
  if (!list) return;
  try {
    const data = await api("/api/releases");
    list.replaceChildren();
    if (!data.releases || !data.releases.length) {
      const item = document.createElement("li");
      item.textContent = "No downloads listed yet. Check GitHub Releases.";
      list.append(item);
      return;
    }
    const ordered = [...data.releases]
      .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")));
    const release = ordered[0];
    const item = document.createElement("li");
    const heading = document.createElement("strong");
    heading.textContent = release.version;
    item.append(heading);
    if (release.publishedAt) {
      const date = document.createElement("small");
      date.textContent = " · " + release.publishedAt.slice(0, 10);
      item.append(date);
    }
    for (const asset of release.assets) {
      const link = document.createElement("a");
      link.href = asset.url;
      link.textContent = asset.label;
      item.append(" · ", link);
    }
    list.append(item);
  } catch {
    list.replaceChildren();
    const item = document.createElement("li");
    item.textContent = "Could not load downloads from GitHub.";
    list.append(item);
  }
}

loadReleases();
loadPublicApps();
refresh();
// d~end(+site_script)
