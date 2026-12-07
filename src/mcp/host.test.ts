import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { startMcpHost } from "./host.ts";
import type { ToolMap } from "./server.ts";

function fakeTools(): ToolMap {
  return {
    echo: {
      name: "echo",
      description: "Echo text.",
      annotations: { readOnlyHint: true },
      inputSchema: { type: "object", properties: { text: { type: "string" } } },
      call: (args) => `echo:${String(args.text)}`,
    },
  };
}

function post(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("host round-trips initialize and tools/call", async () => {
  const host = await startMcpHost({ tools: fakeTools() });
  try {
    const init = await post(host.url, { jsonrpc: "2.0", id: 1, method: "initialize" });
    assert.equal(init.status, 200);
    assert.equal((await init.json() as any).result.serverInfo.name, "homestead");

    const call = await post(host.url, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "echo", arguments: { text: "hi" } },
    });
    assert.equal((await call.json() as any).result.content[0].text, "echo:hi");
  } finally {
    await host.close();
  }
});

test("host answers a notification with 202 and no body", async () => {
  const host = await startMcpHost({ tools: fakeTools() });
  try {
    const res = await post(host.url, { jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(res.status, 202);
  } finally {
    await host.close();
  }
});

test("the reported port is the port the URL uses", async () => {
  const host = await startMcpHost({ tools: fakeTools(), port: 0 });
  try {
    assert.equal(Number(new URL(host.url).port), host.port);
  } finally {
    await host.close();
  }
});

test("fails loudly when the requested port is already taken", async () => {
  const first = await startMcpHost({ tools: fakeTools(), port: 0 });
  try {
    await assert.rejects(startMcpHost({ tools: fakeTools(), port: first.port }), /EADDRINUSE/);
  } finally {
    await first.close();
  }
});

function pendingTools(): ToolMap {
  return {
    ...fakeTools(),
    slow: {
      name: "slow",
      description: "A tool that never answers.",
      annotations: { readOnlyHint: true },
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      call: () => new Promise(() => {}),
    },
  };
}

function inFlight(host: { url: string }): http.ClientRequest {
  const request = http.request(host.url, { method: "POST", headers: { "Content-Type": "application/json" } });
  request.on("error", () => {});
  request.end(
    JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "slow", arguments: {} } })
  );
  return request;
}

function within<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${label} timed out`)), ms)),
  ]);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("close ends the server even while a request is in flight", async () => {
  const host = await startMcpHost({ tools: pendingTools(), port: 0 });
  const request = inFlight(host);
  try {
    // Let the request reach the handler before closing.
    await delay(100);
    await within(host.close(), 1500, "close");
  } finally {
    request.destroy();
  }
});

test("restarts on the same port while a request is in flight", async () => {
  const first = await startMcpHost({ tools: pendingTools(), port: 0 });
  const request = inFlight(first);
  try {
    await delay(100);
    await within(first.close(), 1500, "close");
    const second = await startMcpHost({ tools: fakeTools(), port: first.port });
    assert.equal(second.port, first.port);
    await second.close();
  } finally {
    request.destroy();
  }
});
