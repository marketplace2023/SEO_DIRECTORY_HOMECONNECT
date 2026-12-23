// Shared contract between the AI mode UI and the server. Provider details stay on the server.
import { z } from "zod";

export const aiEfforts = [
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
] as const;
export type AiEffort = (typeof aiEfforts)[number];

export const aiAnswerSchema = z.object({
  text: z.string().max(20000),
  professionalIds: z.array(z.string().max(100)).max(24),
  comparison: z
    .object({
      title: z.string().max(300),
      professionalIds: z.array(z.string().max(100)).max(8),
      recommendation: z.string().max(4000),
      notes: z
        .array(
          z.object({
            professionalId: z.string().max(100),
            note: z.string().max(1000),
          }),
        )
        .max(8),
    })
    .nullable(),
  suggestions: z.array(z.string().max(200)).max(4),
});
export type AiAnswer = z.infer<typeof aiAnswerSchema>;

export type AiToolTrace = { name: string; label: string; count?: number };

export type AiMessage =
  | { id: string; role: "user"; text: string; createdAt: string }
  | {
      id: string;
      role: "assistant";
      answer: AiAnswer;
      createdAt: string;
      meta: {
        provider: string;
        model: string;
        effort: AiEffort;
        durationMs: number;
        tools: AiToolTrace[];
      };
    };

export type AiConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
};
export type AiConversation = AiConversationSummary & {
  messages: AiMessage[];
};

export type AiModelOption = {
  id: string;
  name: string;
  description: string;
  efforts: AiEffort[];
  defaultEffort: AiEffort;
};
export type AiConfig = {
  provider: { id: string; label: string };
  available: boolean;
  reason: string | null;
  models: AiModelOption[];
  defaultModel: string;
  defaultEffort: AiEffort;
};

/** Newline-delimited events streamed by POST /api/ai/chat. */
export type AiStreamEvent =
  | { type: "conversation"; conversation: AiConversationSummary }
  | { type: "user"; message: AiMessage }
  | { type: "status"; text: string }
  | { type: "tool"; tool: AiToolTrace }
  | { type: "message"; message: AiMessage }
  | { type: "error"; error: string }
  | { type: "done" };

export const aiChatInputSchema = z.object({
  conversationId: z.string().max(80).optional(),
  client: z
    .string()
    .min(8)
    .max(80)
    .regex(/^[a-zA-Z0-9_-]+$/),
  message: z.string().trim().min(1).max(4000),
  model: z.string().max(100).optional(),
  effort: z.enum(aiEfforts).optional(),
  language: z.enum(["es", "en"]),
});
export type AiChatInput = z.infer<typeof aiChatInputSchema>;
