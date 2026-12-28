import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
// d~start(+player_contract_test, :player.player_contract)

type Posted = { data: any; origin: string; ports: any[] };
type Listener = (event?: unknown) => void;

(globalThis as any).window = {
  location: { origin: "http://parent.example" },
  addEventListener() {},
  removeEventListener() {},
};

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function makeIframe(initialSrc = "") {
  const listeners: Record<string, Listener[]> = {};
  const attributes: Record<string, string> = {};
  const order: string[] = [];
  let src = initialSrc;
  const iframe: any = {
    attributes,
    order,
    listeners,
    messages: [] as Posted[],
    contentWindow: {
      postMessage(data: any, origin: string, transfer: any[] = []) {
        iframe.messages.push({ data, origin, ports: transfer });
      },
    },
    sandbox: "",
    setAttribute(name: string, value: string) {
      attributes[name] = value;
      order.push(`set:${name}`);
      if (name === "src") src = value;
    },
    getAttribute(name: string) {
      if (name === "src") return src;
      return attributes[name] ?? null;
    },
    addEventListener(type: string, fn: Listener) {
      (listeners[type] ??= []).push(fn);
    },
    removeEventListener(type: string, fn: Listener) {
      listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn);
    },
    dispatch(type: string) {
      for (const fn of [...(listeners[type] ?? [])]) fn();
    },
  };
  Object.defineProperty(iframe, "src", {
    get: () => src,
    set(value: string) {
      src = value;
      order.push("src");
    },
  });
  return iframe;
}

function makeHost(overrides: Record<string, any> = {}) {
  const calls: any[] = [];
  const host = {
    calls,
    state: { count: 2 },
    capabilities: { "capture.mic": "denied" },
    getState: async () => {
      calls.push(["getState"]);
      return host.state;
    },
    getCapabilities: async () => {
      calls.push(["getCapabilities"]);
      return host.capabilities;
    },
    setState: (key: string, value: unknown) => {
      calls.push(["setState", key, value]);
    },
    confirm: async (title: string, content: string) => {
      calls.push(["confirm", title, content]);
      return { ok: true };
    },
    requestCapability: async (name: string) => {
      calls.push(["requestCapability", name]);
      return "approved";
    },
    saveFile: async (name: string, mimeType: string, data: unknown) => {
      calls.push(["saveFile", name, mimeType, data]);
      return { canceled: false, filePath: "/tmp/x" };
    },
    onError: (message: unknown) => {
      calls.push(["onError", message]);
    },
    ...overrides,
  };
  return host;
}

function makeAppClient(port: MessagePort) {
  const inbox: any[] = [];
  const waiters: Array<{ match: (m: any) => boolean; resolve: (m: any) => void }> = [];
  port.onmessage = (event: MessageEvent) => {
    const message = event.data;
    const index = waiters.findIndex((waiter) => waiter.match(message));
    if (index >= 0) {
      const waiter = waiters.splice(index, 1)[0];
      waiter.resolve(message);
    } else {
      inbox.push(message);
    }
  };
  return {
    send(message: any) {
      port.postMessage(message);
    },
    next(match: (m: any) => boolean = () => true, timeoutMs = 1000): Promise<any> {
      const ready = inbox.findIndex(match);
      if (ready >= 0) return Promise.resolve(inbox.splice(ready, 1)[0]);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("timed out waiting for app message")), timeoutMs);
        waiters.push({
          match,
          resolve: (message) => {
            clearTimeout(timer);
            resolve(message);
          },
        });
      });
    },
    inbox,
  };
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function setup(overrides: Record<string, any> = {}, iframeSrc = "", appOrigin = "https://app.example") {
  const { createPlayer } = await import("./player.js");
  const iframe = makeIframe(iframeSrc);
  const host = makeHost(overrides);
  const player = createPlayer(iframe, { host, app: { id: "demo", name: "Demo" }, appOrigin });
  cleanups.push(() => player.destroy());
  return { player, iframe, host, createPlayer };
}

async function connected(overrides: Record<string, any> = {}) {
  const setupResult = await setup(overrides);
  const { player, iframe } = setupResult;
  player.load("https://app.example/index.html");
  iframe.dispatch("load");
  await flush();
  await flush();
  const handshake = iframe.messages[0];
  assert.ok(handshake, "expected a handshake message");
  const appPort = handshake.ports[0] as MessagePort;
  cleanups.push(() => appPort.close());
  return { ...setupResult, handshake, appPort, app: makeAppClient(appPort) };
}

