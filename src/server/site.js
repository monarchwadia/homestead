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
  $("message").textContent = message;
}

async function refresh() {
  try {
    const me = await api("/api/me");
    $("signed-out").hidden = true;
    $("signed-in").hidden = false;
    $("who").textContent = me.username;
    const list = await api("/api/apps");
    $("apps").replaceChildren();
    for (const app of list) {
      const row = document.createElement("li");
      const play = document.createElement("a");
      play.href = app.url;
      play.textContent = app.name;
      const embed = document.createElement("code");
      embed.textContent = `<iframe src="${app.embedUrl}"></iframe>`;
      row.append(play, " ", embed);
      $("apps").append(row);
    }
  } catch {
    $("signed-out").hidden = false;
    $("signed-in").hidden = true;
  }
}

$("signup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/signup", {
      method: "POST",
      body: JSON.stringify({ username: $("signup-username").value, password: $("signup-password").value }),
    });
    show("Account created.");
    await refresh();
  } catch (error) {
    show(error.message);
  }
});

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ username: $("login-username").value, password: $("login-password").value }),
    });
    show("Signed in.");
    await refresh();
  } catch (error) {
    show(error.message);
  }
});

$("publish-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = $("publish-file").files[0];
  if (!file) return show("Choose an .egg file first.");
  try {
    const response = await fetch("/api/apps", { method: "POST", body: await file.arrayBuffer() });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Publish failed.");
    show("Published: " + data.url);
    await refresh();
  } catch (error) {
    show(error.message);
  }
});

refresh();
