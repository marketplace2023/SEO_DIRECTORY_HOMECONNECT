// Minimal MCP stdio server launched by Codex for one AI-mode turn.
// It holds no data: tools/list and tools/call are forwarded to the HOME CONNECT
// API with a short-lived run token, which applies the user's visibility rules.
import { createInterface } from "node:readline";

const base = process.env.AI_BRIDGE_URL || "http://127.0.0.1:5190";
const token = process.env.AI_RUN_TOKEN || "";
const write = (message) => process.stdout.write(JSON.stringify(message) + "\n");

async function api(path, body) {
  const response = await fetch(new URL(path, base), {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", "X-AI-Run": token },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(55000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || `HTTP ${response.status}`);
  return data;
}

async function handle(message) {
  const { id, method, params } = message;
  switch (method) {
    case "initialize":
      return {
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "homeconnect", version: "1.0.0" },
        instructions: "HOME CONNECT marketplace data for the current user.",
      };
    case "ping":
      return {};
    case "tools/list": {
      const { tools } = await api("/api/ai/bridge/tools");
      return {
        tools: tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.parameters,
          annotations: { readOnlyHint: true, openWorldHint: false },
        })),
      };
    }
    case "tools/call":
      try {
        const { result } = await api("/api/ai/bridge/call", {
          name: params?.name,
          arguments: params?.arguments ?? {},
        });
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text", text: String(error.message || error) }],
        };
      }
    default:
      if (id === undefined) return undefined; // notification
      throw Object.assign(Error(`Method not found: ${method}`), {
        code: -32601,
      });
  }
}

createInterface({ input: process.stdin }).on("line", async (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return write({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
  }
  try {
    const result = await handle(message);
    if (message.id !== undefined && result !== undefined)
      write({ jsonrpc: "2.0", id: message.id, result });
  } catch (error) {
    if (message.id !== undefined)
      write({
        jsonrpc: "2.0",
        id: message.id,
        error: {
          code: error.code || -32603,
          message: String(error.message || error),
        },
      });
  }
});