test("sets the sandbox before navigating and keeps it restrictive", async () => {
  const { player, iframe } = await setup();
  player.load("https://app.example/index.html");
  const sandboxAtSrc = iframe.attributes.sandbox;
  assert.ok(sandboxAtSrc, "sandbox must be set");
  assert.match(sandboxAtSrc, /allow-scripts/);
  assert.match(sandboxAtSrc, /allow-same-origin/);
  assert.doesNotMatch(sandboxAtSrc, /allow-top-navigation/);
  assert.doesNotMatch(sandboxAtSrc, /allow-downloads/);
  assert.doesNotMatch(sandboxAtSrc, /allow-popups/);
  const sandboxIndex = iframe.order.indexOf("set:sandbox");
  const srcIndex = iframe.order.indexOf("src");
  assert.ok(sandboxIndex >= 0 && srcIndex > sandboxIndex, "sandbox must be set before src");
  assert.equal(iframe.src, "https://app.example/index.html");
});

test("refuses a frame that already loaded a page but accepts about:blank", async () => {
  const first = await setup({}, "https://evil.example/page.html");
  assert.throws(() => first.player.load("https://app.example/index.html"), /already/);
  const blank = await setup({}, "about:blank");
  blank.player.load("https://app.example/index.html");
  assert.equal(blank.iframe.src, "https://app.example/index.html");
});

test("refuses a load URL outside the app origin", async () => {
  const { player, iframe } = await setup();
  assert.throws(() => player.load("https://other.example/index.html"), /origin/);
  assert.equal(iframe.src, "");
  assert.equal(iframe.attributes.sandbox, undefined);
});

test("waits for the load event before asking the host, then posts the port to the app origin", async () => {
  const { player, iframe, host } = await setup();
  assert.deepEqual(host.calls, []);
  player.load("https://app.example/index.html");
  assert.deepEqual(host.calls, []);
  iframe.dispatch("load");
  await flush();
  await flush();
  assert.deepEqual(host.calls, [["getState"], ["getCapabilities"]]);
  assert.equal(iframe.messages.length, 1);
  const posted = iframe.messages[0];
  assert.equal(posted.origin, "https://app.example", "must not post with *");
  assert.equal(posted.data.type, "homestead:port");
  assert.equal(posted.data.protocol, 1);
  assert.deepEqual(posted.data.state, { count: 2 });
  assert.deepEqual(posted.data.capabilities, { "capture.mic": "denied" });
  assert.deepEqual(posted.data.app, { id: "demo", name: "Demo" });
  assert.equal(posted.ports.length, 1);
  posted.ports[0].close();
});

test("reports a host state failure and does not connect", async () => {
  const { player, iframe, host } = await setup({
    getState: async () => {
      throw new Error("state unavailable");
    },
  });
  player.load("https://app.example/index.html");
  iframe.dispatch("load");
  await flush();
  assert.deepEqual(host.calls, [["onError", "state unavailable"]]);
  assert.equal(iframe.messages.length, 0);
});

test("reports a host capabilities failure and does not connect", async () => {
  const { player, iframe, host } = await setup({
    getCapabilities: async () => {
      throw new Error("capabilities unavailable");
    },
  });
  player.load("https://app.example/index.html");
  iframe.dispatch("load");
  await flush();
  assert.deepEqual(host.calls, [["getState"], ["onError", "capabilities unavailable"]]);
  assert.equal(iframe.messages.length, 0);
});

test("invoke before the app is connected rejects", async () => {
  const { player, iframe } = await setup();
  await assert.rejects(() => player.invoke("count", {}), /connected|ready/);
  player.load("https://app.example/index.html");
  await assert.rejects(() => player.invoke("count", {}), /connected|ready/);
  iframe.dispatch("load");
  await flush();
  await flush();
  assert.ok(iframe.messages[0], "handshake exists after load");
});

test("invoke sends a unique id and resolves with the matching result", async () => {
  const { player, app } = await connected();
  const first = player.invoke("count", { by: 1 });
  const second = player.invoke("reset", undefined);
  await flush();
  const invokes = app.inbox.splice(0).filter((m: any) => m.type === "invoke");
  assert.equal(invokes.length, 2);
  assert.notEqual(invokes[0].id, invokes[1].id);
  assert.deepEqual({ action: invokes[0].action, input: invokes[0].input }, { action: "count", input: { by: 1 } });
  assert.deepEqual({ action: invokes[1].action, input: invokes[1].input }, { action: "reset", input: undefined });
  app.send({ type: "result", id: invokes[1].id, ok: true, value: "reset-done" });
  app.send({ type: "result", id: invokes[0].id, ok: true, value: 3 });
  assert.equal(await second, "reset-done");
  assert.equal(await first, 3);
});

