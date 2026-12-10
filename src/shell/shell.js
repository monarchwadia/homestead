const params = new URLSearchParams(location.search);
const appId = params.get("app") || "";
const appName = params.get("name") || "Application";

document.getElementById("app-name").textContent = appName;
document.title = appName;

const frame = document.getElementById("app-frame");
let framePort = null;
let dialogOpen = false;

// d~start(+broken_screen, :store.broken)
if (params.get("status") === "broken") {
  frame.remove();
  const reason = params.get("reason") || "This application cannot start.";
  const screen = document.createElement("div");
  screen.id = "broken";
  screen.style.cssText =
    "display:grid;place-items:center;height:calc(100vh - 44px);color:#e6edf3;font-family:system-ui,sans-serif;text-align:center;padding:2rem";
  const box = document.createElement("div");
  const heading = document.createElement("h1");
  heading.textContent = "broken :-(";
  heading.style.cssText = "margin:0 0 .5rem;font-size:2rem";
  const detail = document.createElement("p");
  detail.textContent = reason;
  detail.style.cssText = "color:#9da7b3;max-width:32rem";
  const ask = document.createElement("p");
  ask.textContent = "Ask the agent to fix this application.";
  ask.style.cssText = "color:#9da7b3";
  box.append(heading, detail, ask);
  screen.append(box);
  document.body.append(screen);
}
// d~end(+broken_screen)

// d~start(+shell_confirm_dialog, :sandbox.confirmation)
function openDialog(title, content) {
  if (dialogOpen) return Promise.resolve({ ok: false, error: "A dialog is already open." });
  dialogOpen = true;
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    overlay.id = "confirm-overlay";
    overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.55);display:grid;place-items:center;z-index:10";

    const box = document.createElement("div");
    box.style.cssText =
      "background:#161b22;color:#e6edf3;padding:1.25rem 1.5rem;border-radius:10px;max-width:28rem;font-family:system-ui,sans-serif";
    const heading = document.createElement("h2");
    heading.textContent = title;
    heading.style.cssText = "margin:0 0 .5rem;font-size:1.1rem";
    const body = document.createElement("p");
    body.textContent = content;
    body.style.cssText = "margin:0 0 1rem;color:#9da7b3";

    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:.5rem;justify-content:flex-end";
    const cancel = document.createElement("button");
    cancel.id = "confirm-cancel";
    cancel.textContent = "Cancel";
    const ok = document.createElement("button");
    ok.id = "confirm-ok";
    ok.textContent = "OK";

    const finish = (result) => {
      overlay.remove();
      dialogOpen = false;
      resolve(result);
    };
    cancel.addEventListener("click", () => finish({ ok: false }));
    ok.addEventListener("click", () => finish({ ok: true }));

    row.append(cancel, ok);
    box.append(heading, body, row);
    overlay.append(box);
    document.body.append(overlay);
  });
}
// d~end(+shell_confirm_dialog)

window.homestead.onConfirm(async (message) => {
  const result = await openDialog(message.title, message.content);
  window.homestead.confirmResult({ id: message.id, ok: result.ok, error: result.error });
});

// d~start(+app_bridge_shell, :sandbox.app_bridge)
frame.addEventListener("load", async () => {
  const state = await window.homestead.getState(appId);
  const capabilities = await window.homestead.appCapabilities(appId);
  const channel = new MessageChannel();
  framePort = channel.port1;
  framePort.onmessage = async (event) => {
    const message = event.data;
    if (!message) return;
    if (message.type === "result") {
      window.homestead.invokeResult(message);
    } else if (message.type === "state:set") {
      window.homestead.setState(appId, message.key, message.value);
    } else if (message.type === "confirm") {
      const result = await openDialog(message.title, message.content);
      framePort.postMessage({ type: "confirm-result", id: message.id, ok: result.ok, error: result.error });
    } else if (message.type === "capability") {
      try {
        const capabilityState = await window.homestead.requestCapability(message.name);
        framePort.postMessage({ type: "capability-result", id: message.id, state: capabilityState });
      } catch (error) {
        framePort.postMessage({
          type: "capability-result",
          id: message.id,
          error: String((error && error.message) || error),
        });
      }
    } else if (message.type === "save") {
      try {
        const result = await window.homestead.saveFile(message.name, message.mimeType, message.data);
        framePort.postMessage({ type: "save-result", id: message.id, ok: true, value: result });
      } catch (error) {
        framePort.postMessage({
          type: "save-result",
          id: message.id,
          ok: false,
          error: String((error && error.message) || error),
        });
      }
    } else if (message.type === "error") {
      window.homestead.appError(appId, message.message);
    }
  };
  frame.contentWindow.postMessage(
    { type: "homestead:port", state, capabilities, app: { id: appId, name: appName } },
    "*",
    [channel.port2],
  );
});

window.homestead.onInvoke((message) => {
  if (!framePort) return;
  framePort.postMessage({ type: "invoke", id: message.id, action: message.action, input: message.input });
});

window.homestead.onCapabilityChanged((message) => {
  if (!framePort) return;
  framePort.postMessage({ type: "capability-changed", name: message.name, state: message.state });
});
// d~end(+app_bridge_shell)

if (params.get("status") !== "broken") {
  frame.src = `app://${appId}/index.html`;
}
document.getElementById("home").addEventListener("click", () => window.homestead.goHome());
// d~start(+recording_indicator, :sandbox.recording_indicator)
const recordingBadge = document.getElementById("recording");
window.homestead.onRecording((message) => {
  recordingBadge.hidden = message.active !== true;
});
// d~end(+recording_indicator)

document.getElementById("permissions").addEventListener("click", () => window.homestead.openPermissions());
document.getElementById("devtools").addEventListener("click", () => window.homestead.toggleDevTools());
