const http = require("node:http");
const { createMcpServer } = require("./server");

// d~start(+mcp_host, :mcp.server)
function startMcpHost({ tools, host = "127.0.0.1", port = 0 } = {}) {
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
      let message;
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
  return new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, host, () => {
      const { port: actual } = httpServer.address();
      resolve({
        url: `http://${host}:${actual}/mcp`,
        port: actual,
        close: () => new Promise((done) => httpServer.close(done)),
      });
    });
  });
}
// d~end(+mcp_host)

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  response.end(body);
}

module.exports = { startMcpHost };
