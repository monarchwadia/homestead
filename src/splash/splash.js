const menu = document.getElementById("menu");
const newPanel = document.getElementById("new-panel");
const openPanel = document.getElementById("open-panel");
const newName = document.getElementById("new-name");
const newError = document.getElementById("new-error");
const appList = document.getElementById("app-list");
const openEmpty = document.getElementById("open-empty");

function showMenu() {
  menu.hidden = false;
  newPanel.hidden = true;
  openPanel.hidden = true;
  newError.hidden = true;
  newName.value = "";
}

function showPanel(name) {
  menu.hidden = true;
  newPanel.hidden = name !== "new";
  openPanel.hidden = name !== "open";
}

function openNew() {
  showPanel("new");
  newName.focus();
}

async function openExisting() {
  const apps = await window.homestead.listApps();

  appList.replaceChildren();
  openEmpty.hidden = apps.length > 0;

  for (const app of apps) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "app-item";
    button.textContent = app.name;
    button.addEventListener("click", () => window.homestead.openApp(app.id));
    item.appendChild(button);
    appList.appendChild(item);
  }

  showPanel("open");
}

document.getElementById("new-button").addEventListener("click", openNew);
document.getElementById("open-button").addEventListener("click", openExisting);
document.getElementById("new-cancel").addEventListener("click", showMenu);
document.getElementById("open-cancel").addEventListener("click", showMenu);

document.getElementById("new-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = newName.value.trim();
  if (!name) {
    newError.textContent = "Enter a name for your application.";
    newError.hidden = false;
    return;
  }

  try {
    await window.homestead.createApp(name);
  } catch (error) {
    newError.textContent = error?.message || "Something went wrong.";
    newError.hidden = false;
  }
});
