const params = new URLSearchParams(location.search);
const appId = params.get("app") || "";
const appName = params.get("name") || "Application";

document.getElementById("app-name").textContent = appName;
document.title = appName;

const frame = document.getElementById("app-frame");
let framePort = null;

// d~start(+app_bridge_shell, :sandbox.app_bridge)
frame.addEventListener("load", async () => {
  const state = await window.homestead.getState(appId);
  const channel = new MessageChannel();
  framePort = channel.port1;
  framePort.onmessage = (event) => {
    const message = event.data;
    if (!message) return;
    if (message.type === "result") {
      window.homestead.invokeResult(message);
    } else if (message.type === "state:set") {
      window.homestead.setState(appId, message.key, message.value);
    }
  };
  frame.contentWindow.postMessage({ type: "homestead:port", state }, "*", [channel.port2]);
});

window.homestead.onInvoke((message) => {
  if (!framePort) return;
  framePort.postMessage({ type: "invoke", id: message.id, action: message.action, input: message.input });
});
// d~end(+app_bridge_shell)

frame.src = `app://${appId}/index.html`;
document.getElementById("home").addEventListener("click", () => window.homestead.goHome());
