const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_PORT = 4319;

// d~start(+mcp_port, :mcp.port_setting)
function loadPort(dir) {
  const saved = readSaved(dir);
  if (isValidPort(saved)) return saved;

  const fromEnv = Number(process.env.HOMESTEAD_MCP_PORT);
  if (isValidPort(fromEnv)) return fromEnv;

  return DEFAULT_PORT;
}

function savePort(dir, port) {
  if (!isValidPort(port)) {
    throw new Error("Port must be a whole number from 0 to 65535.");
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "agent.json"), `${JSON.stringify({ port }, null, 2)}\n`);
  return port;
}
// d~end(+mcp_port)

function readSaved(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, "agent.json"), "utf-8")).port;
  } catch {
    return undefined;
  }
}

function isValidPort(port) {
  return Number.isInteger(port) && port >= 0 && port <= 65535;
}

module.exports = { loadPort, savePort, DEFAULT_PORT };
