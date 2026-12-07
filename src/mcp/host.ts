import http from "node:http";
import { createMcpServer } from "./server.ts";
import type { ToolMap } from "./server.ts";

type McpHost = {
  url: string;
  port: number;
  close: () => Promise<void>;
};

// d~start(+mcp_host, :mcp.server)
function startMcpHost({
  tools,
  host = "127.0.0.1",
  port = 0,
}: {
  tools: ToolMap;
  host?: string;
  port?: number;
}): Promise<McpHost> {
  const server = createMcpServer({ tools });

  const httpServer = http.createServer((request, response) => {
    if (request.method !== "POST" || !(request.url || "").startsWith("/mcp")) {
      response.writeHead(405, { Allow: "POST" });
      response.end();
      return;
    }

    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
    });
    request.on("end", async () => {
      let message: unknown;
      try {
        message = JSON.parse(body);
      } catch {
        sendJson(response, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
        return;
      }

      const result = await server.handle(message);
      if (result === null || result === undefined) {
        response.writeHead(202);
        response.end();
        return;
      }
      sendJson(response, 200, result);
    });
  });

  // Fail loudly: no fallback port. The caller decides what to do when the bind
  // fails, and the URL always reflects the port the server actually bound.
  return new Promise<McpHost>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, host, () => {
      const address = httpServer.address();
      const actual = typeof address === "object" && address ? address.port : port;
      resolve({
        url: `http://${host}:${actual}/mcp`,
        port: actual,
        // d~start(+mcp_host_close, :mcp.port_setting)
        close: () =>
          new Promise<void>((done) => {
            // close() stops new connections but waits for live ones, and an
            // agent can hold a request open for a long time. Drop them too, so a
            // port change rebinds and restarts at once instead of hanging.
            httpServer.close(() => done());
            httpServer.closeAllConnections();
          }),
        // d~end(+mcp_host_close)
      });
    });
  });
}
// d~end(+mcp_host)

function sendJson(response: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  response.end(body);
}

export { startMcpHost };
