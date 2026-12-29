const grid = document.getElementById("tray-grid");
const dialog = document.getElementById("dialog");

const SYSTEM = [
  { key: "new", icon: "🥚", title: "New app" },
  { key: "import", icon: "📥", title: "Import app" },
  { key: "connect", icon: "🔌", title: "Connect helper" },
  { key: "help", icon: "🧑‍🌾", title: "Help" },
  { key: "archives", icon: "📦", title: "Archives" },
  { key: "privacy", icon: "🔒", title: "Privacy" },
];

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const child of children) node.append(child);
  return node;
}

function toast(text) {
  const note = el("div", { className: "toast", textContent: text });
  document.body.append(note);
  setTimeout(() => note.remove(), 2600);
}

function openSheet(title, build) {
  dialog.replaceChildren();
  const sheet = el("div", { className: "sheet" });
  const close = () => dialog.close();
  sheet.append(el("h2", { textContent: title }));
  build(sheet, close);
  dialog.append(sheet);
  dialog.showModal();
}

// d~start(+splash_account_control, :splash.account_control)
const accountButton = document.getElementById("account-button");

async function renderAccount() {
  const account = await window.homestead.account();
  accountButton.hidden = false;
  accountButton.textContent = account ? account.username : "Sign in";
  accountButton.title = account ? `Signed in as ${account.username}` : "Sign in to geekandrobot";
  await renderPublished(account);
  return account;
}

function ipcErrorMessage(error, fallback) {
  return error?.message?.replace(/^Error invoking remote method '[^']+': Error: /, "") || fallback;
}

function openSignIn(reason = "") {
  openSheet("Sign in", (sheet, close) => {
    const user = el("input", { type: "text", placeholder: "username", autocomplete: "username", spellcheck: false });
    const userLabel = el("label", { textContent: "Site username" });
    userLabel.append(user);
    const pass = el("input", { type: "password", placeholder: "password", autocomplete: "current-password" });
    const passLabel = el("label", { textContent: "Site password" });
    passLabel.append(pass);
    const error = el("p", { className: "error", textContent: reason });
    const signIn = el("button", { className: "primary", type: "button", textContent: "Sign in" });
    signIn.addEventListener("click", async () => {
      signIn.disabled = true;
      error.textContent = "Signing in…";
      try {
        await window.homestead.signIn(user.value, pass.value);
        close();
        await renderAccount();
      } catch (caught) {
        error.textContent = ipcErrorMessage(caught, "Could not sign in.");
        signIn.disabled = false;
      }
    });
    const cancel = el("button", { type: "button", textContent: "Cancel" });
    cancel.addEventListener("click", close);
    const createAccount = el("button", { type: "button", textContent: "Create account" });
    createAccount.addEventListener("click", () => openSignUp());
    sheet.append(userLabel, passLabel, error, el("div", { className: "row" }, [cancel, signIn]), createAccount);
    setTimeout(() => user.focus(), 0);
  });
}

async function openAccount() {
  const account = await window.homestead.account();
  if (account) openSignOut(account);
  else openSignIn();
}

function openSignOut(account) {
  openSheet("Account", (sheet, close) => {
    sheet.append(el("p", { textContent: `Signed in as ${account.username}.` }));
    const signOut = el("button", { className: "primary", type: "button", textContent: "Sign out" });
    signOut.addEventListener("click", async () => {
      await window.homestead.signOut();
      close();
      await renderAccount();
    });
    const closeButton = el("button", { type: "button", textContent: "Close" });
    closeButton.addEventListener("click", close);
    sheet.append(el("div", { className: "row" }, [closeButton, signOut]));
  });
}

function openSignUp() {
  openSheet("Create account", (sheet, close) => {
    const notice = el("p", {
      textContent:
        "Usernames are public, and a lost password cannot be reset. Be kind, and do not publish spam, malware, or apps that collect data about visitors.",
    });
    const user = el("input", { type: "text", placeholder: "username", autocomplete: "username", spellcheck: false });
    const userLabel = el("label", { textContent: "Username" });
    userLabel.append(user);
    const pass = el("input", { type: "password", placeholder: "password", autocomplete: "new-password" });
    const passLabel = el("label", { textContent: "Password" });
    passLabel.append(pass);
    const error = el("p", { className: "error" });
    const signUp = el("button", { className: "primary", type: "button", textContent: "Sign up" });
    signUp.addEventListener("click", async () => {
      signUp.disabled = true;
      error.textContent = "Creating account…";
      try {
        await window.homestead.signUp(user.value, pass.value);
        close();
        await renderAccount();
      } catch (caught) {
        error.textContent = ipcErrorMessage(caught, "Could not create the account.");
        signUp.disabled = false;
      }
    });
    const cancel = el("button", { type: "button", textContent: "Cancel" });
    cancel.addEventListener("click", close);
    sheet.append(notice, userLabel, passLabel, error, el("div", { className: "row" }, [cancel, signUp]));
    setTimeout(() => user.focus(), 0);
  });
}

