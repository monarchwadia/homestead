// The Homestead app SDK. The app loads it to publish actions, read and write
// its state, ask the human to confirm, and receive calls from the invisible
// shell around its frame. The shell hands over one MessagePort; the SDK answers
// calls on it with the registered handlers.
(function () {
  const handlers = new Map();
  const pendingConfirms = new Map();
  const pendingCapabilities = new Map();
  const pendingSaves = new Map();
  const readyCallbacks = [];
  const capabilityListeners = [];
  let port = null;
  let state = {};
  let capabilityStates = {};
  let ready = false;

  // d~start(+app_actions_sdk, :sandbox.app_actions)
  window.homestead = {
    action(name, handler) {
      handlers.set(name, handler);
    },
  };
  // d~end(+app_actions_sdk)

  // d~start(+app_state_sdk, :sandbox.app_state)
  window.homestead.state = {
    get(key) {
      return key === undefined ? state : state[key];
    },
    set(key, value) {
      state[key] = value;
      if (port) port.postMessage({ type: "state:set", key, value });
    },
  };
  // d~end(+app_state_sdk)

  // d~start(+app_ready_sdk, :sandbox.app_ready)
  window.homestead.onReady = function onReady(callback) {
    if (ready) {
      callback();
      return;
    }
    readyCallbacks.push(callback);
  };
  // d~end(+app_ready_sdk)

  // d~start(+app_error_sdk, :sandbox.app_errors)
  window.homestead.error = function reportError(error) {
    if (port) port.postMessage({ type: "error", message: String((error && error.message) || error) });
  };

  window.addEventListener("error", (event) => {
    window.homestead.error((event.error && event.error.message) || event.message);
  });
  window.addEventListener("unhandledrejection", (event) => {
    window.homestead.error((event.reason && event.reason.message) || event.reason);
  });
  // d~end(+app_error_sdk)

  // d~start(+app_close_sdk, :sandbox.app_close)
  const closeCallbacks = [];
  window.homestead.onClose = function onClose(callback) {
    closeCallbacks.push(callback);
  };
  window.addEventListener("beforeunload", () => {
    closeCallbacks.splice(0).forEach((callback) => callback());
  });
  // d~end(+app_close_sdk)

  // d~start(+app_confirm_sdk, :sandbox.confirmation)
  window.homestead.confirm = function confirm(title, content) {
    return new Promise((resolve, reject) => {
      if (!port) {
        reject(new Error("Homestead is not connected."));
        return;
      }
      const id = `confirm-${Math.random().toString(16).slice(2)}`;
      pendingConfirms.set(id, { resolve, reject });
      port.postMessage({ type: "confirm", id, title, content });
    });
  };
  // d~end(+app_confirm_sdk)

  // d~start(+app_capability_sdk, :sandbox.capability_consent)
  function notifyCapability(name, capabilityState) {
    capabilityStates[name] = capabilityState;
    for (const listener of capabilityListeners) listener({ name, state: capabilityState });
  }

  window.homestead.capability = function capability(name) {
    return capabilityStates[name] || "denied";
  };

  window.homestead.capabilities = function capabilities() {
    return Object.keys(capabilityStates);
  };

  window.homestead.onCapabilityChange = function onCapabilityChange(callback) {
    capabilityListeners.push(callback);
  };

  window.homestead.requestCapability = function requestCapability(name) {
    return new Promise((resolve, reject) => {
      if (!port) {
        reject(new Error("Homestead is not connected."));
        return;
      }
      const id = `capability-${Math.random().toString(16).slice(2)}`;
      pendingCapabilities.set(id, { resolve, reject, name });
      notifyCapability(name, "waiting");
      port.postMessage({ type: "capability", id, name });
    });
  };
  // d~end(+app_capability_sdk)

  // d~start(+app_save_sdk, :sandbox.write_file)
  window.homestead.saveFile = function saveFile(name, mimeType, data) {
    return new Promise((resolve, reject) => {
      if (!port) {
        reject(new Error("Homestead is not connected."));
        return;
      }
      const id = `save-${Math.random().toString(16).slice(2)}`;
      const buffer = data instanceof Uint8Array ? data.buffer : data;
      pendingSaves.set(id, { resolve, reject });
      port.postMessage({ type: "save", id, name, mimeType, data: buffer }, [buffer]);
    });
  };
  // d~end(+app_save_sdk)

  // d~start(+app_bridge_frame, :sandbox.app_bridge)
  window.addEventListener("message", (event) => {
    if (!event.data || event.data.type !== "homestead:port" || !event.ports || !event.ports[0]) {
      return;
    }
    port = event.ports[0];
    state = event.data.state || {};
    capabilityStates = event.data.capabilities || {};
    // d~start(+app_identity_sdk, :sandbox.app_identity)
    window.homestead.app = event.data.app || { id: "", name: "" };
    // d~end(+app_identity_sdk)
    ready = true;
    readyCallbacks.splice(0).forEach((callback) => callback());
    port.onmessage = (messageEvent) => {
      const message = messageEvent.data;
      if (!message) return;

      if (message.type === "confirm-result") {
        const pending = pendingConfirms.get(message.id);
        if (!pending) return;
        pendingConfirms.delete(message.id);
        if (message.ok) pending.resolve(true);
        else pending.reject(new Error(message.error || "The user canceled."));
        return;
      }

      if (message.type === "save-result") {
        const pending = pendingSaves.get(message.id);
        if (!pending) return;
        pendingSaves.delete(message.id);
        if (message.ok) pending.resolve(message.value);
        else pending.reject(new Error(message.error || "Could not save the file."));
        return;
      }

      if (message.type === "capability-result") {
        const pending = pendingCapabilities.get(message.id);
        if (!pending) return;
        pendingCapabilities.delete(message.id);
        const capabilityState = message.state;
        if (
          capabilityState === "approved" ||
          capabilityState === "denied" ||
          capabilityState === "permanently-denied"
        ) {
          notifyCapability(pending.name, capabilityState);
          pending.resolve(capabilityState);
        } else {
          pending.reject(new Error(message.error || "The capability request failed."));
        }
        return;
      }

      if (message.type === "capability-changed") {
        if (message.name && message.state) notifyCapability(message.name, message.state);
        return;
      }

      if (message.type !== "invoke") return;

      if (message.action === "__state_get") {
        const key = message.input && message.input.key;
        port.postMessage({ type: "result", id: message.id, ok: true, value: state[key] });
        return;
      }

      const handler = handlers.get(message.action);
      Promise.resolve()
        .then(() => (handler ? handler(message.input) : Promise.reject(new Error(`Unknown action: ${message.action}`))))
        .then((value) => port.postMessage({ type: "result", id: message.id, ok: true, value }))
        .catch((error) =>
          port.postMessage({ type: "result", id: message.id, ok: false, error: String((error && error.message) || error) })
        );
    };
  });
  // d~end(+app_bridge_frame)
})();
