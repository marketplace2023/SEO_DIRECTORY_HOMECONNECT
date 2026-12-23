// Runs each assistant turn with the local Codex CLI (ChatGPT subscription).
// Site data reaches Codex through a small MCP bridge that calls this API back,
// so the same tool registry can later be used by an API provider.
import { spawn, execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { aiEfforts, type AiEffort } from "../../../src/domain/ai-mode";
import type { AiModel, AiProvider, AiTurnInput } from "../types";

const DEFAULT_DISABLED_FEATURES = [
  "shell_tool",
  "image_generation",
  "in_app_browser",
  "browser_use",
  "browser_use_external",
  "computer_use",
  "apps",
  "plugins",
  "multi_agent",
  "tool_suggest",
  "skill_search",
  "sleep_tool",
];

const toml = (value: string) => JSON.stringify(value);

export class CodexProvider implements AiProvider {
  readonly id = "codex";
  readonly label = "Codex CLI";
  private readonly bin = process.env.CODEX_BIN || "codex";
  private readonly home =
    process.env.CODEX_HOME || resolve(homedir(), ".codex");
  private readonly workdir: string;
  private readonly bridge = fileURLToPath(
    new URL("../../../scripts/ai-mcp-bridge.mjs", import.meta.url),
  );
  private readiness?: { checked: number; reason: string | null };
  private readonly written = new Map<string, string>();

  constructor(
    private readonly options: {
      /** Directory for the instructions/schema files and the empty Codex workspace. */
      directory: string;
      /** Base URL the MCP bridge uses to reach this API. */
      bridgeUrl: string;
      timeoutMs: number;
    },
  ) {
    this.workdir = resolve(options.directory, "workspace");
    mkdirSync(this.workdir, { recursive: true });
  }

  async unavailableReason() {
    if (this.readiness && Date.now() - this.readiness.checked < 60000)
      return this.readiness.reason;
    const reason = await new Promise<string | null>((done) =>
      execFile(
        this.bin,
        ["login", "status"],
        { timeout: 15000, windowsHide: true },
        (error, stdout, stderr) => {
          if (error && (error as NodeJS.ErrnoException).code === "ENOENT")
            return done(
              "No se encontró Codex CLI. Instálalo o define CODEX_BIN con su ruta.",
            );
          const output = `${stdout}\n${stderr}`;
          if (error || /not logged in/i.test(output))
            return done(
              "Codex CLI no tiene una sesión iniciada. Ejecuta `codex login` en esta máquina.",
            );
          done(null);
        },
      ),
    );
    this.readiness = { checked: Date.now(), reason };
    return reason;
  }

  async listModels(): Promise<AiModel[]> {
    const efforts = (values: unknown[]): AiEffort[] =>
      values
        .map((value) =>
          typeof value === "string"
            ? value
            : (value as { effort?: string })?.effort,
        )
        .filter((value): value is AiEffort =>
          aiEfforts.includes(value as AiEffort),
        );
    const configured = (process.env.CODEX_MODELS || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    try {
      const cache = JSON.parse(
        readFileSync(resolve(this.home, "models_cache.json"), "utf8"),
      ) as { models?: any[] };
      const models = (cache.models || [])
        .filter((model) => model.visibility === "list" && model.slug)
        .filter(
          (model) => !configured.length || configured.includes(model.slug),
        )
        .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
        .map((model) => {
          const supported = efforts(model.supported_reasoning_levels || []);
          const list: AiEffort[] = supported.length
            ? supported
            : ["low", "medium", "high"];
          return {
            id: String(model.slug),
            name: String(model.display_name || model.slug),
            description: String(model.description || ""),
            efforts: list,
            defaultEffort: list.includes(model.default_reasoning_level)
              ? model.default_reasoning_level
              : list[0],
          };
        });
      if (models.length) return models;
    } catch {
      /* Codex writes the cache after its first run; fall back to configuration. */
    }
    return (configured.length ? configured : ["gpt-5.6-terra"]).map((id) => ({
      id,
      name: id,
      description: "",
      efforts: ["low", "medium", "high"],
      defaultEffort: "medium",
    }));
  }

  runTurn(input: AiTurnInput): Promise<string> {
    const instructionsFile = resolve(this.options.directory, "instructions.md");
    const schemaFile = resolve(this.options.directory, "answer.schema.json");
    // Shared by concurrent turns: rewrite only when the content changes.
    for (const [file, content] of [
      [instructionsFile, input.instructions],
      [schemaFile, JSON.stringify(input.outputSchema)],
    ] as const)
      if (this.written.get(file) !== content) {
        writeFileSync(file, content);
        this.written.set(file, content);
      }
    if (!existsSync(this.bridge))
      return Promise.reject(Error("Falta scripts/ai-mcp-bridge.mjs."));
    const disabled = (
      process.env.CODEX_DISABLE_FEATURES ?? DEFAULT_DISABLED_FEATURES.join(",")
    )
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const args = [
      "exec",
      "--ignore-user-config",
      "--ephemeral",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--cd",
      this.workdir,
      "--model",
      input.model,
      "-c",
      `model_reasoning_effort=${toml(input.effort)}`,
      "-c",
      `web_search="disabled"`,
      "-c",
      `model_instructions_file=${toml(instructionsFile)}`,
      ...disabled.flatMap((feature) => ["--disable", feature]),
      "-c",
      `mcp_servers.homeconnect.command=${toml(process.execPath)}`,
      "-c",
      `mcp_servers.homeconnect.args=[${toml(this.bridge)}]`,
      "-c",
      `mcp_servers.homeconnect.env={AI_BRIDGE_URL=${toml(this.options.bridgeUrl)},AI_RUN_TOKEN=${toml(input.runToken)}}`,
      "-c",
      "mcp_servers.homeconnect.tool_timeout_sec=60",
      "--output-schema",
      schemaFile,
      "--json",
      "-",
    ];
    return new Promise((done, fail) => {
      const child = spawn(this.bin, args, {
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, NO_COLOR: "1" },
      });
      let finalText = "";
      let failure = "";
      let stderr = "";
      let buffer = "";
      let settled = false;
      const finish = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        input.signal.removeEventListener("abort", abort);
        if (error) fail(error);
        else done(finalText);
      };
      const abort = () => {
        child.kill();
        finish(Error("Turno cancelado."));
      };
      const timer = setTimeout(() => {
        child.kill();
        finish(Error("Codex tardó demasiado en responder."));
      }, this.options.timeoutMs);
      input.signal.addEventListener("abort", abort);
      const onLine = (line: string) => {
        if (!line.trim()) return;
        let event: any;
        try {
          event = JSON.parse(line);
        } catch {
          return;
        }
        const item = event.item;
        if (event.type === "item.completed" && item?.type === "agent_message") {
          // Preambles are progress; only the last message is the answer.
          if (finalText && !finalText.trim().startsWith("{"))
            input.onEvent({ type: "status", text: finalText });
          finalText = String(item.text || "");
        } else if (
          event.type === "item.completed" &&
          item?.type === "reasoning" &&
          item.text
        ) {
          input.onEvent({
            type: "status",
            text: String(item.text)
              .replace(/\*\*/g, "")
              .split("\n")[0]
              .slice(0, 160),
          });
        } else if (event.type === "turn.completed" && event.usage) {
          input.onEvent({
            type: "usage",
            inputTokens: event.usage.input_tokens || 0,
            outputTokens: event.usage.output_tokens || 0,
          });
        } else if (event.type === "turn.failed" || event.type === "error") {
          failure = String(event.error?.message || event.message || "");
        }
      };
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        lines.forEach(onLine);
      });
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk: string) => {
        stderr = (stderr + chunk).slice(-4000);
      });
      child.on("error", (error) =>
        finish(
          (error as NodeJS.ErrnoException).code === "ENOENT"
            ? Error("No se encontró Codex CLI. Define CODEX_BIN.")
            : error,
        ),
      );
      child.on("close", (code) => {
        if (buffer) onLine(buffer);
        if (code === 0 && finalText) return finish();
        const detail = (failure || stderr.trim().split("\n").at(-1) || "")
          .replace(/\s+/g, " ")
          .slice(0, 400);
        finish(
          Error(`Codex no completó el turno${detail ? `: ${detail}` : "."}`),
        );
      });
      child.stdin.end(input.prompt);
    });
  }
}