accountButton.addEventListener("click", () => openAccount());
// d~end(+splash_account_control)

// d~start(+splash_published_apps, :splash.published_apps, :manage-apps.own_published_apps)
const PUBLISHED_VISIBILITY_LABELS = {
  public: "Public",
  link: "Private link",
  private: "Private only",
};

let publishedRenderCount = 0;

function publishedCard(app) {
  const card = app.card;
  const title = card.title || app.name;
  const node = el("article", { className: "published-card" });
  node.style.background = card.bgColor;
  node.style.color = card.textColor;
  node.style.borderColor = card.borderColor;
  node.append(el("span", { className: "published-emoji", textContent: card.emoji }));
  node.append(el("strong", { className: "published-title", textContent: title }));
  if (app.description) node.append(el("p", { className: "published-description", textContent: app.description }));
  const visibility = app.hidden ? "Hidden from the arcade" : PUBLISHED_VISIBILITY_LABELS[app.visibility] || "Public";
  node.append(el("span", { className: "published-visibility", textContent: visibility }));
  if (app.claps > 0) node.append(el("span", { className: "published-claps", textContent: `👏 ${app.claps}` }));
  else node.append(el("span", { className: "published-claps", textContent: "" }));
  const actions = el("div", { className: "published-actions" });
  const open = el("button", { type: "button", textContent: "Open" });
  open.addEventListener("click", async () => {
    try {
      await window.homestead.openPublished(app.url);
    } catch (caught) {
      toast(ipcErrorMessage(caught, "Could not open the app."));
    }
  });
  const copy = el("button", { type: "button", textContent: "Copy link" });
  copy.addEventListener("click", async () => {
    await window.homestead.copy(app.url);
    toast("Link copied.");
  });
  const permissions = el("button", { type: "button", textContent: "Permissions" });
  permissions.addEventListener("click", () => openPublishedPermissions(app));
  const remove = el("button", { type: "button", textContent: "Delete" });
  remove.addEventListener("click", async () => {
    if (!window.confirm(`Delete "${title}" for everyone? This removes its saved data and permissions and cannot be undone.`)) return;
    try {
      await window.homestead.deletePublished(app.id);
      toast(`Deleted ${title}.`);
      await renderPublished();
    } catch (caught) {
      toast(`Could not delete ${title}: ${ipcErrorMessage(caught, "Could not delete.")}`);
    }
  });
  actions.append(open, copy, permissions, remove);
  node.append(actions);
  return node;
}

async function renderPublished(account) {
  const renderId = ++publishedRenderCount;
  const note = document.getElementById("published-note");
  const list = document.getElementById("published-apps");
  const current = account === undefined ? await window.homestead.account() : account;
  if (renderId !== publishedRenderCount) return;
  list.replaceChildren();
  if (!current) {
    note.textContent = "Sign in to see your published apps.";
    return;
  }
  note.textContent = "Loading published apps…";
  let apps;
  try {
    apps = await window.homestead.publishedApps();
  } catch (caught) {
    if (renderId !== publishedRenderCount) return;
    const message = ipcErrorMessage(caught, "Could not load published apps. Try again.");
    note.textContent = message;
    if (message === "Your sign-in expired. Sign in again to continue.") await renderAccount();
    return;
  }
  if (renderId !== publishedRenderCount) return;
  note.textContent = apps.length ? "" : "No published apps yet. Publish an app from its card menu.";
  list.replaceChildren(...apps.map(publishedCard));
}
// d~end(+splash_published_apps)

// d~start(+splash_published_permissions, :splash.published_permissions, :manage-apps.published_permissions)
function openPublishedPermissions(app) {
  openSheet(`Permissions — ${app.name}`, (sheet, close) => {
    const list = el("div", { className: "permission-list" });
    const error = el("p", { className: "error" });
    const closeButton = el("button", { type: "button", textContent: "Close" });
    closeButton.addEventListener("click", close);

    const refresh = async () => {
      let data;
      try {
        data = await window.homestead.publishedPermissions(app.id);
      } catch (caught) {
        error.textContent = ipcErrorMessage(caught, "Could not load permissions. Try again.");
        return;
      }
      error.textContent = "";
      list.replaceChildren();
      if (data.description) list.append(el("p", { className: "permission-description", textContent: data.description }));
      if (data.rows.length === 0) {
        list.append(el("p", { textContent: "This app has not asked for any permissions." }));
        return;
      }
      for (const row of data.rows) {
        const text = el("div", { className: "permission-text" }, [
          el("strong", { textContent: row.label }),
          el("p", { textContent: row.description }),
        ]);
        if (row.name === "connect" && data.origins.length) {
          const origins = el("ul", { className: "permission-origins" });
          for (const origin of data.origins) origins.append(el("li", { textContent: origin }));
          text.append(origins);
        }
        const reset = el("button", { className: "permission-reset", type: "button", textContent: "Reset" });
        const toggle = el("button", { type: "button", textContent: row.granted ? "Allowed" : "Off" });
        const change = async (action) => {
          reset.disabled = true;
          toggle.disabled = true;
          try {
            await window.homestead.setPublishedPermission(app.id, row.name, action);
            await refresh();
          } catch (caught) {
            error.textContent = ipcErrorMessage(caught, "Could not change the permission. Try again.");
            reset.disabled = false;
            toggle.disabled = false;
          }
        };
        reset.addEventListener("click", () => change("reset"));
        toggle.addEventListener("click", () => change(row.granted ? "revoke" : "grant"));
        list.append(
          el("div", { className: "permission-row" }, [
            el("span", { className: "permission-icon", textContent: row.icon }),
            text,
            el("div", { className: "permission-actions" }, [reset, toggle]),
          ]),
        );
      }
    };

    sheet.append(list, error, el("div", { className: "row" }, [closeButton]));
    refresh();
  });
}
// d~end(+splash_published_permissions)

