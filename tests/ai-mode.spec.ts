import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createSeed } from "../src/data/seed";
import { visibleState } from "../server/security/visibility";
import { Database } from "../server/database/database";
import { AiAssistant, sanitizeAnswer } from "../server/ai/assistant";
import { findTool } from "../server/ai/tools";
import { turnPrompt } from "../server/ai/prompt";
import type { AiProvider } from "../server/ai/types";
import type { AiStreamEvent } from "../src/domain/ai-mode";
import type { AuthUser } from "../src/auth/types";

const owner: AuthUser = {
  id: "demo-owner",
  name: "Carolina",
  email: "carolina@example.test",
  role: "owner",
  demo: true,
  emailVerified: true,
};

test("AI tools read only the data visible to the account", () => {
  const seed = createSeed();
  const visitor = {
    state: visibleState(seed, null),
    user: null,
    language: "es" as const,
  };
  const search = findTool("search_professionals")!.run(
    { query: "techadores" },
    visitor,
  ) as {
    results: { id: string; categoryId: string }[];
  };
  expect(search.results.length).toBeGreaterThan(0);
  expect(search.results.every((r) => r.categoryId === "roofing")).toBe(true);
  expect(findTool("my_activity")!.run({}, visitor)).toEqual({
    signedIn: false,
  });

  const signedIn = {
    state: visibleState(seed, owner),
    user: owner,
    language: "es" as const,
  };
  const activity = findTool("my_activity")!.run({}, signedIn) as {
    requests: { proposals: unknown[] }[];
  };
  expect(activity.requests.length).toBeGreaterThan(0);
  const profiles = findTool("get_professionals")!.run(
    { ids: [seed.professionals[0].id, "missing"] },
    signedIn,
  ) as { id: string; error?: string }[];
  expect(profiles[0].error).toBeUndefined();
  expect(profiles[1].error).toBeTruthy();
});

test("answers keep only visible ids and fall back to plain text", () => {
  const state = visibleState(createSeed(), null);
  const [a, b] = state.professionals;
  const answer = sanitizeAnswer(
    JSON.stringify({
      text: "ok",
      professionalIds: [a.id, "invented", a.id],
      comparison: {
        title: "x",
        professionalIds: [a.id, b.id, "invented"],
        recommendation: "r",
        notes: [{ professionalId: "invented", note: "n" }],
      },
      suggestions: ["uno", " "],
    }),
    state,
  );
  expect(answer.professionalIds).toEqual([a.id]);
  expect(answer.comparison?.professionalIds).toEqual([a.id, b.id]);
  expect(answer.comparison?.notes).toEqual([]);
  expect(answer.suggestions).toEqual(["uno"]);
  expect(sanitizeAnswer("plain", state).text).toBe("plain");
  expect(
    turnPrompt({
      history: [{ role: "assistant", answer: { ...answer, comparison: null } }],
      message: "compara estos",
      user: null,
      language: "es",
    }),
  ).toContain(`[shown professional ids: ${a.id}]`);
});

test("assistant runs a turn with any provider and stores the conversation", async () => {
  const database = new Database();
  await database.initialize();
  const seed = createSeed();
  const provider: AiProvider = {
    id: "fake",
    label: "Fake",
    unavailableReason: async () => null,
    listModels: async () => [
      {
        id: "m1",
        name: "M1",
        description: "",
        efforts: ["low", "high"],
        defaultEffort: "low",
      },
    ],
    async runTurn(input) {
      expect(input.effort).toBe("high");
      const found = (await input.executor.call("search_professionals", {
        query: "pintura",
      })) as { results: { id: string }[] };
      return JSON.stringify({
        text: "Encontré pintores.",
        professionalIds: found.results.map((r) => r.id),
        comparison: null,
        suggestions: ["Compáralos"],
      });
    },
  };
  const assistant = new AiAssistant(database, provider, {
    maxConcurrent: 1,
    allowGuests: true,
  });
  const events: AiStreamEvent[] = [];
  await assistant.chat({
    input: {
      client: "client-123456",
      message: "pintores",
      model: "m1",
      effort: "high",
      language: "es",
    },
    namespace: "default",
    user: null,
    state: visibleState(seed, null),
    emit: (event) => events.push(event),
    signal: new AbortController().signal,
  });
  expect(events.map((e) => e.type)).toEqual([
    "conversation",
    "user",
    "tool",
    "message",
  ]);
  const owner = assistant.ownerKey(null, "client-123456");
  const [summary] = await assistant.list("default", owner);
  const stored = await assistant.get("default", owner, summary.id);
  expect(stored?.messages).toHaveLength(2);
  expect(
    await assistant.list("default", assistant.ownerKey(null, "other-client")),
  ).toEqual([]);
  expect(await assistant.remove("default", owner, summary.id)).toBe(true);
  await database.close();
});

test("MCP bridge forwards tools to the API with the run token", async () => {
  const server = createServer((req, res) => {
    expect(req.headers["x-ai-run"]).toBe("token-1");
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      res.end(
        req.url === "/api/ai/bridge/tools"
          ? JSON.stringify({
              tools: [
                { name: "t", description: "d", parameters: { type: "object" } },
              ],
            })
          : JSON.stringify({ result: { echo: JSON.parse(body).arguments } }),
      );
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const port = (server.address() as { port: number }).port;
  const child = spawn(process.execPath, ["scripts/ai-mcp-bridge.mjs"], {
    env: {
      ...process.env,
      AI_BRIDGE_URL: `http://127.0.0.1:${port}`,
      AI_RUN_TOKEN: "token-1",
    },
  });
  const replies: any[] = [];
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) =>
    chunk
      .split("\n")
      .filter(Boolean)
      .forEach((line) => replies.push(JSON.parse(line))),
  );
  const send = (message: object) =>
    child.stdin.write(JSON.stringify(message) + "\n");
  send({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18" },
  });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "t", arguments: { q: 1 } },
  });
  await expect.poll(() => replies.length).toBe(3);
  child.kill();
  server.close();
  expect(replies[1].result.tools[0]).toMatchObject({
    name: "t",
    inputSchema: { type: "object" },
  });
  expect(JSON.parse(replies[2].result.content[0].text)).toEqual({
    echo: { q: 1 },
  });
});
