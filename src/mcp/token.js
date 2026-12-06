const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

// d~start(+mcp_token, :mcp.server)
function loadOrCreateToken(dir) {
  const file = path.join(dir, "agent-token");

  try {
    const existing = fs.readFileSync(file, "utf-8").trim();
    if (existing) return existing;
  } catch {
    // No token yet.
  }

  const token = crypto.randomBytes(24).toString("hex");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, `${token}\n`, { mode: 0o600 });
  return token;
}
// d~end(+mcp_token)

module.exports = { loadOrCreateToken };
