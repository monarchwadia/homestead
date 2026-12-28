import { tempDir } from "../testing/temp.ts";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { App } from "./app.ts";
import { INVOKE_TIMEOUT_MS } from "./app.ts";
import { CapabilityRegistry } from "../sandbox/capability.ts";
import { readState } from "../store/state.ts";
import type { BrowserWindow, Session } from "electron";

type Sent = { channel: string; message: { id: string } & Record<string, unknown> };

function fakeWindow() {
  const sent: Sent[] = [];
  const webContents = Object.assign(new EventEmitter(), {
    send: (channel: string, message: Sent["message"]) => sent.push({ channel, message }),
    session: { webRequest: { onCompleted: () => {}, onErrorOccurred: () => {} } },
    mainFrame: { frames: [] as Array<{ url: string; executeJavaScript: (code: string) => Promise<unknown> }> },
    capturePage: async () => ({ toPNG: () => Buffer.from("png") }),
    reload: () => {},
    setWebRTCIPHandlingPolicy: () => {},
  });
  const win = Object.assign(new EventEmitter(), {
    webContents,
    isDestroyed: () => false,
    focus: () => {},
    close: () => win.emit("closed"),
  });
  return { win: win as unknown as BrowserWindow, sent };
}

function makeApp(
  options: {
    state?: Record<string, unknown>;
    code?: unknown;
    createWindow?: (app: App) => BrowserWindow;
    invokeTimeoutMs?: number;
  } = {},
) {
  const dir = tempDir("homestead-app-");
  const data = path.join(dir, "data");
  const code = path.join(dir, "app");
  fs.mkdirSync(data, { recursive: true });
  fs.mkdirSync(code, { recursive: true });
  if (options.code !== undefined) {
    fs.writeFileSync(path.join(code, "homestead.json"), JSON.stringify(options.code));
  }

  const registry = new CapabilityRegistry();
  const app = new App({
    record: { id: "garden", name: "Garden" },
    session: {} as Session,
    dataDir: data,
    codeDir: code,
    state: options.state ?? {},
    registry,
    invokeTimeoutMs: options.invokeTimeoutMs,
    createWindow:
      options.createWindow ??
      (() => {
        throw new Error("no window");
      }),
  });

  return { app, registry, data, code, dir };
}

// d~start(+app_object_test, :main.app_object)

test("starts with its saved state and no error", () => {
  const { app } = makeApp({ state: { count: 3 } });
  assert.deepEqual(app.getState(), { count: 3 });
  assert.equal(app.lastError(), undefined);
  assert.equal(app.isOpen(), false);
});

test("writes a state change through the atomic writer", () => {
  const { app, data } = makeApp();
  app.setState("count", 4);
  assert.deepEqual(readState(data), { count: 4 });
});

test("reports and returns the last error", () => {
  const { app } = makeApp();
  app.reportError(new Error("boom"));
  assert.equal(app.lastError(), "Error: boom");
});

test("grants delegate to the shared registry", () => {
  const { app, registry } = makeApp();
  assert.equal(app.isGranted("capture.screen"), false);
  app.grant("capture.screen");
  assert.equal(app.isGranted("capture.screen"), true);
  assert.deepEqual(registry.grantedFor("garden"), ["capture.screen"]);
  app.revoke("capture.screen");
  assert.equal(app.isGranted("capture.screen"), false);
});

test("reads the contract from the code folder", () => {
  const { app } = makeApp({ code: { actions: { hello: {} } } });
  assert.deepEqual(app.contract(), { actions: { hello: {} } });
});

test("a broken contract reads as null", () => {
  const { app, code } = makeApp();
  fs.writeFileSync(path.join(code, "homestead.json"), "{ not json");
  assert.equal(app.contract(), null);
});

test("opens one window and focuses it when already open", () => {
  const fake = fakeWindow();
  let created = 0;
  const { app } = makeApp({
    createWindow: () => {
      created += 1;
      return fake.win;
    },
  });

  const first = app.open();
  const second = app.open();
  assert.equal(first, second);
  assert.equal(created, 1);
  assert.equal(app.isOpen(), true);
});

test("invoke sends the action and resolves with the frame result", async () => {
  const fake = fakeWindow();
  const { app } = makeApp({
    code: { actions: { hello: { description: "hi" } } },
    createWindow: () => fake.win,
  });
  app.open();

  const pending = app.invoke("hello", { name: "Ada" });
  const sent = fake.sent.find((entry) => entry.channel === "homestead:invoke");
  assert.ok(sent, "the action should be sent to the window");
  assert.equal(sent.message.action, "hello");
  app.resolveInvoke({ id: sent.message.id, ok: true, value: "hello" });
  assert.equal(await pending, "hello");
});

test("invoke rejects an input that does not match the contract", async () => {
  const fake = fakeWindow();
  const { app } = makeApp({
    code: {
      actions: {
        set_count: {
          input: {
            type: "object",
            properties: { value: { type: "number" } },
            required: ["value"],
            additionalProperties: false,
          },
        },
      },
    },
    createWindow: () => fake.win,
  });
  app.open();

  await assert.rejects(() => app.invoke("set_count", { value: "nope" }), /value/i);
  assert.equal(fake.sent.length, 0);
});
// d~end(+app_object_test)

// d~start(+invoke_timeout_test, :mcp.app_invoke)
test("a slow action resolves within the invoke timeout", async () => {
  const fake = fakeWindow();
  const { app } = makeApp({
    code: { actions: { slow: {} } },
    createWindow: () => fake.win,
    invokeTimeoutMs: 500,
  });
  app.open();

  const pending = app.invoke("slow", {});
  const sent = fake.sent.find((entry) => entry.channel === "homestead:invoke");
  assert.ok(sent);
  setTimeout(() => app.resolveInvoke({ id: sent.message.id, ok: true, value: "done" }), 30);
  assert.equal(await pending, "done");
});

test("an action that never answers times out", async () => {
  const fake = fakeWindow();
  const { app } = makeApp({
    code: { actions: { stuck: {} } },
    createWindow: () => fake.win,
    invokeTimeoutMs: 20,
  });
  app.open();
  await assert.rejects(() => app.invoke("stuck", {}), /did not answer/i);
});

test("the default invoke timeout is generous enough for media", () => {
  assert.ok(INVOKE_TIMEOUT_MS >= 30_000);
});
// d~end(+invoke_timeout_test)

// d~start(+debug_capture_host_test, :sandbox.debug_capture)
test("discards the debug stream when the window closes", () => {
  const fake = fakeWindow();
  const { app } = makeApp({ createWindow: () => fake.win });
  app.open();
  app.debugLog.push({ at: 0, kind: "console", text: "boom" });
  assert.equal(app.debugLog.list().length, 1);

  fake.win.close();
  assert.equal(app.window, null);
  assert.equal(app.debugLog.list().length, 0);
});
// d~end(+debug_capture_host_test)
