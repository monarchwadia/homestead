const SERVER_INFO = { name: "homestead", version: "0.1.0" };
const DEFAULT_PROTOCOL = "2025-06-18";

type ToolArgs = Record<string, unknown>;

type ToolAnnotations = {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
};

type Tool = {
  name: string;
  description: string;
  annotations: ToolAnnotations;
  inputSchema: Record<string, unknown>;
  call: (args: ToolArgs) => unknown;
};

type ToolMap = Record<string, Tool>;

type ServerInfo = { name: string; version: string };

type RpcParams = {
  protocolVersion?: string;
  name?: string;
  arguments?: ToolArgs;
};

type RpcMessage = {
  jsonrpc: string;
  id?: unknown;
  method: string;
  params?: RpcParams;
};

type RpcResult = { jsonrpc: "2.0"; id: unknown; result: unknown };
type RpcError = { jsonrpc: "2.0"; id: unknown; error: { code: number; message: string } };
type RpcResponse = RpcResult | RpcError | null;

// d~start(+mcp_protocol, :mcp.server)
function createMcpServer({
  tools,
  serverInfo = SERVER_INFO,
}: {
  tools: ToolMap;
  serverInfo?: ServerInfo;
}) {
  const descriptors = Object.values(tools);

  async function handle(message: unknown): Promise<unknown> {
    if (Array.isArray(message)) {
      const responses = await Promise.all(message.map(handleOne));
      return responses.filter(Boolean);
    }
    return handleOne(message);
  }

  async function handleOne(message: unknown): Promise<RpcResponse> {
    if (!isRpcMessage(message)) {
      return rpcError(readId(message), -32600, "Invalid Request");
    }

    const { id, method, params } = message;
    const isNotification = id === undefined || id === null;

    switch (method) {
      case "initialize":
        return rpcResult(id, {
          protocolVersion: params?.protocolVersion || DEFAULT_PROTOCOL,
          capabilities: { tools: { listChanged: false } },
          serverInfo,
          instructions:
            "Call CALL_ME_FIRST_homestead_mcp_skill first to understand how to work with Homestead.",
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

  async function callTool(params: RpcParams | undefined) {
    const tool = params?.name ? tools[params.name] : undefined;
    if (!tool) {
      return { content: [{ type: "text", text: `Unknown tool: ${params?.name}` }], isError: true };
    }
    try {
      return { content: toContent(await tool.call(params?.arguments || {})) };
    } catch (error) {
      return { content: [{ type: "text", text: (error as Error).message }], isError: true };
    }
  }

  return { handle };
}
// d~end(+mcp_protocol)

function isRpcMessage(value: unknown): value is RpcMessage {
  if (!value || typeof value !== "object") return false;
  const message = value as { jsonrpc?: unknown; method?: unknown };
  return message.jsonrpc === "2.0" && typeof message.method === "string";
}

function readId(value: unknown): unknown {
  if (value && typeof value === "object" && "id" in value) {
    return (value as { id?: unknown }).id ?? null;
  }
  return null;
}

function describeTool(tool: Tool) {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  };
}

const MEDIA_EXTENSIONS: Record<string, string> = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/webm": "weba",
  "audio/ogg": "ogg",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/ogg": "ogv",
};

// d~start(+mcp_content_blocks, :mcp.content_blocks)
function toBlock(value: unknown): Record<string, unknown> {
  if (
    value &&
    typeof value === "object" &&
    typeof (value as { mimeType?: unknown }).mimeType === "string" &&
    typeof (value as { data?: unknown }).data === "string"
  ) {
    const media = value as { mimeType: string; data: string; uri?: unknown };
    if (media.mimeType.startsWith("image/")) {
      return { type: "image", mimeType: media.mimeType, data: media.data };
    }
    const extension = MEDIA_EXTENSIONS[media.mimeType] ?? "bin";
    const uri =
      typeof media.uri === "string" && media.uri ? media.uri : `homestead://media/attachment.${extension}`;
    return { type: "resource", resource: { uri, mimeType: media.mimeType, blob: media.data } };
  }
  if (typeof value === "string") {
    return { type: "text", text: value };
  }
  return { type: "text", text: JSON.stringify(value ?? null, null, 2) };
}

function toContent(value: unknown): Array<Record<string, unknown>> {
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Array.isArray((value as { content?: unknown }).content)
  ) {
    return (value as { content: unknown[] }).content.map(toBlock);
  }
  return [toBlock(value)];
}
// d~end(+mcp_content_blocks)

function rpcResult(id: unknown, result: unknown): RpcResult {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(id: unknown, code: number, message: string): RpcError {
  return { jsonrpc: "2.0", id, error: { code, message } };
}

export { createMcpServer };
export type { Tool, ToolMap, ToolAnnotations, ToolArgs };
