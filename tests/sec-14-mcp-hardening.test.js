"use strict";
// SEC-14: exercises the real MCP server over loopback.
const assert = require("node:assert");
const http = require("http");
const fs = require("fs");
const path = require("path");
const mcp = require("../src/services/mcp-server");

const freePort = () => new Promise(resolve => {
  const s = http.createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
const call = (port, token, body = { jsonrpc: "2.0", id: 1, method: "ping" }) => new Promise((resolve, reject) => {
  const req = http.request({ host: "127.0.0.1", port, path: "/mcp", method: "POST", agent: false,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" } }, res => {
    let raw = ""; res.on("data", c => raw += c); res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(raw) }));
  });
  req.on("error", reject); req.end(JSON.stringify(body));
});

(async () => {
  const main = fs.readFileSync(path.join(__dirname, "..", "src", "main.js"), "utf8");
  const good = mcp.createMcpClient("good", {});
  const srv = new mcp.ArgonMcpServer({ getClients: () => [good.client], executeTool: async () => ({}) });
  const port = await freePort();

  // A squatted port is reported, not replaced by another one.
  const squatter = http.createServer().listen(port, "127.0.0.1");
  await new Promise(r => squatter.on("listening", r));
  const blocked = await srv.start(port);
  assert.strictEqual(blocked.ok, false);
  assert.strictEqual(srv.running, false);
  await new Promise(r => squatter.close(r));
  assert.match(main, /reportMcpStart\(await srv\.start\(/, "toggle must report a bind failure");
  assert.match(main, /\.start\(state\.settings\.mcpPort\)\.then\(res => withContext\(ctx, \(\) => \{ reportMcpStart\(res\)/, "startup must report a bind failure");

  assert.strictEqual((await srv.start(port)).ok, true);
  try {
    // Repeated failed auth is throttled and stops filling the audit log; a valid client keeps working.
    const statuses = [];
    for (let i = 0; i < 25; i++) statuses.push((await call(port, "argon_mcp_wrong_token_value_" + i)).status);
    assert.deepStrictEqual(statuses.slice(0, 10), Array(10).fill(401));
    assert.deepStrictEqual(statuses.slice(10), Array(15).fill(429));
    assert.ok(srv.auditLog.length <= 11, "audit log flooded: " + srv.auditLog.length);
    assert.strictEqual((await call(port, good.plainToken)).status, 200);

    // Optional expiry.
    assert.strictEqual(mcp.createMcpClient("forever", {}).client.expiresAt, 0);
    const short = mcp.createMcpClient("short", {}, { expiresInDays: 1 });
    assert.ok(short.client.expiresAt > Date.now());
    srv.failedAuth = [];
    good.client.expiresAt = Date.now() - 1;
    const expired = await call(port, good.plainToken);
    assert.strictEqual(expired.status, 401);
    assert.strictEqual(expired.body.error.message, "Token expired");

    // URL tools already refuse non-web schemes (CLEAN-03); downloads use the SSRF guard (SEC-08).
    const agent = mcp.createMcpClient("nav", { navigate: true, downloads: true }).client;
    for (const name of ["argon_navigate", "argon_download_url"]) {
      const out = await srv.handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: { url: "file:///etc/passwd" } } }, agent);
      assert.strictEqual(out.error.code, -32602);
    }
    assert.match(main, /toolName === "argon_download_url"\) \{\s*await validateFetchUrl/);
  } finally { await srv.stop(); }
  console.log("SEC-14 MCP hardening checks passed");
})().catch(err => { console.error(err.message); process.exit(1); });