// d~start(+splash_tray, :splash.launch_menu)
const appCards = new Map();

function closeCardMenus() {
  for (const menu of document.querySelectorAll(".card-menu:not([hidden])")) {
    menu.hidden = true;
    const card = menu.closest(".card.app");
    if (card) card.classList.remove("menu-open");
    const trigger = card?.querySelector(".card-menu-button");
    if (trigger) trigger.setAttribute("aria-expanded", "false");
  }
}

document.addEventListener("click", closeCardMenus);
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const open = document.querySelector(".card-menu:not([hidden])");
  if (!open) return;
  const trigger = open.closest(".card.app")?.querySelector(".card-menu-button");
  closeCardMenus();
  trigger?.focus();
});

async function render() {
  if (!grid.querySelector(".card.system")) {
    for (const card of SYSTEM) grid.append(systemCard(card));
  }
  const apps = (await window.homestead.listApps()).filter((app) => !app.archived);
  const overview = await window.homestead.permissionsOverview().catch(() => []);
  const rowsById = new Map(overview.map((entry) => [entry.id, entry.rows]));
  const recordingApps = overview.filter((entry) => entry.recording);
  const chip = document.getElementById("recording-chip");
  if (recordingApps.length > 0) {
    chip.hidden = false;
    chip.textContent = `● Recording: ${recordingApps.map((entry) => entry.name).join(", ")}`;
  } else {
    chip.hidden = true;
  }
  const seen = new Set();
  for (const app of apps) {
    seen.add(app.id);
    const rows = rowsById.get(app.id) || [];
    const entry = appCards.get(app.id);
    if (entry) {
      entry.current.app = app;
      applyCard(entry.node, app.card);
      applyPermissions(entry.node, rows);
    } else {
      const created = createAppCard(app);
      appCards.set(app.id, created);
      applyPermissions(created.node, rows);
      grid.append(created.node);
    }
  }
  for (const [id, entry] of appCards) {
    if (!seen.has(id)) {
      entry.node.remove();
      appCards.delete(id);
    }
  }
}

function systemCard(card) {
  const button = el("button", { className: "card system", type: "button" });
  button.append(el("span", { className: "card-emoji", textContent: card.icon }));
  button.append(el("span", { className: "card-title", textContent: card.title }));
  button.addEventListener("click", () => {
    if (card.key === "new") openNewApp();
    else if (card.key === "import") openImport();
    else if (card.key === "connect") openConnect();
    else if (card.key === "archives") openArchives();
    else if (card.key === "privacy") openPrivacy();
    else openHelp();
  });
  return button;
}

