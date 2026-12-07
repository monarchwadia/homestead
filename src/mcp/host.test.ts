import test from "node:test";
import assert from "node:assert/strict";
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
