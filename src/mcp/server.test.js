const test = require("node:test");
const assert = require("node:assert/strict");
const { createMcpServer } = require("./server");

function fakeTools() {
  return {
    echo: {
      name: "echo",
      description: "Echo text.",
      annotations: { readOnlyHint: true, destructiveHint: false },
      inputSchema: { type: "object", properties: { text: { type: "string" } } },
      call: (args) => `echo:${args.text}`,
    },
    picture: {
      name: "picture",
      description: "An image.",
      annotations: { readOnlyHint: true },
      inputSchema: { type: "object" },
      call: async () => ({ mimeType: "image/png", data: "AAAA" }),
    },
    boom: {
      name: "boom",
      description: "Throws.",
      annotations: {},
      inputSchema: { type: "object" },
      call: () => {
        throw new Error("nope");
      },
    },
  };
}

test("initialize returns tool capabilities and server info", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = await server.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(res.id, 1);
  assert.equal(res.result.protocolVersion, "2025-06-18");
  assert.equal(res.result.serverInfo.name, "homestead");
  assert.ok(res.result.capabilities.tools);
});

test("a notification produces no response", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  assert.equal(await server.handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
});

test("tools/list describes tools with annotations", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = await server.handle({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.deepEqual(res.result.tools.map((t) => t.name).sort(), ["boom", "echo", "picture"]);
  assert.equal(res.result.tools.find((t) => t.name === "echo").annotations.readOnlyHint, true);
});

test("tools/call returns text content", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = await server.handle({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { text: "hi" } } });
  assert.deepEqual(res.result.content, [{ type: "text", text: "echo:hi" }]);
});

test("tools/call awaits async tools and returns an image block", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = await server.handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "picture", arguments: {} } });
  assert.deepEqual(res.result.content, [{ type: "image", mimeType: "image/png", data: "AAAA" }]);
});

test("a thrown tool error becomes an isError result, not a transport error", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = await server.handle({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "boom", arguments: {} } });
  assert.equal(res.error, undefined);
  assert.equal(res.result.isError, true);
  assert.match(res.result.content[0].text, /nope/);
});

test("an unknown method is a JSON-RPC error", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = await server.handle({ jsonrpc: "2.0", id: 6, method: "does/not/exist" });
  assert.equal(res.error.code, -32601);
});
