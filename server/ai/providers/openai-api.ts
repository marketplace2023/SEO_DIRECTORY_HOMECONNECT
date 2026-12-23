// Prepared API provider (OpenAI Responses API with function calling).
// Enable with AI_PROVIDER=openai and OPENAI_API_KEY. It uses the same tools,
// instructions, prompt and answer schema as the Codex provider; only the tool
// loop runs here instead of inside Codex. Not exercised against the live API yet.
import type { AiModel, AiProvider, AiTurnInput } from "../types";
import type { AiEffort } from "../../../src/domain/ai-mode";

const MAX_TOOL_ROUNDS = 8;

export class OpenAiApiProvider implements AiProvider {
  readonly id = "openai";
  readonly label = "OpenAI API";
  private readonly key = process.env.OPENAI_API_KEY || "";
  private readonly base = (
    process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
  ).replace(/\/$/, "");

  async unavailableReason() {
    return this.key ? null : "Falta OPENAI_API_KEY en el servidor.";
  }

  async listModels(): Promise<AiModel[]> {
    const efforts: AiEffort[] = ["minimal", "low", "medium", "high"];
    return (process.env.OPENAI_MODELS || "gpt-5")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
      .map((id) => ({
        id,
        name: id,
        description: "",
        efforts,
        defaultEffort: "medium",
      }));
  }

  private async request(body: Record<string, unknown>, signal: AbortSignal) {
    const response = await fetch(`${this.base}/responses`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal,
    });
    const data = await response.json();
    if (!response.ok)
      throw Error(data?.error?.message || `OpenAI HTTP ${response.status}`);
    return data as {
      id: string;
      output: {
        type: string;
        call_id?: string;
        name?: string;
        arguments?: string;
        content?: { type: string; text?: string }[];
      }[];
      usage?: { input_tokens: number; output_tokens: number };
    };
  }

  async runTurn(input: AiTurnInput) {
    const tools = input.executor.tools.map((tool) => ({
      type: "function",
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
      strict: false,
    }));
    let body: Record<string, unknown> = {
      model: input.model,
      instructions: input.instructions,
      input: input.prompt,
      tools,
      reasoning: { effort: input.effort },
      text: {
        format: {
          type: "json_schema",
          name: "assistant_answer",
          schema: input.outputSchema,
          strict: true,
        },
      },
    };
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await this.request(body, input.signal);
      if (response.usage)
        input.onEvent({
          type: "usage",
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        });
      const calls = response.output.filter(
        (item) => item.type === "function_call",
      );
      if (!calls.length)
        return response.output
          .filter((item) => item.type === "message")
          .flatMap((item) => item.content || [])
          .map((part) => part.text || "")
          .join("");
      const outputs = [];
      for (const call of calls) {
        let result: unknown;
        try {
          result = await input.executor.call(
            call.name || "",
            JSON.parse(call.arguments || "{}"),
          );
        } catch (error) {
          result = { error: (error as Error).message };
        }
        outputs.push({
          type: "function_call_output",
          call_id: call.call_id,
          output: JSON.stringify(result),
        });
      }
      const { instructions, tools: toolList, reasoning, text, model } = body;
      body = {
        model,
        instructions,
        tools: toolList,
        reasoning,
        text,
        previous_response_id: response.id,
        input: outputs,
      };
    }
    throw Error(
      "El modelo superó el número máximo de consultas a herramientas.",
    );
  }
}