test("invoke rejects on a failed result and ignores unknown ids", async () => {
  const { player, app } = await connected();
  const pending = player.invoke("boom", {});
  await flush();
  const message = app.inbox.find((m: any) => m.type === "invoke");
  assert.ok(message);
  app.send({ type: "result", id: "not-this-one", ok: false, error: "wrong" });
  app.send({ type: "result", id: message.id, ok: false, error: "it broke" });
  await assert.rejects(pending, /it broke/);
});

test("invoke uses the default error text when a failed result has none", async () => {
  const { player, app } = await connected();
  const pending = player.invoke("boom", {});
  await flush();
  const message = app.inbox.find((m: any) => m.type === "invoke");
  app.send({ type: "result", id: message.id, ok: false });
  await assert.rejects(pending, /The action failed\./);
});

test("notifyCapability sends nothing before connection and a change after", async () => {
  const { player, app } = await connected();
  player.notifyCapability("capture.mic", "approved");
  const change = await app.next((m: any) => m.type === "capability-changed");
  assert.deepEqual(change, { type: "capability-changed", name: "capture.mic", state: "approved" });

  const fresh = await setup();
  fresh.player.notifyCapability("capture.mic", "approved");
  assert.equal(fresh.iframe.messages.length, 0);
});

test("destroy closes the port, rejects pending invokes, and ignores old app messages", async () => {
  const { player, app, host } = await connected();
  const pending = player.invoke("slow", {});
  player.destroy();
  await assert.rejects(pending);
  const callsBefore = host.calls.length;
  app.send({ type: "state:set", key: "x", value: 1 });
  await flush();
  assert.equal(host.calls.length, callsBefore);
  await assert.rejects(() => player.invoke("count", {}), /connected|ready/);
});

test("a second load replaces the connection and ignores the stale port", async () => {
  const first = await connected();
  first.player.load("https://app.example/index.html");
  first.iframe.dispatch("load");
  await flush();
  await flush();
  assert.equal(first.iframe.messages.length, 2);
  const oldPort = first.handshake.ports[0] as MessagePort;
  const newPort = first.iframe.messages[1].ports[0] as MessagePort;
  cleanups.push(() => newPort.close());
  assert.notEqual(oldPort, newPort);
  const callsBefore = first.host.calls.length;
  makeAppClient(oldPort).send({ type: "state:set", key: "stale", value: 1 });
  await flush();
  assert.equal(first.host.calls.length, callsBefore);
  newPort.close();
  oldPort.close();
});

test("the sandbox is set even if the caller supplied another one", async () => {
  const { player, iframe } = await setup();
  iframe.attributes.sandbox = "allow-scripts allow-top-navigation";
  player.load("https://app.example/index.html");
  assert.doesNotMatch(iframe.attributes.sandbox, /allow-top-navigation/);
});
// d~end(+player_contract_test)

// d~start(+player_messages_test, :player.player_messages)

test("state:set is forwarded to the host", async () => {
  const { app, host } = await connected();
  app.send({ type: "state:set", key: "count", value: 5 });
  await flush();
  assert.deepEqual(host.calls.at(-1), ["setState", "count", 5]);
});

test("confirm asks the host and replies with the same id", async () => {
  const { app, host } = await connected();
  app.send({ type: "confirm", id: "c1", title: "Reset", content: "Clear the count?" });
  const reply = await app.next((m: any) => m.id === "c1");
  assert.deepEqual(reply, { type: "confirm-result", id: "c1", ok: true, error: undefined });
  assert.deepEqual(host.calls.at(-1), ["confirm", "Reset", "Clear the count?"]);
});

test("confirm passes a refusal back and never escapes a host rejection", async () => {
  const refused = await connected({ confirm: async () => ({ ok: false, error: "A dialog is already open." }) });
  refused.app.send({ type: "confirm", id: "c2", title: "t", content: "c" });
  assert.deepEqual(await refused.app.next((m: any) => m.id === "c2"), {
    type: "confirm-result",
    id: "c2",
    ok: false,
    error: "A dialog is already open.",
  });

  const thrown = await connected({
    confirm: async () => {
      throw new Error("dialog failed");
    },
  });
  thrown.app.send({ type: "confirm", id: "c3", title: "t", content: "c" });
  assert.deepEqual(await thrown.app.next((m: any) => m.id === "c3"), {
    type: "confirm-result",
    id: "c3",
    ok: false,
    error: "dialog failed",
  });
});

