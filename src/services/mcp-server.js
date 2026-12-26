/**
 * Argon Browser — Phase 3: Controlled Coding Agent MCP Server
 * Implements a loopback-only (127.0.0.1) Model Context Protocol (MCP) JSON-RPC 2.0 server.
 * Separate from unrestricted Chrome DevTools Protocol (CDP).
 * Security controls:
 *   - Strict loopback binding (127.0.0.1 only) + Host/Origin header validation
 *   - Per-client Bearer token auth (SHA-256 hash stored, timingSafeEqual comparison)
 *   - Read-only permissions by default; explicit scopes for write/navigation/forms/downloads
 *   - Hard exclusion of private tabs, cookies, passwords, auth tokens
 *   - Non-sensitive audit log (redacts secrets & private data)
 */

const http = require("http");
const crypto = require("crypto");
const { parseHttpUrl: validateSafeWebUrl } = require("../lib/url-policy");

const MCP_PROTOCOL_VERSION = "2025-03-26";
const MAX_BODY_BYTES = 256 * 1024;
const DEFAULT_MCP_PORT = 47831;
const MAX_FAILED_AUTH = 10; // per window, then failed attempts get 429
const FAILED_AUTH_WINDOW_MS = 60000;

const PERMISSION_KEYS = [
  "read_current_tab",
  "read_selected_tabs",
  "inspect_accessibility",
  "capture_screenshot",
  "developer_diagnostics",
  "navigate",
  "interact",
  "fill_forms",
  "manage_tabs",
  "downloads"
];

const DEFAULT_READONLY_PERMISSIONS = {
  read_current_tab: true,
  read_selected_tabs: false,
  inspect_accessibility: true,
  capture_screenshot: false,
  developer_diagnostics: false,
  navigate: false,
  interact: false,
  fill_forms: false,
  manage_tabs: false,
  downloads: false
};

const SENSITIVE_WRITE_TOOLS = new Set(["argon_fill_field", "argon_download_url", "argon_close_tab"]);

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token || ""), "utf8").digest("hex");
}

function constantTimeHexEqual(a, b) {
  try {
    const ba = Buffer.from(String(a || ""), "hex");
    const bb = Buffer.from(String(b || ""), "hex");
    if (ba.length !== bb.length || ba.length === 0) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch (e) {
    return false;
  }
}

function sanitizePermissions(input) {
  const src = input && typeof input === "object" ? input : {};
  const out = {};
  for (const key of PERMISSION_KEYS) {
    out[key] = typeof src[key] === "boolean" ? src[key] : DEFAULT_READONLY_PERMISSIONS[key];
  }
  return out;
}

function createMcpClient(name = "AI Coding Agent", permissions = {}, { expiresInDays = 0 } = {}) {
  const days = Number(expiresInDays) > 0 ? Math.min(Number(expiresInDays), 3650) : 0;
  const rawToken = "argon_mcp_" + crypto.randomBytes(24).toString("base64url");
  const client = {
    id: "mcp_" + Date.now() + "_" + crypto.randomBytes(3).toString("hex"),
    name: String(name || "AI Coding Agent").trim().slice(0, 48) || "AI Coding Agent",
    tokenHash: hashToken(rawToken),
    tokenPreview: rawToken.slice(0, 14) + "…",
    permissions: sanitizePermissions(permissions),
    revoked: false,
    createdAt: Date.now(),
    expiresAt: days ? Date.now() + days * 86400000 : 0, // 0 = never
    lastUsedAt: 0,
    lastAction: ""
  };
  return { client, plainToken: rawToken };
}

const TOOL_DEFINITIONS = [
  {
    name: "argon_get_current_tab",
    permission: "read_current_tab",
    description: "Read the active non-private tab's id, title, and URL (no cookies or tokens).",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "argon_list_tabs",
    permission: "read_selected_tabs",
    description: "List non-private open tabs with id, title, URL, and Space name.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "argon_inspect_accessibility",
    permission: "inspect_accessibility",
    description: "Extract structured headings, buttons, links, and form roles from the active non-private page (password values excluded).",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "argon_capture_screenshot",
    permission: "capture_screenshot",
    description: "Capture a PNG screenshot of the active non-private tab (base64).",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "argon_get_diagnostics",
    permission: "developer_diagnostics",
    description: "Read recent redacted console warnings/errors from the active non-private tab.",
    inputSchema: { type: "object", properties: {} }
  },
  {
    name: "argon_navigate",
    permission: "navigate",
    description: "Navigate the active non-private tab to an HTTP/HTTPS URL.",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] }
  },
  {
    name: "argon_click_selector",
    permission: "interact",
    description: "Click a CSS selector on the active non-private tab.",
    inputSchema: { type: "object", properties: { selector: { type: "string" } }, required: ["selector"] }
  },
  {
    name: "argon_fill_field",
    permission: "fill_forms",
    description: "Fill a non-password text field on the active non-private tab.",
    inputSchema: { type: "object", properties: { selector: { type: "string" }, value: { type: "string" } }, required: ["selector", "value"] }
  },
  {
    name: "argon_create_tab",
    permission: "manage_tabs",
    description: "Open a new non-private HTTP/HTTPS tab.",
    inputSchema: { type: "object", properties: { url: { type: "string" } } }
  },
  {
    name: "argon_close_tab",
    permission: "manage_tabs",
    description: "Close a specific non-private tab by id.",
    inputSchema: { type: "object", properties: { tabId: { type: "number" } }, required: ["tabId"] }
  },
  {
    name: "argon_download_url",
    permission: "downloads",
    description: "Start a download for an explicit HTTP/HTTPS URL via Argon's download manager.",
    inputSchema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] }
  }
];

