const test = require("node:test");
const assert = require("node:assert/strict");
const { startMcpHost } = require("./host");

function fakeTools() {
  return {
    echo: {
      name: "echo",
      description: "Echo text.",
      annotations: { readOnlyHint: true },
      inputSchema: { type: "object", properties: { text: { type: "string" } } },
      call: (args) => `echo:${args.text}`,
    },
  };
}

function post(url, token, body) {
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
}

test("host rejects a request without the bearer token", async () => {
  const host = await startMcpHost({ tools: fakeTools(), token: "secret" });
  try {
    const res = await fetch(host.url, { method: "POST", body: "{}" });
    assert.equal(res.status, 401);
  } finally {
    await host.close();
  }
});

test("host round-trips initialize and tools/call", async () => {
  const host = await startMcpHost({ tools: fakeTools(), token: "secret" });
  try {
    const init = await post(host.url, "secret", { jsonrpc: "2.0", id: 1, method: "initialize" });
    assert.equal(init.status, 200);
    assert.equal((await init.json()).result.serverInfo.name, "homestead");

    const call = await post(host.url, "secret", {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "echo", arguments: { text: "hi" } },
    });
    assert.equal((await call.json()).result.content[0].text, "echo:hi");
  } finally {
    await host.close();
  }
});

test("host answers a notification with 202 and no body", async () => {
  const host = await startMcpHost({ tools: fakeTools(), token: "secret" });
  try {
    const res = await post(host.url, "secret", { jsonrpc: "2.0", method: "notifications/initialized" });
    assert.equal(res.status, 202);
  } finally {
    await host.close();
  }
});