test("capability asks the host and replies with the state", async () => {
  const names: string[] = [];
  const { app } = await connected({
    requestCapability: async (name: string) => {
      names.push(name);
      return "permanently-denied";
    },
  });
  app.send({ type: "capability", id: "cap1", name: "capture.mic" });
  const reply = await app.next((m: any) => m.id === "cap1");
  assert.deepEqual(reply, { type: "capability-result", id: "cap1", state: "permanently-denied" });
  assert.deepEqual(names, ["capture.mic"]);
});

test("capability replies with an error when the host rejects", async () => {
  const { app } = await connected({
    requestCapability: async () => {
      throw new Error("Unknown capability.");
    },
  });
  app.send({ type: "capability", id: "cap2", name: "nope" });
  assert.deepEqual(await app.next((m: any) => m.id === "cap2"), {
    type: "capability-result",
    id: "cap2",
    error: "Unknown capability.",
  });
});

test("save asks the host and replies with the value", async () => {
  const saved: any[] = [];
  const { app } = await connected({
    saveFile: async (name: string, mimeType: string, data: unknown) => {
      saved.push([name, mimeType, data]);
      return { canceled: false, filePath: "/tmp/out.mp4" };
    },
  });
  app.send({ type: "save", id: "s1", name: "out.mp4", mimeType: "video/mp4", data: [1, 2, 3] });
  const reply = await app.next((m: any) => m.id === "s1");
  assert.deepEqual(reply, {
    type: "save-result",
    id: "s1",
    ok: true,
    value: { canceled: false, filePath: "/tmp/out.mp4" },
  });
  assert.deepEqual(saved, [["out.mp4", "video/mp4", [1, 2, 3]]]);
});

test("save replies ok false with the error when the host rejects", async () => {
  const { app } = await connected({
    saveFile: async () => {
      throw new Error("Could not save the file.");
    },
  });
  app.send({ type: "save", id: "s2", name: "x", mimeType: "text/plain", data: [] });
  assert.deepEqual(await app.next((m: any) => m.id === "s2"), {
    type: "save-result",
    id: "s2",
    ok: false,
    error: "Could not save the file.",
  });
});

test("error is reported to the host", async () => {
  const { app, host } = await connected();
  app.send({ type: "error", message: "uncaught boom" });
  await flush();
  assert.deepEqual(host.calls.at(-1), ["onError", "uncaught boom"]);
});

test("unknown message types are ignored without a reply", async () => {
  const { app, host } = await connected();
  const callsBefore = host.calls.length;
  app.send({ type: "nope", id: "x" });
  app.send({ type: "state:get", key: "k" });
  await flush();
  assert.equal(host.calls.length, callsBefore);
  assert.equal(app.inbox.length, 0);
});

test("malformed messages are ignored", async () => {
  const { app, host } = await connected();
  const callsBefore = host.calls.length;
  app.send(null);
  app.send("a string");
  app.send(42);
  app.send(["array"]);
  app.send({});
  await flush();
  assert.equal(host.calls.length, callsBefore);
  assert.equal(app.inbox.length, 0);
});

test("concurrent requests keep their own ids and replies", async () => {
  const { app, host } = await connected({
    requestCapability: async (name: string) => (name === "capture.mic" ? "approved" : "denied"),
  });
  app.send({ type: "capability", id: "a", name: "capture.mic" });
  app.send({ type: "capability", id: "b", name: "capture.screen" });
  app.send({ type: "state:set", key: "k", value: "v" });
  const replyA = await app.next((m: any) => m.id === "a");
  const replyB = await app.next((m: any) => m.id === "b");
  assert.equal(replyA.state, "approved");
  assert.equal(replyB.state, "denied");
  await flush();
  assert.ok(host.calls.some((c: any) => c[0] === "setState" && c[1] === "k" && c[2] === "v"));
});

test("a non-string error value is still reported as text", async () => {
  const { app, host } = await connected();
  app.send({ type: "error", message: 123 });
  await flush();
  assert.deepEqual(host.calls.at(-1), ["onError", 123]);
});
// d~end(+player_messages_test)