function isLoopbackHostHeader(hostHeader, port) {
  if (!hostHeader) return false;
  const low = String(hostHeader).trim().toLowerCase();
  return low === `127.0.0.1:${port}` || low === `localhost:${port}` || low === "127.0.0.1" || low === "localhost";
}

// validateSafeWebUrl — now imported from ../lib/url-policy.js (CLEAN-03)

class ArgonMcpServer {
  constructor(adapter) {
    this.adapter = adapter; // { getClients, onActivityChange, executeTool }
    this.server = null;
    this.port = DEFAULT_MCP_PORT;
    this.running = false;
    this.activeSessions = new Map(); // clientId -> { name, action, ts }
    this.auditLog = [];
    this.rateBuckets = new Map(); // clientId -> number[]
    this.failedAuth = []; // timestamps; loopback only, so one shared bucket
  }

  recordAudit(entry) {
    const safe = {
      ts: Date.now(),
      clientId: String(entry.clientId || "anonymous").slice(0, 40),
      clientName: String(entry.clientName || "Unknown").slice(0, 48),
      tool: String(entry.tool || "").slice(0, 48),
      allowed: Boolean(entry.allowed),
      reason: String(entry.reason || "").slice(0, 80),
      tabHost: String(entry.tabHost || "").slice(0, 80)
    };
    this.auditLog.unshift(safe);
    if (this.auditLog.length > 100) this.auditLog.pop();
    if (this.adapter?.onActivityChange) this.adapter.onActivityChange();
  }

  authenticateRequest(authHeader) {
    if (!authHeader || !String(authHeader).startsWith("Bearer ")) return null;
    const token = String(authHeader).slice(7).trim();
    if (!token || token.length < 16) return null;
    const incomingHash = hashToken(token);
    const clients = this.adapter?.getClients ? this.adapter.getClients() : [];
    for (const c of clients) {
      if (c && constantTimeHexEqual(incomingHash, c.tokenHash)) {
        if (c.revoked) return { client: c, revoked: true };
        if (c.expiresAt && Date.now() >= c.expiresAt) return { client: c, revoked: false, expired: true };
        return { client: c, revoked: false };
      }
    }
    return null;
  }

  isRateLimited(clientId, now = Date.now()) {
    const arr = (this.rateBuckets.get(clientId) || []).filter(t => now - t < 10000);
    if (arr.length >= 30) { this.rateBuckets.set(clientId, arr); return true; }
    arr.push(now);
    this.rateBuckets.set(clientId, arr);
    return false;
  }