function createAppCard(app) {
  const current = { app };
  const node = el("div", { className: "card app", role: "button", tabIndex: 0 });
  node.append(el("span", { className: "card-emoji" }));
  node.append(el("span", { className: "card-title" }));
  node.append(el("span", { className: "card-tags" }));
  applyCard(node, app.card);
  const menuId = `card-menu-${app.id}`;
  const menu = el("div", { className: "card-menu", role: "menu", id: menuId });
  menu.hidden = true;
  menu.addEventListener("click", (event) => event.stopPropagation());
  const item = (icon, label, action) => {
    const button = el("button", { className: "card-menu-item", type: "button", role: "menuitem" });
    const iconSpan = el("span", { className: "card-menu-icon", textContent: icon });
    iconSpan.setAttribute("aria-hidden", "true");
    button.append(iconSpan, el("span", { className: "card-menu-label", textContent: label }));
    button.addEventListener("click", async (event) => {
      event.stopPropagation();
      closeCardMenus();
      await action();
    });
    return button;
  };
  menu.append(
    item("🔑", "Permissions", () => openPermissions(current.app.id)),
    item("✎", "Edit card", () => openCardEditor(current, node)),
    item("☁️", "Publish to site", () => openPublish(current.app.id, current.app.name)),
    item("📤", "Export .egg", async () => {
      try {
        const result = await window.homestead.exportApp(current.app.id);
        if (!result?.canceled) toast(`Exported ${current.app.card.title}`);
      } catch (caught) {
        toast(caught?.message || "Could not export.");
      }
    }),
    item("📦", "Archive", async () => {
      await window.homestead.archiveApp(current.app.id, true);
      await render();
    }),
  );
  menu.addEventListener("keydown", (event) => {
    const items = Array.from(menu.querySelectorAll(".card-menu-item"));
    const index = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus();
    }
  });
  const menuButton = el("button", {
    className: "card-menu-button",
    type: "button",
    title: "More actions",
    textContent: "⋯",
  });
  menuButton.setAttribute("aria-label", "More actions");
  menuButton.setAttribute("aria-haspopup", "menu");
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.setAttribute("aria-controls", menuId);
  menuButton.addEventListener("click", (event) => {
    event.stopPropagation();
    const willOpen = menu.hidden;
    closeCardMenus();
    if (willOpen) {
      menu.hidden = false;
      node.classList.add("menu-open");
      menuButton.setAttribute("aria-expanded", "true");
      menu.querySelector(".card-menu-item")?.focus();
    }
  });
  node.append(menuButton, menu);
  const open = () => window.homestead.openApp(current.app.id);
  node.addEventListener("click", open);
  node.addEventListener("keydown", (event) => {
    if (event.target !== node) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });
  return { node, current };
}
// d~end(+splash_tray)

// d~start(+splash_live, :splash.live_cards)
function applyCard(node, card) {
  node.style.background = card.bgColor;
  node.style.color = card.textColor;
  node.style.borderColor = card.borderColor;
  node.querySelector(".card-emoji").textContent = card.emoji;
  node.querySelector(".card-title").textContent = card.title;
}
// d~end(+splash_live)

// d~start(+splash_capability_tags, :splash.capability_tags)
function applyPermissions(node, rows) {
  const tags = node.querySelector(".card-tags");
  if (!tags) return;
  tags.replaceChildren();
  for (const row of rows) {
    if (!row.declared && !row.granted) continue;
    const tag = el("span", {
      className: `tag${row.granted ? " on" : ""}${row.declared ? "" : " undeclared"}`,
    });
    tag.append(el("span", { className: "tag-dot" }));
    tag.append(el("span", { textContent: `${row.icon} ${row.label}` }));
    tags.append(tag);
  }
}
// d~end(+splash_capability_tags)

// d~start(+splash_publish_sheet, :splash.publish_sheet)
const VISIBILITY_LABELS = {
  public: "Public — listed on geekandrobot",
  link: "Private link — anyone with the link",
  private: "Private only — only you",
};

async function openPublish(id, name) {
  const account = await window.homestead.account();
  if (!account) {
    openSignIn();
    return;
  }
  openSheet(`Publish · ${name}`, (sheet, close) => {
    const note = el("p", { textContent: `Publishes to geekandrobot.com as ${account.username}.` });
    const details = el("div");
    const error = el("p", { className: "error" });
    const status = el("p", { role: "status", textContent: "Checking publish status…" });
    const publish = el("button", { className: "primary", type: "button", textContent: "Publish", disabled: true });
    const cancel = el("button", { type: "button", textContent: "Cancel" });
    cancel.addEventListener("click", close);
    sheet.append(note, details, status, error, el("div", { className: "row" }, [cancel, publish]));

    const isOpen = () => dialog.open && sheet.isConnected;
    async function showFailure(caught, fallback) {
      const message = ipcErrorMessage(caught, fallback);
      if (message === "Your sign-in expired. Sign in again to continue.") {
        const current = await renderAccount();
        if (!current && isOpen()) {
          close();
          openSignIn(message);
          return;
        }
      }
      if (isOpen()) error.textContent = message;
    }

    window.homestead.publishStatus(id).then((visibility) => {
      if (!isOpen()) return;
      status.hidden = true;
      let select;
      if (visibility) {
        sheet.querySelector("h2").textContent = `Update · ${name}`;
        details.append(el("p", { textContent: `Visibility: ${VISIBILITY_LABELS[visibility]}. Replaces the live version.` }));
        publish.textContent = "Update";
      } else {
        select = el("select", {}, Object.entries(VISIBILITY_LABELS).map(([value, textContent]) => el("option", { value, textContent })));
        const label = el("label", { textContent: "Visibility" }, [select]);
        details.append(label, el("p", { textContent: "Be kind. Do not publish spam, malware, or apps that collect data about visitors." }));
      }
      publish.disabled = false;
      publish.addEventListener("click", async () => {
        publish.disabled = true;
        error.textContent = "";
        status.textContent = visibility ? "Updating…" : "Publishing…";
        status.hidden = false;
        try {
          const result = await window.homestead.publishApp(id, visibility ?? select.value);
          await window.homestead.copy(result.url);
          if (isOpen()) close();
          toast(`Published and link copied: ${result.url}`);
          await renderPublished();
        } catch (caught) {
          status.hidden = true;
          await showFailure(caught, "Could not publish. Try again.");
          publish.disabled = false;
        }
      });
    }).catch((caught) => {
      status.hidden = true;
      return showFailure(caught, "Could not check publish status. Close this sheet and try again.");
    });
  });
}
// d~end(+splash_publish_sheet)

