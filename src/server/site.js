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

async function refresh() {
  try {
    const me = await api("/api/me");
    $("signed-out").hidden = true;
    $("signed-in").hidden = false;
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
      const play = document.createElement("a");
      play.href = app.url;
      play.textContent = card.title || app.name;
      const description = document.createElement("p");
      description.className = "app-description";
      description.textContent = app.description || "";
      const permissions = document.createElement("button");
      permissions.type = "button";
      permissions.textContent = "Permissions";
      permissions.addEventListener("click", () => openCapabilities(app));
      row.append(emoji, play, description, permissions);
      $("apps").append(row);
    }
  } catch {
    $("signed-out").hidden = false;
    $("signed-in").hidden = true;
  }
}

if ($("signup-form")) $("signup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/signup", {
      method: "POST",
      body: JSON.stringify({ username: $("signup-username").value, password: $("signup-password").value }),
    });
    show("Account created.");
    await $("capabilities-close").addEventListener("click", () => $("capabilities-dialog").close());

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
      .sort((a, b) => String(a.publishedAt || "").localeCompare(String(b.publishedAt || "")))
      .slice(-10);
    for (const release of ordered) {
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
    }
  } catch {
    list.replaceChildren();
    const item = document.createElement("li");
    item.textContent = "Could not load downloads from GitHub.";
    list.append(item);
  }
}

loadReleases();
refresh();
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
    await $("capabilities-close").addEventListener("click", () => $("capabilities-dialog").close());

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
      .sort((a, b) => String(a.publishedAt || "").localeCompare(String(b.publishedAt || "")))
      .slice(-10);
    for (const release of ordered) {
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
    }
  } catch {
    list.replaceChildren();
    const item = document.createElement("li");
    item.textContent = "Could not load downloads from GitHub.";
    list.append(item);
  }
}

loadReleases();
refresh();
  } catch (error) {
    show(error.message);
  }
});

if ($("publish-form")) $("publish-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = $("publish-file").files[0];
  if (!file) return show("Choose an .egg file first.");
  try {
    const response = await fetch("/api/apps", { method: "POST", body: await file.arrayBuffer() });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Publish failed.");
    show("Published: " + data.url);
    await $("capabilities-close").addEventListener("click", () => $("capabilities-dialog").close());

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
      .sort((a, b) => String(a.publishedAt || "").localeCompare(String(b.publishedAt || "")))
      .slice(-10);
    for (const release of ordered) {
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
    }
  } catch {
    list.replaceChildren();
    const item = document.createElement("li");
    item.textContent = "Could not load downloads from GitHub.";
    list.append(item);
  }
}

loadReleases();
refresh();
  } catch (error) {
    show(error.message);
  }
});

$("capabilities-close").addEventListener("click", () => $("capabilities-dialog").close());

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
      .sort((a, b) => String(a.publishedAt || "").localeCompare(String(b.publishedAt || "")))
      .slice(-10);
    for (const release of ordered) {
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
    }
  } catch {
    list.replaceChildren();
    const item = document.createElement("li");
    item.textContent = "Could not load downloads from GitHub.";
    list.append(item);
  }
}

loadReleases();
refresh();
