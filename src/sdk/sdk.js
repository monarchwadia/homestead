// The Homestead app SDK. The app loads it to publish actions, read and write
// its state, and receive calls from the invisible shell around its frame. The
// shell hands over one MessagePort; the SDK answers calls on it with the
// registered handlers.
(function () {
  const handlers = new Map();
  let port = null;
  let state = {};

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

  // d~start(+app_bridge_frame, :sandbox.app_bridge)
  window.addEventListener("message", (event) => {
    if (!event.data || event.data.type !== "homestead:port" || !event.ports || !event.ports[0]) {
      return;
    }
    port = event.ports[0];
    state = event.data.state || {};
    port.onmessage = (messageEvent) => {
      const message = messageEvent.data;
      if (!message || message.type !== "invoke") return;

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