// d~start(+splash_new_app, :splash.launch_menu)
function openNewApp() {
  openSheet("New app", (sheet, close) => {
    const name = el("input", { type: "text", placeholder: "e.g. Garden Planner", autocomplete: "off", spellcheck: false });
    const label = el("label", { textContent: "Name" });
    label.append(name);
    const error = el("p", { className: "error" });
    const create = el("button", { className: "primary", type: "button", textContent: "Create" });
    create.addEventListener("click", async () => {
      try {
        await window.homestead.createApp(name.value);
        close();
        await render();
      } catch (caught) {
        error.textContent = caught?.message || "Something went wrong.";
      }
    });
    name.addEventListener("keydown", (event) => {
      if (event.key === "Enter") create.click();
    });
    const cancel = el("button", { type: "button", textContent: "Cancel" });
    cancel.addEventListener("click", close);
    sheet.append(label, error, el("div", { className: "row" }, [cancel, create]));
    setTimeout(() => name.focus(), 0);
  });
}
// d~end(+splash_new_app)

// d~start(+splash_import, :splash.launch_menu, :manage-apps.edit_app)
function openImport() {
  openSheet("Import app", (sheet, close) => {
    const note = el("p", { textContent: "Choose an .egg file, or paste an app link from the site." });
    const choose = el("button", { className: "primary", type: "button", textContent: "Choose .egg file" });
    const link = el("input", {
      id: "import-link",
      type: "url",
      placeholder: "https://geekandrobot.com/you/app/egg",
      autocomplete: "off",
      spellcheck: false,
    });
    const label = el("label", { textContent: "App link" });
    label.append(link);
    const error = el("p", { className: "error" });
    const importLink = el("button", { type: "button", textContent: "Import from link" });
    const cancel = el("button", { type: "button", textContent: "Cancel" });

    choose.addEventListener("click", async () => {
      choose.disabled = true;
      error.textContent = "";
      try {
        const result = await window.homestead.importApp();
        if (result?.canceled) {
          choose.disabled = false;
          return;
        }
        close();
        await render();
        toast(`Imported ${result.app.name}`);
      } catch (caught) {
        error.textContent = ipcErrorMessage(caught, "Could not import that app.");
        choose.disabled = false;
      }
    });
    const runImportLink = async () => {
      importLink.disabled = true;
      error.textContent = "Importing…";
      try {
        const result = await window.homestead.importAppUrl(link.value);
        close();
        await render();
        toast(`Imported ${result.name}`);
      } catch (caught) {
        error.textContent = ipcErrorMessage(caught, "Could not import that app.");
        importLink.disabled = false;
      }
    };
    importLink.addEventListener("click", runImportLink);
    link.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !importLink.disabled) importLink.click();
    });
    cancel.addEventListener("click", close);
    sheet.append(note, choose, label, error, el("div", { className: "row" }, [importLink, cancel]));
    setTimeout(() => link.focus(), 0);
  });
}
// d~end(+splash_import)

// d~start(+splash_card_editor, :splash.card_editor)
function openCardEditor(current, node) {
  openSheet(`Card · ${current.app.card.title}`, (sheet, close) => {
    const title = el("input", { type: "text", value: current.app.card.title, maxLength: 40 });
    const titleLabel = el("label", { textContent: "Title" });
    titleLabel.append(title);
    const emoji = el("input", { type: "text", value: current.app.card.emoji, maxLength: 8 });
    const emojiLabel = el("label", { textContent: "Emoji" });
    emojiLabel.append(emoji);
    sheet.append(titleLabel, emojiLabel);

    const colors = {};
    for (const [key, caption] of [
      ["textColor", "Text"],
      ["bgColor", "Fill"],
      ["borderColor", "Border"],
    ]) {
      const input = el("input", { type: "color", value: current.app.card[key] });
      colors[key] = input;
      const colorLabel = el("label", { textContent: caption });
      colorLabel.append(el("div", { className: "colorrow" }, [input]));
      sheet.append(colorLabel);
    }

    const draft = () => ({
      title: title.value,
      emoji: emoji.value,
      textColor: colors.textColor.value,
      bgColor: colors.bgColor.value,
      borderColor: colors.borderColor.value,
    });
    const preview = () => {
      current.app = { ...current.app, card: { ...current.app.card, ...draft() } };
      applyCard(node, current.app.card);
    };
    title.addEventListener("input", preview);
    emoji.addEventListener("input", preview);
    for (const input of Object.values(colors)) input.addEventListener("input", preview);

    const error = el("p", { className: "error" });
    const save = el("button", { className: "primary", type: "button", textContent: "Save" });
    save.addEventListener("click", async () => {
      try {
        await window.homestead.setAppCard(current.app.id, draft());
        close();
        await render();
      } catch (caught) {
        error.textContent = caught?.message || "Could not save.";
      }
    });
    const cancel = el("button", { type: "button", textContent: "Cancel" });
    cancel.addEventListener("click", () => {
      close();
      render();
    });
    sheet.append(error, el("div", { className: "row" }, [cancel, save]));
    setTimeout(() => title.focus(), 0);
  });
}
// d~end(+splash_card_editor)

