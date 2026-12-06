const menu = document.getElementById("menu");
const newPanel = document.getElementById("new-panel");
const openPanel = document.getElementById("open-panel");
const agentPanel = document.getElementById("agent-panel");
const newName = document.getElementById("new-name");
const newError = document.getElementById("new-error");
const appList = document.getElementById("app-list");
const openEmpty = document.getElementById("open-empty");
const agentUrl = document.getElementById("agent-url");
const agentToken = document.getElementById("agent-token");

function showMenu() {
  menu.hidden = false;
  newPanel.hidden = true;
  openPanel.hidden = true;
  agentPanel.hidden = true;
  newError.hidden = true;
  newName.value = "";
}

function showPanel(name) {
  menu.hidden = true;
  newPanel.hidden = name !== "new";
  openPanel.hidden = name !== "open";
  agentPanel.hidden = name !== "agent";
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

// d~start(+agent_panel, :splash.agent_panel)
async function openAgent() {
  const info = await window.homestead.agentInfo();
  agentUrl.value = info ? info.url : "Starting…";
  agentToken.value = info ? info.token : "";
  showPanel("agent");
}

async function copyAgentConfig() {
  const info = await window.homestead.agentInfo();
  if (!info) return;

  const config = JSON.stringify(
    {
      mcpServers: {
        homestead: {
          url: info.url,
          headers: { Authorization: `Bearer ${info.token}` },
        },
      },
    },
    null,
    2
  );
  await window.homestead.copy(config);
}
// d~end(+agent_panel)

document.getElementById("new-button").addEventListener("click", openNew);
document.getElementById("open-button").addEventListener("click", openExisting);
document.getElementById("agent-button").addEventListener("click", openAgent);
document.getElementById("new-cancel").addEventListener("click", showMenu);
document.getElementById("open-cancel").addEventListener("click", showMenu);
document.getElementById("agent-back").addEventListener("click", showMenu);
document.getElementById("agent-url-copy").addEventListener("click", () => window.homestead.copy(agentUrl.value));
document.getElementById("agent-token-copy").addEventListener("click", () => window.homestead.copy(agentToken.value));
document.getElementById("agent-config").addEventListener("click", copyAgentConfig);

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
