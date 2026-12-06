const http = require("node:http");
const crypto = require("node:crypto");
const { createMcpServer } = require("./server");

const MAX_BODY_BYTES = 5 * 1024 * 1024;

// d~start(+mcp_host, :mcp.server)
function startMcpHost({ tools, host = "127.0.0.1", port = 0, token } = {}) {
  const server = createMcpServer({ tools });
  const bearer = token || crypto.randomBytes(24).toString("hex");

  const httpServer = http.createServer((request, response) => {
    if (request.method !== "POST" || !(request.url || "").startsWith("/mcp")) {
      response.writeHead(405, { Allow: "POST" });
      response.end();
      return;
    }
    if (request.headers.authorization !== `Bearer ${bearer}`) {
      sendJson(response, 401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized" } });
      return;
    }

    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) request.destroy();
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

  return listen(httpServer, host, port).then(() => {
    const { port: actual } = httpServer.address();
    return {
      url: `http://${host}:${actual}/mcp`,
      token: bearer,
      close: () => new Promise((done) => httpServer.close(done)),
    };
  });
}
// d~end(+mcp_host)

async function listen(httpServer, host, port) {
  try {
    await listenOnce(httpServer, host, port);
  } catch (error) {
    // A stable port may be taken. Fall back to any free port rather than fail.
    if (error.code === "EADDRINUSE" && port !== 0) {
      await listenOnce(httpServer, host, 0);
    } else {
      throw error;
    }
  }
}

function listenOnce(httpServer, host, port) {
  return new Promise((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.once("listening", resolve);
    httpServer.listen(port, host);
  });
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  response.end(body);
}

module.exports = { startMcpHost };