// d~start(+splash_connection, :splash.connection)
const AGENT_INSTRUCTIONS =
  "Configure yourself with this MCP server. If you do not have the ability to configure yourself, provide instructions to the user on how to do so. If you do not support MCP servers, attempt to work with this via direct HTTP calls. If there is some other issue that prevents you from working with this MCP server, inform the human.";

function agentInstructions(url) {
  return `${AGENT_INSTRUCTIONS}\n\n${JSON.stringify({ mcpServers: { homestead: { url } } }, null, 2)}`;
}

const AGENT_STATE_LABELS = {
  attaching: (port) => `Attaching to port ${port}\u2026`,
  attached: (port) => `Attached to port ${port}`,
  unattached: () => "Not attached to a port",
  errored: (port) => `Could not attach to port ${port}`,
};

let refreshConnection = null;

function openConnect() {
  openSheet("Connect your helper", (sheet, close) => {
    const status = el("div", { className: "agent-status" });
    const dot = el("span", { className: "dot" });
    const statusText = el("span", { className: "status-text" });
    status.append(dot, statusText);
    const note = el("p", { textContent: "Show this to your AI app, or copy it and paste it in." });
    const instructions = el("textarea", { className: "instructions", readOnly: true, rows: 10, spellcheck: false });
    const copyInstructions = el("button", { className: "primary", type: "button", textContent: "Copy agent instructions" });
    const error = el("p", { className: "error" });
    const port = el("input", { type: "number", min: 0, max: 65535 });
    const portSave = el("button", { type: "button", textContent: "Save" });
    const portLabel = el("label", { textContent: "Port" });
    portLabel.append(el("div", { className: "colorrow" }, [port, portSave]));
    const advanced = el("div", { hidden: true }, [portLabel]);
    const advancedToggle = el("button", { type: "button", textContent: "Advanced" });
    advancedToggle.addEventListener("click", () => {
      advanced.hidden = !advanced.hidden;
    });
    const closeButton = el("button", { type: "button", textContent: "Close" });
    closeButton.addEventListener("click", close);

    const showStatus = async () => {
      const info = await window.homestead.agentInfo();
      const state = AGENT_STATE_LABELS[info?.state] ? info.state : "unattached";
      dot.className = `dot ${state}`;
      statusText.textContent = AGENT_STATE_LABELS[state](info?.port);
      port.value = info?.port ?? "";
      error.textContent = info?.error?.message || "";
      instructions.value = agentInstructions(info?.url || `http://127.0.0.1:${info?.port || 4323}/mcp`);
    };
    refreshConnection = showStatus;
    dialog.addEventListener("close", () => { refreshConnection = null; }, { once: true });
    copyInstructions.addEventListener("click", async () => {
      await window.homestead.copy(instructions.value);
      copyInstructions.textContent = "Copied";
      setTimeout(() => (copyInstructions.textContent = "Copy agent instructions"), 1200);
    });
    portSave.addEventListener("click", async () => {
      await window.homestead.setAgentPort(Number(port.value));
      await showStatus();
    });

    sheet.append(
      status,
      note,
      copyInstructions,
      instructions,
      error,
      advancedToggle,
      advanced,
      el("div", { className: "row" }, [closeButton])
    );
    showStatus();
  });
}
// d~end(+splash_connection)

// d~start(+splash_archives, :splash.archives)
function openArchives() {
  openSheet("Archives", (sheet, close) => {
    const list = el("div");
    const build = async () => {
      const apps = (await window.homestead.listApps()).filter((app) => app.archived);
      list.replaceChildren();
      if (apps.length === 0) list.append(el("p", { textContent: "Nothing archived." }));
      for (const app of apps) {
        const restore = el("button", { type: "button", textContent: "Restore" });
        restore.addEventListener("click", async () => {
          await window.homestead.archiveApp(app.id, false);
          await build();
          await render();
        });
        list.append(
          el("div", { className: "archive-row" }, [
            el("span", { textContent: `${app.card.emoji} ${app.card.title}` }),
            restore,
          ])
        );
      }
    };
    const closeButton = el("button", { type: "button", textContent: "Close" });
    closeButton.addEventListener("click", close);
    sheet.append(list, el("div", { className: "row" }, [closeButton]));
    build();
  });
}
// d~end(+splash_archives)

