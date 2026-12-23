import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { z } from "zod";
import type { Database } from "../database/database";
import type { AuthUser } from "../../src/auth/types";
import type { DemoState } from "../../src/domain/types";
import {
  aiChatInputSchema,
  aiEfforts,
  type AiEffort,
  type AiStreamEvent,
} from "../../src/domain/ai-mode";
import { RateLimit } from "../security/rate-limit";
import { AiAssistant } from "./assistant";
import { CodexProvider } from "./providers/codex";
import { OpenAiApiProvider } from "./providers/openai-api";
import type { AiProvider } from "./types";

/** Selects the provider from AI_PROVIDER (codex by default). */
export function createAiAssistant(database: Database, apiPort: number) {
  const providerId = (process.env.AI_PROVIDER || "codex").toLowerCase();
  const provider: AiProvider =
    providerId === "openai"
      ? new OpenAiApiProvider()
      : new CodexProvider({
          directory: resolve(process.env.AI_DIR || ".local/ai"),
          bridgeUrl: process.env.AI_BRIDGE_URL || `http://127.0.0.1:${apiPort}`,
          timeoutMs: Number(process.env.AI_TIMEOUT_MS || 240000),
        });
  const effort = process.env.AI_EFFORT as AiEffort | undefined;
  return new AiAssistant(database, provider, {
    maxConcurrent: Number(process.env.AI_MAX_CONCURRENT || 2),
    defaultModel: process.env.AI_MODEL || undefined,
    defaultEffort: effort && aiEfforts.includes(effort) ? effort : undefined,
    allowGuests: process.env.AI_ALLOW_GUESTS !== "false",
  });
}

const limiter = new RateLimit();
const clientId = z
  .string()
  .min(8)
  .max(80)
  .regex(/^[a-zA-Z0-9_-]+$/);

async function readJson(req: IncomingMessage) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 64000) throw Error("Payload too large");
  }
  return body ? JSON.parse(body) : {};
}

/**
 * Handles /api/ai/*. Runs outside the API mutation queue: a turn can take
 * minutes and only writes its own conversation rows.
 */
export async function aiRoutes({
  req,
  res,
  url,
  assistant,
  user,
  session,
  state,
  ip,
}: {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  assistant: AiAssistant;
  user: AuthUser | null;
  session: string;
  /** Returns the state filtered for the user. */
  state: () => DemoState;
  ip: string;
}): Promise<boolean> {
  if (!url.pathname.startsWith("/api/ai/")) return false;
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  try {
    // Tool bridge used by the provider process; authorised by the run token only.
    if (url.pathname.startsWith("/api/ai/bridge/")) {
      if (req.headers.origin) return (send(403, { error: "Forbidden" }), true);
      const executor = assistant.bridge(String(req.headers["x-ai-run"] || ""));
      if (!executor) return (send(401, { error: "Run expired." }), true);
      if (req.method === "GET" && url.pathname === "/api/ai/bridge/tools")
        return (
          send(200, {
            tools: executor.tools.map(({ name, description, parameters }) => ({
              name,
              description,
              parameters,
            })),
          }),
          true
        );
      if (req.method === "POST" && url.pathname === "/api/ai/bridge/call") {
        const input = z
          .object({ name: z.string().max(80), arguments: z.unknown() })
          .parse(await readJson(req));
        try {
          send(200, {
            result: await executor.call(input.name, input.arguments),
          });
        } catch (error) {
          send(400, {
            error:
              error instanceof z.ZodError
                ? `Invalid arguments: ${error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`
                : (error as Error).message,
          });
        }
        return true;
      }
      return (send(404, { error: "Not found" }), true);
    }

    if (req.method === "GET" && url.pathname === "/api/ai/config")
      return (send(200, await assistant.config(user)), true);

    const client = clientId.safeParse(url.searchParams.get("client") || "");
    const owner = assistant.ownerKey(user, client.success ? client.data : "");
    if (!user && !client.success)
      return (
        send(400, { error: "Falta el identificador del navegador." }),
        true
      );

    if (req.method === "GET" && url.pathname === "/api/ai/conversations")
      return (
        send(200, { conversations: await assistant.list(session, owner) }),
        true
      );
    const match = url.pathname.match(
      /^\/api\/ai\/conversations\/([a-zA-Z0-9-]{1,80})(\/delete)?$/,
    );
    if (match && req.method === "GET" && !match[2]) {
      const conversation = await assistant.get(session, owner, match[1]);
      return (
        conversation
          ? send(200, { conversation })
          : send(404, { error: "Conversación no encontrada." }),
        true
      );
    }
    if (match && req.method === "POST" && match[2]) {
      const removed = await assistant.remove(session, owner, match[1]);
      return (send(removed ? 200 : 404, { ok: removed }), true);
    }

    if (req.method === "POST" && url.pathname === "/api/ai/chat") {
      const input = aiChatInputSchema.parse(await readJson(req));
      if (!limiter.allow(`${session}:${ip}:${owner}`, 40, 15 * 60000))
        return (
          send(429, { error: "Demasiadas consultas. Espera unos minutos." }),
          true
        );
      res.writeHead(200, {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "X-Accel-Buffering": "no",
      });
      const emit = (event: AiStreamEvent) => {
        if (!res.writableEnded) res.write(JSON.stringify(event) + "\n");
      };
      const controller = new AbortController();
      res.on("close", () => {
        if (!res.writableFinished) controller.abort();
      });
      try {
        await assistant.chat({
          input: {
            ...input,
            client: client.success ? client.data : input.client,
          },
          namespace: session,
          user,
          state: state(),
          emit,
          signal: controller.signal,
        });
      } catch (error) {
        emit({
          type: "error",
          error:
            error instanceof Error
              ? error.message
              : "No se pudo completar la respuesta.",
        });
      }
      emit({ type: "done" });
      res.end();
      return true;
    }
    send(404, { error: "Not found" });
  } catch (error) {
    if (res.headersSent) res.end();
    else
      send(400, {
        error:
          error instanceof z.ZodError
            ? "Revisa el mensaje enviado."
            : (error as Error).message,
      });
  }
  return true;
}
