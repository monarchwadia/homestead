import test from "node:test";
import assert from "node:assert/strict";
import { createMcpServer } from "./server.ts";
import type { ToolMap } from "./server.ts";

function fakeTools(): ToolMap {
  return {
    echo: {
      name: "echo",
      description: "Echo text.",
      annotations: { readOnlyHint: true, destructiveHint: false },
      inputSchema: { type: "object", properties: { text: { type: "string" } } },
      call: (args) => `echo:${String(args.text)}`,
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
  const res = (await server.handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })) as any;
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
  const res = (await server.handle({ jsonrpc: "2.0", id: 2, method: "tools/list" })) as any;
  assert.deepEqual(res.result.tools.map((t: { name: string }) => t.name).sort(), ["boom", "echo", "picture"]);
  assert.equal(res.result.tools.find((t: { name: string }) => t.name === "echo").annotations.readOnlyHint, true);
});

test("tools/call returns text content", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo", arguments: { text: "hi" } } })) as any;
  assert.deepEqual(res.result.content, [{ type: "text", text: "echo:hi" }]);
});

test("tools/call awaits async tools and returns an image block", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "picture", arguments: {} } })) as any;
  assert.deepEqual(res.result.content, [{ type: "image", mimeType: "image/png", data: "AAAA" }]);
});

test("a thrown tool error becomes an isError result, not a transport error", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "boom", arguments: {} } })) as any;
  assert.equal(res.error, undefined);
  assert.equal(res.result.isError, true);
  assert.match(res.result.content[0].text, /nope/);
});

test("initialize tells the agent to call the skill first", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 9, method: "initialize" })) as any;
  assert.match(res.result.instructions, /CALL_ME_FIRST_homestead_mcp_skill/);
});

test("an unknown method is a JSON-RPC error", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 6, method: "does/not/exist" })) as any;
  assert.equal(res.error.code, -32601);
});
