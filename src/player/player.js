// d~start(+player_contract, :player.player_contract,
// d~      :player.player_messages)

/** @typedef {{
 *   getState: () => Promise<Record<string, unknown>>,
 *   getCapabilities: () => Promise<Record<string, string>>,
 *   setState: (key: string, value: unknown) => unknown,
 *   confirm: (title: string, content: string) => Promise<{ ok: boolean, error?: string }>,
 *   requestCapability: (name: string) => Promise<string>,
 *   saveFile: (name: string, mimeType: string, data: unknown) => Promise<unknown>,
 *   onError: (message: unknown) => void
 * }} PlayerHost */

export const PLAYER_PROTOCOL = 1;

export const PLAYER_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-pointer-lock";

function errorText(error) {
  return String((error && error.message) || error);
}

/**
 * @param {HTMLIFrameElement} iframe
 * @param {{ host: PlayerHost, app: { id: string, name: string }, appOrigin: string }} options
 */
export function createPlayer(iframe, options) {
  const { host, app, appOrigin } = options;
  const allowSameOrigin = options.allowSameOrigin !== false;
  const sandbox = allowSameOrigin ? PLAYER_SANDBOX : PLAYER_SANDBOX.replace(" allow-same-origin", "");
  const postOrigin = allowSameOrigin ? appOrigin : "*";
  let port = null;
  let nextId = 1;
  let generation = 0;
  let owned = false;
  let phase = "direct";
  let eggBuffer = null;
  const pending = new Map();

  function send(portToUse, message) {
    try {
      portToUse.postMessage(message);
    } catch {
      // A closed port is already disconnected; dropping the reply is safe.
    }
  }

  function handle(message) {
    if (!message || typeof message !== "object" || Array.isArray(message)) return;
    if (typeof message.type !== "string") return;

    if (message.type === "state:set") {
      try {
        host.setState(message.key, message.value);
      } catch (error) {
        host.onError(errorText(error));
      }
      return;
    }

    if (message.type === "confirm") {
      const id = message.id;
      const replyPort = port;
      Promise.resolve()
        .then(() => host.confirm(message.title, message.content))
        .then((result) => {
          send(replyPort, { type: "confirm-result", id, ok: result?.ok === true, error: result?.error });
        })
        .catch((error) => {
          send(replyPort, { type: "confirm-result", id, ok: false, error: errorText(error) });
        });
      return;
    }

    if (message.type === "capability") {
      const id = message.id;
      const replyPort = port;
      Promise.resolve()
        .then(() => host.requestCapability(message.name))
        .then((state) => send(replyPort, { type: "capability-result", id, state }))
        .catch((error) => send(replyPort, { type: "capability-result", id, error: errorText(error) }));
      return;
    }

    if (message.type === "save") {
      const id = message.id;
      const replyPort = port;
      Promise.resolve()
        .then(() => host.saveFile(message.name, message.mimeType, message.data))
        .then((value) => send(replyPort, { type: "save-result", id, ok: true, value }))
        .catch((error) => send(replyPort, { type: "save-result", id, ok: false, error: errorText(error) }));
      return;
    }

    if (message.type === "error") {
      host.onError(message.message);
      return;
    }

    if (message.type === "result") {
      const waiting = pending.get(message.id);
      if (!waiting) return;
      pending.delete(message.id);
      if (message.ok === true) waiting.resolve(message.value);
      else waiting.reject(new Error(message.error || "The action failed."));
      return;
    }
  }

  // d~start(+player_load_egg, :web.play_egg)
  function onBootMessage(event) {
    if (event.source !== iframe.contentWindow || event.origin !== appOrigin) return;
    if (!event.data || event.data.type !== "boot-ready") return;
    if (phase !== "boot" || !eggBuffer) return;
    phase = "app";
    const egg = eggBuffer;
    eggBuffer = null;
    iframe.contentWindow.postMessage({ type: "boot-egg", egg }, appOrigin, [egg]);
  }

  // d~end(+player_load_egg)

  function onLoad() {
    if (phase === "boot") return;
    const token = ++generation;
    Promise.resolve()
      .then(() => host.getState())
      .then((state) =>
        Promise.resolve()
          .then(() => host.getCapabilities())
          .then((capabilities) => ({ state, capabilities })),
      )
      .then(({ state, capabilities }) => {
        if (token !== generation) return;
        const channel = new MessageChannel();
        port = channel.port1;
        port.onmessage = (event) => handle(event.data);
        iframe.contentWindow.postMessage(
          { type: "homestead:port", protocol: PLAYER_PROTOCOL, state, capabilities, app },
          postOrigin,
          [channel.port2],
        );
      })
      .catch((error) => {
        if (token !== generation) return;
        host.onError(errorText(error));
      });
  }

  function destroy() {
    generation += 1;
    iframe.removeEventListener("load", onLoad);
    window.removeEventListener("message", onBootMessage);
    eggBuffer = null;
    phase = "direct";
    if (port) {
      port.onmessage = null;
      port.close();
      port = null;
    }
    for (const waiting of pending.values()) waiting.reject(new Error("The player was closed."));
    pending.clear();
  }

  function prepare(url) {
    const existing = iframe.getAttribute ? iframe.getAttribute("src") : iframe.src;
    if (!owned && existing && existing !== "about:blank") {
      throw new Error("The frame has already loaded a page.");
    }
    let origin;
    try {
      origin = new URL(url).origin;
    } catch {
      throw new Error("The application URL is invalid.");
    }
    if (origin !== appOrigin) {
      throw new Error("The application URL is outside the application origin.");
    }
    destroy();
    owned = true;
    iframe.setAttribute("sandbox", sandbox);
    iframe.addEventListener("load", onLoad);
    iframe.src = url;
  }

  function load(url) {
    phase = "direct";
    prepare(url);
  }

  // d~start(+player_load_egg_call, :web.play_egg)
  function loadEgg(egg, bootUrl) {
    const bytes = egg instanceof Uint8Array ? egg.slice() : new Uint8Array(egg).slice();
    prepare(bootUrl);
    phase = "boot";
    eggBuffer = bytes.buffer;
    window.addEventListener("message", onBootMessage);
  }
  // d~end(+player_load_egg_call)

  function invoke(action, input) {
    if (!port) return Promise.reject(new Error("The application is not connected."));
    const id = String(nextId++);
    const message = { type: "invoke", id, action, input };
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      try {
        port.postMessage(message);
      } catch (error) {
        pending.delete(id);
        reject(error);
      }
    });
  }

  function notifyCapability(name, state) {
    if (!port) return;
    send(port, { type: "capability-changed", name, state });
  }

  return { load, loadEgg, invoke, notifyCapability, destroy };
}
// d~end(+player_contract)
