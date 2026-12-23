// Provider-agnostic contracts for the AI mode. Codex CLI is the first provider;
// an API provider implements the same interface without touching routes or UI.
import type { DemoState, Language } from "../../src/domain/types";
import type { AuthUser } from "../../src/auth/types";
import type { AiAnswer, AiEffort } from "../../src/domain/ai-mode";

export type { AiAnswer, AiEffort };

export type AiModel = {
  id: string;
  name: string;
  description: string;
  efforts: AiEffort[];
  defaultEffort: AiEffort;
};

/** Previous turns sent to the model. The site owns the history, not the provider. */
export type AiHistoryMessage =
  { role: "user"; text: string } | { role: "assistant"; answer: AiAnswer };

export type AiToolContext = {
  state: DemoState;
  user: AuthUser | null;
  language: Language;
};

export type AiTool = {
  name: string;
  description: string;
  /** JSON Schema for the arguments, shared by MCP and function calling. */
  parameters: Record<string, unknown>;
  /** Short progress label shown while the tool runs. */
  label: (args: Record<string, unknown>, language: Language) => string;
  run: (args: unknown, context: AiToolContext) => unknown;
};

/** Executes a tool for the current turn and reports progress to the client. */
export type AiToolExecutor = {
  tools: AiTool[];
  call: (name: string, args: unknown) => Promise<unknown>;
};

export type AiProviderEvent =
  | { type: "status"; text: string }
  | { type: "usage"; inputTokens: number; outputTokens: number };

export type AiTurnInput = {
  model: string;
  effort: AiEffort;
  instructions: string;
  prompt: string;
  outputSchema: Record<string, unknown>;
  executor: AiToolExecutor;
  /** Opaque value used by out-of-process providers to call tools back. */
  runToken: string;
  signal: AbortSignal;
  onEvent: (event: AiProviderEvent) => void;
};

export interface AiProvider {
  readonly id: string;
  readonly label: string;
  /** Explains why the provider cannot run, or null when ready. */
  unavailableReason(): Promise<string | null>;
  listModels(): Promise<AiModel[]>;
  /** Runs one assistant turn (including any tool calls) and returns the raw final text. */
  runTurn(input: AiTurnInput): Promise<string>;
}
