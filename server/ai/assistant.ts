// AI mode orchestration: conversations, turn execution, tool calls and answer
// validation. Independent of the provider that generates the answer.
import { randomUUID } from "node:crypto";
import type { Database } from "../database/database";
import type { AuthUser } from "../../src/auth/types";
import type { DemoState, Language } from "../../src/domain/types";
import {
  aiAnswerSchema,
  type AiAnswer,
  type AiChatInput,
  type AiConfig,
  type AiConversation,
  type AiConversationSummary,
  type AiEffort,
  type AiMessage,
  type AiStreamEvent,
  type AiToolTrace,
} from "../../src/domain/ai-mode";
import { aiTools, findTool } from "./tools";
import { answerJsonSchema, assistantInstructions, turnPrompt } from "./prompt";
import type { AiHistoryMessage, AiProvider, AiToolExecutor } from "./types";

type Run = {
  executor: AiToolExecutor;
  expires: number;
};

export class AiAssistant {
  private readonly runs = new Map<string, Run>();
  private readonly busy = new Set<string>();

  constructor(
    private readonly database: Database,
    readonly provider: AiProvider,
    private readonly options: {
      maxConcurrent: number;
      defaultModel?: string;
      defaultEffort?: AiEffort;
      allowGuests: boolean;
    },
  ) {}

  ownerKey(user: AuthUser | null, client: string) {
    return user ? `user:${user.id}` : `guest:${client}`;
  }

  async config(user: AuthUser | null): Promise<AiConfig> {
    const reason =
      !user && !this.options.allowGuests
        ? "Inicia sesión para usar el modo IA."
        : await this.provider.unavailableReason();
    const models = reason ? [] : await this.provider.listModels();
    const model =
      models.find((m) => m.id === this.options.defaultModel) ?? models[0];
    return {
      provider: { id: this.provider.id, label: this.provider.label },
      available: !reason && models.length > 0,
      reason,
      models,
      defaultModel: model?.id ?? "",
      defaultEffort:
        this.options.defaultEffort &&
        model?.efforts.includes(this.options.defaultEffort)
          ? this.options.defaultEffort
          : (model?.defaultEffort ?? "medium"),
    };
  }

  async list(
    namespace: string,
    owner: string,
  ): Promise<AiConversationSummary[]> {
    const result = await this.database.sql.query<{
      id: string;
      title: string;
      updated_at: Date;
    }>(
      "SELECT id,title,updated_at FROM ai_conversation WHERE namespace=$1 AND owner_key=$2 ORDER BY updated_at DESC LIMIT 50",
      [namespace, owner],
    );
    return result.rows.map((row) => ({
      id: row.id,
      title: row.title,
      updatedAt: new Date(row.updated_at).toISOString(),
    }));
  }

  async get(
    namespace: string,
    owner: string,
    id: string,
  ): Promise<AiConversation | null> {
    const conversation = await this.database.sql.query<{
      id: string;
      title: string;
      updated_at: Date;
    }>(
      "SELECT id,title,updated_at FROM ai_conversation WHERE namespace=$1 AND owner_key=$2 AND id=$3",
      [namespace, owner, id],
    );
    const row = conversation.rows[0];
    if (!row) return null;
    const messages = await this.database.sql.query<{ data: AiMessage }>(
      "SELECT data FROM ai_message WHERE namespace=$1 AND conversation_id=$2 ORDER BY position",
      [namespace, id],
    );
    return {
      id: row.id,
      title: row.title,
      updatedAt: new Date(row.updated_at).toISOString(),
      messages: messages.rows.map((m) => m.data),
    };
  }

  async remove(namespace: string, owner: string, id: string) {
    const result = await this.database.sql.query(
      "DELETE FROM ai_conversation WHERE namespace=$1 AND owner_key=$2 AND id=$3",
      [namespace, owner, id],
    );
    return (result.affectedRows ?? 0) > 0;
  }

  /** Tool access for out-of-process providers (Codex MCP bridge). */
  bridge(token: string) {
    const now = Date.now();
    for (const [key, run] of this.runs)
      if (run.expires < now) this.runs.delete(key);
    return this.runs.get(token)?.executor;
  }

