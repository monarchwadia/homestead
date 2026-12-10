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
    many: {
      name: "many",
      description: "Several text blocks.",
      annotations: {},
      inputSchema: { type: "object" },
      call: () => ({ content: ["first", "second"] }),
    },
    gallery: {
      name: "gallery",
      description: "A caption and an image.",
      annotations: {},
      inputSchema: { type: "object" },
      call: () => ({ content: ["caption", { mimeType: "image/png", data: "AAAA" }] }),
    },
    listy: {
      name: "listy",
      description: "A plain array.",
      annotations: {},
      inputSchema: { type: "object" },
      call: () => ["a", "b"],
    },
    clip: {
      name: "clip",
      description: "A video with a uri.",
      annotations: {},
      inputSchema: { type: "object" },
      call: () => ({ mimeType: "video/mp4", data: "AAAA", uri: "homestead://mock/clip.mp4" }),
    },
    voice: {
      name: "voice",
      description: "Audio with no uri.",
      annotations: {},
      inputSchema: { type: "object" },
      call: () => ({ mimeType: "audio/wav", data: "BBBB" }),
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
  assert.deepEqual(res.result.tools.map((t: { name: string }) => t.name).sort(), [
    "boom",
    "clip",
    "echo",
    "gallery",
    "listy",
    "many",
    "picture",
    "voice",
  ]);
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

// d~start(+mcp_content_blocks_test, :mcp.content_blocks)
test("a content array becomes several blocks", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "many", arguments: {} } })) as any;
  assert.deepEqual(res.result.content, [
    { type: "text", text: "first" },
    { type: "text", text: "second" },
  ]);
});

test("a multiblock mixes text and images in order", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "gallery", arguments: {} } })) as any;
  assert.deepEqual(res.result.content, [
    { type: "text", text: "caption" },
    { type: "image", mimeType: "image/png", data: "AAAA" },
  ]);
});

test("a plain array stays one text block", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "listy", arguments: {} } })) as any;
  assert.equal(res.result.content.length, 1);
  assert.equal(res.result.content[0].type, "text");
  assert.deepEqual(JSON.parse(res.result.content[0].text), ["a", "b"]);
});

test("a non-image media object becomes a resource with its uri", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 13, method: "tools/call", params: { name: "clip", arguments: {} } })) as any;
  assert.deepEqual(res.result.content, [
    {
      type: "resource",
      resource: { uri: "homestead://mock/clip.mp4", mimeType: "video/mp4", blob: "AAAA" },
    },
  ]);
});

test("a media object with no uri gets an extension from its mime type", async () => {
  const server = createMcpServer({ tools: fakeTools() });
  const res = (await server.handle({ jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "voice", arguments: {} } })) as any;
  const block = res.result.content[0];
  assert.equal(block.type, "resource");
  assert.equal(block.resource.mimeType, "audio/wav");
  assert.match(block.resource.uri, /\.wav$/);
});
// d~end(+mcp_content_blocks_test)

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
