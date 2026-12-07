// The Homestead app SDK. The app loads it to receive action calls from the
// invisible shell around its frame. The shell hands over one MessagePort; the
// SDK answers calls on it.
(function () {
  const handlers = new Map([
    ["hello", () => "hello from the app"],
  ]);

  // d~start(+app_bridge_frame, :sandbox.app_bridge)
  window.addEventListener("message", (event) => {
    if (!event.data || event.data.type !== "homestead:port" || !event.ports || !event.ports[0]) {
      return;
    }
    const port = event.ports[0];
    port.onmessage = (messageEvent) => {
      const message = messageEvent.data;
      if (!message || message.type !== "invoke") return;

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
