const SERVER_INFO = { name: "homestead", version: "0.1.0" };
const DEFAULT_PROTOCOL = "2025-06-18";

// d~start(+mcp_protocol, :mcp.server)
function createMcpServer({ tools, serverInfo = SERVER_INFO }) {
  const descriptors = Object.values(tools);

  async function handle(message) {
    if (Array.isArray(message)) {
      const responses = await Promise.all(message.map(handleOne));
      return responses.filter(Boolean);
    }
    return handleOne(message);
  }

  async function handleOne(message) {
    if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return rpcError(message?.id ?? null, -32600, "Invalid Request");
    }

    const { id, method, params } = message;
    const isNotification = id === undefined || id === null;

    switch (method) {
      case "initialize":
        return rpcResult(id, {
          protocolVersion: params?.protocolVersion || DEFAULT_PROTOCOL,
          capabilities: { tools: { listChanged: false } },
          serverInfo,
        });
      case "notifications/initialized":
      case "notifications/cancelled":
        return null;
      case "ping":
        return rpcResult(id, {});
      case "tools/list":
        return rpcResult(id, { tools: descriptors.map(describeTool) });
      case "tools/call":
        return rpcResult(id, await callTool(params));
      default:
        return isNotification ? null : rpcError(id, -32601, `Method not found: ${method}`);
    }
  }

  async function callTool(params) {
    const tool = tools[params?.name];
    if (!tool) {
      return { content: [{ type: "text", text: `Unknown tool: ${params?.name}` }], isError: true };
    }
    try {
      return { content: toContent(await tool.call(params?.arguments || {})) };
    } catch (error) {
      return { content: [{ type: "text", text: error.message }], isError: true };
    }
  }

  return { handle };
}
// d~end(+mcp_protocol)

function describeTool(tool) {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  };
}

function toContent(value) {
  if (value && typeof value === "object" && typeof value.mimeType === "string" && typeof value.data === "string") {
    return [{ type: "image", mimeType: value.mimeType, data: value.data }];
  }
  if (typeof value === "string") {
    return [{ type: "text", text: value }];
  }
  return [{ type: "text", text: JSON.stringify(value ?? null, null, 2) }];
}

function rpcResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

module.exports = { createMcpServer };