// d~start(+splash_help, :splash.help)
function openHelp() {
  openSheet("How Homestead works", (sheet, close) => {
    const steps = el("ol", { className: "steps" });
    steps.append(el("li", { textContent: "Connect your helper." }));
    steps.append(el("li", { textContent: "Make an app." }));
    steps.append(el("li", { textContent: "Open it." }));
    steps.append(el("li", { textContent: "Tell your helper what to build." }));
    const closeButton = el("button", { type: "button", textContent: "Close" });
    closeButton.addEventListener("click", close);
    sheet.append(steps, el("p", { textContent: "Everything stays on your machine." }), el("div", { className: "row" }, [closeButton]));
  });
}
// d~end(+splash_help)

// d~start(+permission_prompt, :splash.permission_prompt)
const permissionDialog = document.getElementById("permission-dialog");
const CAPABILITY_LABELS = {
  "capture.screen": "record your screen",
  "capture.mic": "hear your microphone",
  "capture.audio.system": "hear your computer's audio",
  "storage.persist": "keep saved files",
  connect: "use other websites",
};
const permissionQueue = [];
let pendingPermissionId = null;

function showPermissionPrompt(request) {
  permissionQueue.push(request);
  if (!permissionDialog.open) showNextPermission();
}

function showNextPermission() {
  const request = permissionQueue.shift();
  if (!request) return;
  pendingPermissionId = request.id;
  permissionDialog.replaceChildren();
  const sheet = el("div", { className: "sheet" });
  sheet.append(el("h2", { textContent: "Allow this app?" }));
  const capability = CAPABILITY_LABELS[request.capability] || request.capability;
  sheet.append(el("p", { textContent: `${request.appName} wants to ${capability}.` }));
  if (request.capability === "connect") {
    sheet.append(el("p", { textContent: "It will load parts of the app from these websites. They will see that you opened this app, and the app may stop working if they change or go away." }));
    if (request.origins && request.origins.length) {
      const list = el("ul", { className: "permission-origins" });
      for (const origin of request.origins) list.append(el("li", { textContent: origin }));
      sheet.append(list);
    }
  }
  const denyOnce = el("button", { type: "button", textContent: "Deny once" });
  const denyForever = el("button", { type: "button", textContent: "Never allow" });
  const allowOnce = el("button", { type: "button", textContent: "Allow once" });
  const allow = el("button", { className: "primary", type: "button", textContent: "Always allow" });
  denyOnce.addEventListener("click", () => finishPermission("deny"));
  denyForever.addEventListener("click", () => finishPermission("deny-forever"));
  allowOnce.addEventListener("click", () => finishPermission("allow-once"));
  allow.addEventListener("click", () => finishPermission("allow"));
  sheet.append(el("div", { className: "row", style: "flex-wrap:wrap" }, [denyOnce, denyForever, allowOnce, allow]));
  permissionDialog.append(sheet);
  permissionDialog.showModal();
}

function finishPermission(decision) {
  const id = pendingPermissionId;
  pendingPermissionId = null;
  if (permissionDialog.open) permissionDialog.close();
  if (id) window.homestead.permissionResult({ id, decision });
  if (permissionQueue.length) setTimeout(showNextPermission, 0);
}

permissionDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
});
// d~end(+permission_prompt)

// d~start(+source_picker, :splash.source_picker)
const sourceDialog = document.getElementById("source-dialog");
const sourceQueue = [];
let pendingSourceId = null;

function showSourcePicker(request) {
  sourceQueue.push(request);
  if (!sourceDialog.open) showNextSource();
}

function showNextSource() {
  const request = sourceQueue.shift();
  if (!request) return;
  pendingSourceId = request.id;
  sourceDialog.replaceChildren();
  const sheet = el("div", { className: "sheet source-sheet" });
  sheet.append(el("h2", { textContent: "Choose what to share" }));
  const grid = el("div", { className: "source-grid" });
  for (const source of request.sources) {
    const card = el("button", { className: "source-card", type: "button" });
    card.append(el("img", { src: source.thumbnail, alt: "" }));
    card.append(el("span", { textContent: source.name }));
    card.addEventListener("click", () => finishSource(source.id));
    grid.append(card);
  }
  sheet.append(grid);
  const cancel = el("button", { type: "button", textContent: "Cancel" });
  cancel.addEventListener("click", () => finishSource(null));
  sheet.append(el("div", { className: "row" }, [cancel]));
  sourceDialog.append(sheet);
  sourceDialog.showModal();
}

function finishSource(sourceId) {
  const id = pendingSourceId;
  pendingSourceId = null;
  if (sourceDialog.open) sourceDialog.close();
  if (id) window.homestead.sourcePickResult({ id, sourceId });
  if (sourceQueue.length) setTimeout(showNextSource, 0);
}

sourceDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  finishSource(null);
});
// d~end(+source_picker)