  private async append(
    namespace: string,
    conversationId: string,
    message: AiMessage,
  ) {
    await this.database.sql.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO ai_message(namespace,conversation_id,id,position,role,data)
         SELECT $1,$2,$3,COALESCE(MAX(position),0)+1,$4,$5 FROM ai_message WHERE namespace=$1 AND conversation_id=$2`,
        [
          namespace,
          conversationId,
          message.id,
          message.role,
          JSON.stringify(message),
        ],
      );
      await tx.query(
        "UPDATE ai_conversation SET updated_at=now() WHERE namespace=$1 AND id=$2",
        [namespace, conversationId],
      );
    });
  }

  async chat({
    input,
    namespace,
    user,
    state,
    emit,
    signal,
  }: {
    input: AiChatInput;
    namespace: string;
    user: AuthUser | null;
    /** State already filtered for this user. */
    state: DemoState;
    emit: (event: AiStreamEvent) => void;
    signal: AbortSignal;
  }) {
    const owner = this.ownerKey(user, input.client);
    const config = await this.config(user);
    if (!config.available)
      throw Error(config.reason || "El modo IA no está disponible.");
    if (this.busy.has(owner))
      throw Error("Ya hay una respuesta en curso en esta cuenta.");
    if (this.busy.size >= this.options.maxConcurrent)
      throw Error("El asistente está ocupado. Inténtalo en unos segundos.");
    const model =
      config.models.find((m) => m.id === input.model) ??
      config.models.find((m) => m.id === config.defaultModel)!;
    const effort =
      input.effort && model.efforts.includes(input.effort)
        ? input.effort
        : model.efforts.includes(config.defaultEffort)
          ? config.defaultEffort
          : model.defaultEffort;
    this.busy.add(owner);
    const token = randomUUID();
    try {
      let conversation = input.conversationId
        ? await this.get(namespace, owner, input.conversationId)
        : null;
      if (input.conversationId && !conversation)
        throw Error("La conversación no existe.");
      if (!conversation) {
        const id = randomUUID();
        const title = input.message.replace(/\s+/g, " ").slice(0, 80);
        await this.database.sql.query(
          "INSERT INTO ai_conversation(namespace,id,owner_key,title) VALUES($1,$2,$3,$4)",
          [namespace, id, owner, title],
        );
        conversation = {
          id,
          title,
          updatedAt: new Date().toISOString(),
          messages: [],
        };
      }
      emit({
        type: "conversation",
        conversation: {
          id: conversation.id,
          title: conversation.title,
          updatedAt: new Date().toISOString(),
        },
      });
      const userMessage: AiMessage = {
        id: randomUUID(),
        role: "user",
        text: input.message,
        createdAt: new Date().toISOString(),
      };
      await this.append(namespace, conversation.id, userMessage);
      emit({ type: "user", message: userMessage });

      const traces: AiToolTrace[] = [];
      const language: Language = input.language;
      const executor: AiToolExecutor = {
        tools: aiTools,
        async call(name, args) {
          const tool = findTool(name);
          if (!tool) throw Error(`Unknown tool ${name}`);
          const record = args && typeof args === "object" ? args : {};
          const trace: AiToolTrace = {
            name,
            label: tool.label(record as Record<string, unknown>, language),
          };
          emit({ type: "tool", tool: trace });
          const result = tool.run(args, { state, user, language });
          const counted = result as { total?: number } | unknown[];
          trace.count = Array.isArray(counted)
            ? counted.length
            : typeof counted?.total === "number"
              ? counted.total
              : undefined;
          traces.push(trace);
          return result;
        },
      };
      this.runs.set(token, {
        executor,
        expires: Date.now() + 10 * 60000,
      });
      const history: AiHistoryMessage[] = conversation.messages.map((m) =>
        m.role === "user"
          ? { role: "user", text: m.text }
          : { role: "assistant", answer: m.answer },
      );
      const started = Date.now();
      const raw = await this.provider.runTurn({
        model: model.id,
        effort,
        instructions: assistantInstructions(),
        prompt: turnPrompt({ history, message: input.message, user, language }),
        outputSchema: answerJsonSchema as unknown as Record<string, unknown>,
        executor,
        runToken: token,
        signal,
        onEvent: (event) => {
          if (event.type === "status") emit(event);
        },
      });
      const answer = sanitizeAnswer(raw, state);
      const assistantMessage: AiMessage = {
        id: randomUUID(),
        role: "assistant",
        answer,
        createdAt: new Date().toISOString(),
        meta: {
          provider: this.provider.id,
          model: model.id,
          effort,
          durationMs: Date.now() - started,
          tools: traces,
        },
      };
      await this.append(namespace, conversation.id, assistantMessage);
      emit({ type: "message", message: assistantMessage });
    } finally {
      this.runs.delete(token);
      this.busy.delete(owner);
    }
  }
}

/** Accepts only well-formed answers and ids the current user can see. */
export function sanitizeAnswer(raw: string, state: DemoState): AiAnswer {
  let answer: AiAnswer;
  try {
    const json = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
    answer = aiAnswerSchema.parse(JSON.parse(json));
  } catch {
    return {
      text: raw.trim() || "No se obtuvo respuesta.",
      professionalIds: [],
      comparison: null,
      suggestions: [],
    };
  }
  const visible = new Set(state.professionals.map((p) => p.id));
  const valid = (ids: string[]) =>
    [...new Set(ids)].filter((id) => visible.has(id));
  const compared = answer.comparison
    ? valid(answer.comparison.professionalIds)
    : [];
  return {
    text: answer.text,
    professionalIds: valid(answer.professionalIds).slice(0, 12),
    comparison:
      answer.comparison && compared.length >= 2
        ? {
            ...answer.comparison,
            professionalIds: compared,
            notes: answer.comparison.notes.filter((n) =>
              compared.includes(n.professionalId),
            ),
          }
        : null,
    suggestions: answer.suggestions
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 3),
  };
}