  // Valid tokens are never throttled, so another local process cannot lock out real clients.
  // Once over the limit, failures are no longer audited, so they cannot push real entries out.
  isFailedAuthLimited(now = Date.now()) {
    this.failedAuth = this.failedAuth.filter(t => now - t < FAILED_AUTH_WINDOW_MS);
    if (this.failedAuth.length >= MAX_FAILED_AUTH) return true;
    this.failedAuth.push(now);
    return false;
  }

  async handleJsonRpc(msg, client) {
    if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      return { jsonrpc: "2.0", id: msg?.id ?? null, error: { code: -32600, message: "Invalid JSON-RPC 2.0 request" } };
    }
    const id = msg.id ?? null;

    if (msg.method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          serverInfo: { name: "argon-browser-mcp", version: "0.7.0" },
          capabilities: { tools: {} }
        }
      };
    }

    if (msg.method === "ping") {
      return { jsonrpc: "2.0", id, result: { ok: true } };
    }

    if (msg.method === "tools/list") {
      const permitted = TOOL_DEFINITIONS.filter(t => client.permissions && client.permissions[t.permission]);
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: permitted.map(t => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }))
        }
      };
    }

    if (msg.method === "tools/call") {
      const toolName = msg.params?.name;
      const args = msg.params?.arguments || {};
      const spec = TOOL_DEFINITIONS.find(t => t.name === toolName);
      if (!spec) {
        this.recordAudit({ clientId: client.id, clientName: client.name, tool: toolName, allowed: false, reason: "unknown-tool" });
        return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
      }
      if (!client.permissions || !client.permissions[spec.permission]) {
        this.recordAudit({ clientId: client.id, clientName: client.name, tool: toolName, allowed: false, reason: `missing-permission:${spec.permission}` });
        return { jsonrpc: "2.0", id, error: { code: -32001, message: `Permission denied: ${spec.permission} is not granted to this client` } };
      }
      if (toolName === "argon_navigate" || toolName === "argon_download_url" || (toolName === "argon_create_tab" && args.url)) {
        const uCheck = validateSafeWebUrl(args.url);
        if (!uCheck.ok) {
          this.recordAudit({ clientId: client.id, clientName: client.name, tool: toolName, allowed: false, reason: "blocked-url-scheme" });
          return { jsonrpc: "2.0", id, error: { code: -32602, message: uCheck.error } };
        }
        args.url = uCheck.url;
      }

      client.lastUsedAt = Date.now();
      client.lastAction = toolName;
      this.activeSessions.set(client.id, { name: client.name, action: toolName, ts: Date.now() });
      if (this.adapter?.onActivityChange) this.adapter.onActivityChange();

      try {
        const out = await this.adapter.executeTool(toolName, args, client);
        this.recordAudit({ clientId: client.id, clientName: client.name, tool: toolName, allowed: true, reason: "ok", tabHost: out?.host || "" });
        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(out, null, 2) }]
          }
        };
      } catch (err) {
        this.recordAudit({ clientId: client.id, clientName: client.name, tool: toolName, allowed: false, reason: String(err.message || "tool-error") });
        return { jsonrpc: "2.0", id, error: { code: -32000, message: String(err.message || err) } };
      } finally {
        setTimeout(() => {
          const cur = this.activeSessions.get(client.id);
          if (cur && Date.now() - cur.ts >= 4000) {
            this.activeSessions.delete(client.id);
            if (this.adapter?.onActivityChange) this.adapter.onActivityChange();
          }
        }, 4500);
      }
    }

    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
  }

  start(port = DEFAULT_MCP_PORT) {
    if (this.running) return Promise.resolve({ ok: true, port: this.port, endpoint: `http://127.0.0.1:${this.port}/mcp` });
    const targetPort = Math.max(1024, Math.min(65535, Number(port) || DEFAULT_MCP_PORT));
    this.port = targetPort;

    return new Promise((resolve) => {
      const server = http.createServer((req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");

        if (!isLoopbackHostHeader(req.headers.host, this.port)) {
          res.writeHead(403);
          return res.end(JSON.stringify({ error: "Forbidden host header (loopback only)" }));
        }
        if (req.headers.origin) {
          res.writeHead(403);
          return res.end(JSON.stringify({ error: "Cross-origin browser requests are forbidden" }));
        }
        if (req.method !== "POST" || req.url !== "/mcp") {
          res.writeHead(404);
          return res.end(JSON.stringify({ error: "Use POST /mcp with Bearer token" }));
        }

        const auth = this.authenticateRequest(req.headers.authorization);
        if (!auth || auth.revoked || auth.expired) {
          if (this.isFailedAuthLimited()) {
            res.writeHead(429);
            return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32003, message: "Too many failed attempts" } }));
          }
          const [reason, message] = auth?.revoked ? ["revoked-client", "Client revoked"]
            : auth?.expired ? ["expired-token", "Token expired"] : ["invalid-token", "Unauthorized"];
          this.recordAudit({ tool: "auth", allowed: false, reason });
          res.writeHead(401);
          return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32002, message } }));
        }
        if (this.isRateLimited(auth.client.id)) {
          res.writeHead(429);
          return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32003, message: "Rate limit exceeded" } }));
        }

        let raw = "";
        let tooLarge = false;
        req.on("data", chunk => {
          raw += chunk;
          if (raw.length > MAX_BODY_BYTES) {
            tooLarge = true;
            req.destroy();
          }
        });
        req.on("end", async () => {
          if (tooLarge) {
            res.writeHead(413);
            return res.end(JSON.stringify({ error: "Payload too large" }));
          }
          let parsed;
          try { parsed = JSON.parse(raw); }
          catch (e) {
            res.writeHead(400);
            return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
          }
          const reply = await this.handleJsonRpc(parsed, auth.client);
          res.writeHead(200);
          res.end(JSON.stringify(reply));
        });
      });

      server.on("error", (err) => {
        this.running = false;
        resolve({ ok: false, error: err.message });
      });

      // Strictly bind loopback 127.0.0.1 — never wildcard/external interfaces
      server.listen(this.port, "127.0.0.1", () => {
        this.server = server;
        this.running = true;
        resolve({ ok: true, port: this.port, endpoint: `http://127.0.0.1:${this.port}/mcp` });
      });
    });
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.server) { this.running = false; this.activeSessions.clear(); return resolve({ ok: true }); }
      if (typeof this.server.closeAllConnections === "function") this.server.closeAllConnections();
      this.server.close(() => {
        this.server = null;
        this.running = false;
        this.activeSessions.clear();
        if (this.adapter?.onActivityChange) this.adapter.onActivityChange();
        resolve({ ok: true });
      });
    });
  }

  getActiveSessionList() {
    const now = Date.now();
    const out = [];
    for (const [id, info] of this.activeSessions.entries()) {
      if (now - info.ts < 30000) out.push({ clientId: id, ...info });
    }
    return out;
  }

  getPublicStatus(clients = []) {
    return {
      running: this.running,
      port: this.port,
      endpoint: `http://127.0.0.1:${this.port}/mcp`,
      protocolVersion: MCP_PROTOCOL_VERSION,
      permissionKeys: PERMISSION_KEYS,
      activeSessions: this.getActiveSessionList(),
      clients: clients.map(c => ({
        id: c.id,
        name: c.name,
        tokenPreview: c.tokenPreview,
        permissions: c.permissions,
        revoked: Boolean(c.revoked),
        createdAt: c.createdAt,
        expiresAt: c.expiresAt || 0,
        lastUsedAt: c.lastUsedAt,
        lastAction: c.lastAction
      })),
      auditLog: this.auditLog.slice(0, 40)
    };
  }
}

module.exports = {
  MCP_PROTOCOL_VERSION,
  DEFAULT_MCP_PORT,
  PERMISSION_KEYS,
  DEFAULT_READONLY_PERMISSIONS,
  SENSITIVE_WRITE_TOOLS,
  TOOL_DEFINITIONS,
  hashToken,
  sanitizePermissions,
  createMcpClient,
  isLoopbackHostHeader,
  validateSafeWebUrl,
  ArgonMcpServer
};