// d~start(+permissions_sheet, :splash.permissions_sheet)
function permissionSwitch(row, onToggle) {
  const toggle = el("button", {
    className: row.granted ? "permission-toggle on" : "permission-toggle",
    type: "button",
    title: row.granted ? "Allowed" : "Not allowed",
  });
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-checked", row.granted ? "true" : "false");
  toggle.setAttribute("aria-label", `${row.label}: ${row.granted ? "allowed" : "not allowed"}`);
  toggle.addEventListener("click", onToggle);
  return toggle;
}

async function openPermissions(appId) {
  const apps = await window.homestead.listApps();
  const app = apps.find((entry) => entry.id === appId);
  const title = app ? app.card.title : appId;
  openSheet(`Permissions · ${title}`, (sheet, close) => {
    const list = el("div", { className: "permission-list" });
    const refresh = async () => {
      const rows = await window.homestead.appPermissions(appId);
      list.replaceChildren();
      if (rows.length === 0) {
        list.append(el("p", { textContent: "This app hasn't declared any capabilities." }));
        return;
      }
      for (const row of rows) {
        const toggle = permissionSwitch(row, async () => {
          if (row.granted) await window.homestead.revokeCapability(appId, row.name);
          else await window.homestead.grantCapability(appId, row.name);
          await refresh();
        });
        const text = el("div", { className: "permission-text" }, [
          el("strong", { textContent: `${row.icon} ${row.label}` }),
          el("p", { textContent: row.description }),
        ]);
        if (row.granted && !row.declared) {
          text.append(
            el("p", {
              className: "permission-note",
              textContent: "Granted, but not declared in homestead.json.",
            }),
          );
        }
        const reset = el("button", { className: "permission-reset", type: "button", textContent: "Reset" });
        reset.addEventListener("click", async () => {
          await window.homestead.resetCapability(appId, row.name);
          await refresh();
          await render();
        });
        list.append(
          el("div", { className: "permission-row" }, [
            text,
            el("div", { className: "permission-actions" }, [reset, toggle]),
          ]),
        );
      }
    };
    const note = el("p", {
      className: "permission-note",
      textContent: "Grants apply to this machine only and are not exported with the app.",
    });
    const closeButton = el("button", { type: "button", textContent: "Close" });
    closeButton.addEventListener("click", close);
    sheet.append(list, note, el("div", { className: "row" }, [closeButton]));
    refresh();
  });
}

window.homestead.onOpenPermissions((message) => openPermissions(message.appId));
// d~end(+permissions_sheet)

// d~start(+privacy_dashboard, :splash.privacy_dashboard)
async function openPrivacy() {
  openSheet("Privacy", (sheet, close) => {
    const body = el("div", { className: "privacy-list" });
    const refresh = async () => {
      const entries = await window.homestead.permissionsOverview();
      body.replaceChildren();

      const groups = new Map();
      for (const entry of entries) {
        for (const row of entry.rows) {
          if (!row.declared && !row.granted) continue;
          if (!groups.has(row.name)) groups.set(row.name, { row, apps: [] });
          groups.get(row.name).apps.push({ entry, row });
        }
      }
      if (groups.size === 0) {
        body.append(el("p", { textContent: "No app has declared or been granted a capability." }));
        return;
      }

      for (const group of groups.values()) {
        const section = el("section", { className: "privacy-group" });
        section.append(el("h3", { textContent: `${group.row.icon} ${group.row.label}` }));
        section.append(el("p", { className: "permission-note", textContent: group.row.description }));
        for (const { entry, row } of group.apps) {
          const toggle = permissionSwitch(row, async () => {
            if (row.granted) await window.homestead.revokeCapability(entry.id, row.name);
            else await window.homestead.grantCapability(entry.id, row.name);
            await refresh();
            await render();
          });
          const actions = el("div", { className: "privacy-actions" }, [toggle]);
          if (entry.recording) {
            actions.append(el("span", { className: "recording-now", textContent: "● Recording" }));
            const stop = el("button", { type: "button", textContent: "Stop" });
            stop.addEventListener("click", async () => {
              await window.homestead.stopRecording(entry.id);
              await refresh();
              await render();
            });
            actions.append(stop);
          }
          section.append(
            el("div", { className: "privacy-row" }, [
              el("span", { className: "privacy-app", textContent: entry.name }),
              actions,
            ]),
          );
        }
        body.append(section);
      }
    };

    const closeButton = el("button", { type: "button", textContent: "Close" });
    closeButton.addEventListener("click", close);
    sheet.append(body, el("div", { className: "row" }, [closeButton]));
    refresh();
  });
}
// d~end(+privacy_dashboard)

document.getElementById("recording-chip").addEventListener("click", () => openPrivacy());

window.homestead.onPermissionRequest(showPermissionPrompt);
window.homestead.onSourcePickRequest(showSourcePicker);

window.homestead.version().then((version) => {
  document.getElementById("version").textContent = `v${version}`;
});

window.homestead.onAppsChanged(() => {
  render();
});

window.homestead.onAgentChanged(() => {
  if (refreshConnection) refreshConnection();
});

render();
renderAccount();
