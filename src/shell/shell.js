const params = new URLSearchParams(location.search);
const appId = params.get("app") || "";
const appName = params.get("name") || "Application";

document.getElementById("app-name").textContent = appName;
document.title = appName;
document.getElementById("app-frame").src = `app://${appId}/index.html`;
document.getElementById("home").addEventListener("click", () => window.homestead.goHome());
