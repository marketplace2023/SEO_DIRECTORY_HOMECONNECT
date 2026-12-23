import { useCallback, useEffect, useRef, useState } from "react";
import {
  PiArrowUp,
  PiArrowsLeftRight,
  PiCaretDown,
  PiCaretRight,
  PiChatCircleText,
  PiCircleNotch,
  PiList,
  PiPlus,
  PiSparkleFill,
  PiStopFill,
  PiTrash,
  PiWarningCircle,
  PiX,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import type {
  AiConfig,
  AiConversationSummary,
  AiEffort,
  AiMessage,
  AiToolTrace,
} from "@/domain/ai-mode";
import type { Language } from "@/domain/types";
import type { Route } from "@/lib/navigation";
import { aiApi, readPreferences, savePreferences } from "./ai-client";
import { Markdown } from "./markdown";
import {
  ComparisonTable,
  ProfessionalResults,
  useProfessionals,
} from "./ai-results";
import "@/styles/ai-mode.css";

const effortNames: Record<AiEffort, [string, string]> = {
  minimal: ["Mínimo", "Minimal"],
  low: ["Bajo", "Low"],
  medium: ["Medio", "Medium"],
  high: ["Alto", "High"],
  xhigh: ["Muy alto", "Extra high"],
  max: ["Máximo", "Max"],
  ultra: ["Ultra", "Ultra"],
};

type Pending = {
  startedAt: number;
  steps: { kind: "status" | "tool"; text: string }[];
};

function duration(ms: number, es: boolean) {
  const seconds = Math.max(1, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes
    ? `${minutes} min ${seconds % 60} s`
    : `${seconds} s${es ? "" : "ec"}`;
}

export function AiModePage({
  route,
  language,
}: {
  route: Route;
  language: Language;
}) {
  const es = language === "es";
  const t = (a: string, b: string) => (es ? a : b);
  const { user } = useAuth();
  const [config, setConfig] = useState<AiConfig | null>(null);
  const [configError, setConfigError] = useState("");
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState<AiEffort>("medium");
  const [history, setHistory] = useState<AiConversationSummary[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const [title, setTitle] = useState("");
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [, setTick] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const initialQuery = useRef(route.params.get("q") || "");

  const refreshHistory = useCallback(() => {
    aiApi
      .conversations()
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);

  useEffect(() => {
    let active = true;
    setConfig(null);
    aiApi
      .config()
      .then((value) => {
        if (!active) return;
        setConfig(value);
        const saved = readPreferences();
        const chosen =
          value.models.find((m) => m.id === saved.model) ??
          value.models.find((m) => m.id === value.defaultModel);
        setModel(chosen?.id ?? "");
        setEffort(
          saved.effort && chosen?.efforts.includes(saved.effort)
            ? saved.effort
            : chosen?.id === value.defaultModel
              ? value.defaultEffort
              : (chosen?.defaultEffort ?? "medium"),
        );
      })
      .catch((reason: Error) => active && setConfigError(reason.message));
    refreshHistory();
    return () => {
      active = false;
    };
  }, [user?.id, refreshHistory]);

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [pending]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pending?.steps.length]);

  useEffect(() => () => abort.current?.abort(), []);

  const currentModel = config?.models.find((m) => m.id === model);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || pending || !config?.available) return;
      setError("");
      setDraft("");
      setSelected([]);
      const controller = new AbortController();
      abort.current = controller;
      setPending({ startedAt: Date.now(), steps: [] });
      const step = (kind: "status" | "tool", value: string) =>
        setPending((current) =>
          current
            ? { ...current, steps: [...current.steps, { kind, text: value }] }
            : current,
        );
      try {
        await aiApi.chat(
          { conversationId, message, model, effort, language },
          (event) => {
            if (event.type === "conversation") {
              setConversationId(event.conversation.id);
              setTitle(event.conversation.title);
            } else if (event.type === "user" || event.type === "message")
              setMessages((list) => [...list, event.message]);
            else if (event.type === "status") step("status", event.text);
            else if (event.type === "tool") step("tool", event.tool.label);
            else if (event.type === "error") setError(event.error);
          },
          controller.signal,
        );
      } catch (reason) {
        if (!controller.signal.aborted)
          setError(
            (reason as Error).message ||
              t(
                "No se pudo enviar el mensaje.",
                "The message could not be sent.",
              ),
          );
      } finally {
        setPending(null);
        abort.current = null;
        refreshHistory();
      }
    },
    [pending, config, conversationId, model, effort, language, refreshHistory],
  );

  useEffect(() => {
    if (config?.available && initialQuery.current) {
      const query = initialQuery.current;
      initialQuery.current = "";
      void send(query);
    }
  }, [config, send]);

  const startNew = () => {
    abort.current?.abort();
    setConversationId(undefined);
    setTitle("");
    setMessages([]);
    setSelected([]);
    setError("");
    setSidebarOpen(false);
  };

  const open = async (id: string) => {
    if (pending) return;
    setSidebarOpen(false);
    setError("");
    try {
      const conversation = await aiApi.conversation(id);
      setConversationId(conversation.id);
      setTitle(conversation.title);
      setMessages(conversation.messages);
      setSelected([]);
    } catch (reason) {
      setError((reason as Error).message);
    }
  };

  const remove = async (id: string) => {
    if (
      !window.confirm(
        t("¿Eliminar esta conversación?", "Delete this conversation?"),
      )
    )
      return;
    await aiApi.remove(id).catch(() => undefined);
    if (id === conversationId) startNew();
    refreshHistory();
  };

  const toggle = (id: string) =>
    setSelected((list) =>
      list.includes(id) ? list.filter((value) => value !== id) : [...list, id],
    );
  const selectedPeople = useProfessionals(selected);

  const chooseModel = (id: string) => {
    const next = config?.models.find((m) => m.id === id);
    if (!next) return;
    const nextEffort = next.efforts.includes(effort)
      ? effort
      : next.defaultEffort;
    setModel(id);
    setEffort(nextEffort);
    savePreferences({ model: id, effort: nextEffort });
  };
  const chooseEffort = (value: AiEffort) => {
    setEffort(value);
    savePreferences({ model, effort: value });
  };

  const examples = es
    ? [
        "Busco techadores con credenciales verificadas en Georgia",
        "¿Qué profesionales tienen mejor valoración en remodelación?",
        "Compara las propuestas que he recibido",
        "¿Qué incluye un servicio de mantenimiento de aire acondicionado?",
      ]
    : [
        "Find roofers with verified credentials in Georgia",
        "Which remodeling pros have the best ratings?",
        "Compare the proposals I have received",
        "What does an AC maintenance service include?",
      ];
  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === "assistant");

  return (
    <div className="ai-mode" data-sidebar={sidebarOpen ? "open" : "closed"}>
      <aside
        className="ai-sidebar"
        aria-label={t("Historial del modo IA", "AI mode history")}
      >
        <div className="ai-sidebar-head">
          <span className="ai-brand">
            <PiSparkleFill aria-hidden="true" />
            {t("Modo IA", "AI mode")}
          </span>
          <button
            type="button"
            className="ai-icon-button ai-sidebar-close"
            aria-label={t("Cerrar historial", "Close history")}
            onClick={() => setSidebarOpen(false)}
          >
            <PiX />
          </button>
        </div>
        <button type="button" className="ai-new-chat" onClick={startNew}>
          <PiPlus aria-hidden="true" />
          {t("Nuevo chat", "New chat")}
        </button>
        <p className="ai-sidebar-label">{t("Historial", "History")}</p>
        <nav className="ai-history">
          {history.length === 0 && (
            <p className="ai-muted">
              {t("Sin conversaciones todavía.", "No conversations yet.")}
            </p>
          )}
          {history.map((item) => (
            <div
              key={item.id}
              className={`ai-history-item${item.id === conversationId ? " is-active" : ""}`}
            >
              <button
                type="button"
                onClick={() => open(item.id)}
                title={item.title}
              >
                <PiChatCircleText aria-hidden="true" />
                <span>{item.title}</span>
              </button>
              <button
                type="button"
                className="ai-icon-button"
                aria-label={t("Eliminar conversación", "Delete conversation")}
                onClick={() => remove(item.id)}
              >
                <PiTrash />
              </button>
            </div>
          ))}
        </nav>
        <div className="ai-provider">
          <span>{t("Proveedor", "Provider")}</span>
          <strong>{config?.provider.label ?? "—"}</strong>
          {!user && (
            <small>
              {t(
                "Como visitante, el historial se guarda solo para este navegador.",
                "As a visitor, history is kept for this browser only.",
              )}
            </small>
          )}
        </div>
      </aside>
      {sidebarOpen && (
        <button
          type="button"
          className="ai-scrim"
          aria-label={t("Cerrar historial", "Close history")}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <section className="ai-main">
        <header className="ai-topbar">
          <button
            type="button"
            className="ai-icon-button ai-sidebar-toggle"
            aria-label={t("Abrir historial", "Open history")}
            onClick={() => setSidebarOpen(true)}
          >
            <PiList />
          </button>
          <h1>{title || t("Modo IA", "AI mode")}</h1>
          <span className="ai-generated">
            <PiSparkleFill aria-hidden="true" />
            {t("Generado por IA", "AI generated")}
          </span>
        </header>

        <div className="ai-thread" aria-live="polite">
          {!messages.length && !pending && (
            <div className="ai-empty">
              <span className="ai-empty-icon">
                <PiSparkleFill aria-hidden="true" />
              </span>
              <h2>
                {t(
                  "¿Qué necesitas resolver en casa?",
                  "What do you need done at home?",
                )}
              </h2>
              <p>
                {t(
                  "Busca profesionales, compáralos, entiende un servicio o revisa tus propuestas. El asistente consulta los datos del sitio en tiempo real.",
                  "Find professionals, compare them, understand a service or review your proposals. The assistant reads the site data live.",
                )}
              </p>
              <div className="ai-examples">
                {examples.map((example) => (
                  <button
                    key={example}
                    type="button"
                    disabled={!config?.available}
                    onClick={() => send(example)}
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="ai-user-message">
                <p>{message.text}</p>
              </div>
            ) : (
              <AssistantMessage
                key={message.id}
                message={message}
                language={language}
                selected={selected}
                onToggle={toggle}
                onSuggestion={send}
                interactive={message === lastAssistant && !pending}
              />
            ),
          )}

          {pending && (
            <div className="ai-assistant">
              <p className="ai-assistant-label">
                <PiSparkleFill aria-hidden="true" />
                {t("Modo IA", "AI mode")}
              </p>
              <div className="ai-working">
                <PiCircleNotch className="ai-spin" aria-hidden="true" />
                <span>
                  {t("Trabajando", "Working")} ·{" "}
                  {duration(Date.now() - pending.startedAt, es)}
                </span>
              </div>
              {pending.steps.length > 0 && (
                <ol className="ai-steps">
                  {pending.steps.map((item, i) => (
                    <li key={i} className={`is-${item.kind}`}>
                      {item.text}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}

          {error && (
            <p className="ai-error" role="alert">
              <PiWarningCircle aria-hidden="true" />
              {error}
            </p>
          )}
          <div ref={bottom} />
        </div>

        {selected.length > 0 && !pending && (
          <div className="ai-selection">
            <span>
              {selected.length} {t("seleccionados", "selected")}:{" "}
              {selectedPeople.map((p) => p.name).join(", ")}
            </span>
            <button
              type="button"
              className="ai-button-outline"
              onClick={() => setSelected([])}
            >
              {t("Limpiar", "Clear")}
            </button>
            <button
              type="button"
              className="ai-button-dark"
              disabled={selected.length < 2}
              onClick={() =>
                send(
                  t(
                    `Compara estos profesionales: ${selectedPeople.map((p) => p.name).join(", ")}`,
                    `Compare these professionals: ${selectedPeople.map((p) => p.name).join(", ")}`,
                  ),
                )
              }
            >
              <PiArrowsLeftRight aria-hidden="true" />
              {t("Comparar", "Compare")}
            </button>
          </div>
        )}

        <form
          className="ai-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void send(draft);
          }}
        >
          {configError || (config && !config.available) ? (
            <p className="ai-unavailable">
              <PiWarningCircle aria-hidden="true" />
              {configError ||
                config?.reason ||
                t("El modo IA no está disponible.", "AI mode is unavailable.")}
            </p>
          ) : null}
          <textarea
            value={draft}
            rows={2}
            maxLength={4000}
            placeholder={
              messages.length
                ? t(
                    "Pregunta algo más sobre estos resultados…",
                    "Ask a follow-up about these results…",
                  )
                : t(
                    "Describe lo que buscas…",
                    "Describe what you are looking for…",
                  )
            }
            aria-label={t("Mensaje para el modo IA", "Message for AI mode")}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void send(draft);
              }
            }}
          />
          <div className="ai-composer-bar">
            <label className="ai-select">
              <span>{t("Modelo", "Model")}</span>
              <select
                value={model}
                disabled={!config?.available || !!pending}
                onChange={(event) => chooseModel(event.target.value)}
              >
                {config?.models.map((item) => (
                  <option
                    key={item.id}
                    value={item.id}
                    title={item.description}
                  >
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="ai-select">
              <span>{t("Esfuerzo", "Effort")}</span>
              <select
                value={effort}
                disabled={!config?.available || !!pending}
                onChange={(event) =>
                  chooseEffort(event.target.value as AiEffort)
                }
              >
                {currentModel?.efforts.map((item) => (
                  <option key={item} value={item}>
                    {effortNames[item][es ? 0 : 1]}
                  </option>
                ))}
              </select>
            </label>
            <span className="ai-composer-hint">
              {t(
                "Enter para enviar · Shift+Enter nueva línea",
                "Enter to send · Shift+Enter new line",
              )}
            </span>
            {pending ? (
              <button
                type="button"
                className="ai-send"
                aria-label={t("Detener", "Stop")}
                onClick={() => abort.current?.abort()}
              >
                <PiStopFill />
              </button>
            ) : (
              <button
                type="submit"
                className="ai-send"
                aria-label={t("Enviar", "Send")}
                disabled={!draft.trim() || !config?.available}
              >
                <PiArrowUp />
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}

function AssistantMessage({
  message,
  language,
  selected,
  onToggle,
  onSuggestion,
  interactive,
}: {
  message: Extract<AiMessage, { role: "assistant" }>;
  language: Language;
  selected: string[];
  onToggle: (id: string) => void;
  onSuggestion: (text: string) => void;
  interactive: boolean;
}) {
  const es = language === "es";
  const [showTrace, setShowTrace] = useState(false);
  const { answer, meta } = message;
  return (
    <div className="ai-assistant">
      <p className="ai-assistant-label">
        <PiSparkleFill aria-hidden="true" />
        {es ? "Modo IA" : "AI mode"}
      </p>
      <button
        type="button"
        className="ai-trace-toggle"
        aria-expanded={showTrace}
        onClick={() => setShowTrace(!showTrace)}
      >
        {es ? "Trabajó durante" : "Worked for"} {duration(meta.durationMs, es)}
        {showTrace ? (
          <PiCaretDown aria-hidden="true" />
        ) : (
          <PiCaretRight aria-hidden="true" />
        )}
      </button>
      {showTrace && (
        <ol className="ai-steps">
          {meta.tools.map((tool: AiToolTrace, i) => (
            <li key={i} className="is-tool">
              {tool.label}
              {tool.count !== undefined &&
                ` · ${tool.count} ${es ? "resultados" : "results"}`}
            </li>
          ))}
          <li className="is-status">
            {meta.model} · {es ? "esfuerzo" : "effort"}{" "}
            {effortNames[meta.effort]?.[es ? 0 : 1] ?? meta.effort}
          </li>
        </ol>
      )}
      <Markdown text={answer.text} />
      {answer.comparison && (
        <ComparisonTable comparison={answer.comparison} language={language} />
      )}
      {answer.professionalIds.length > 0 && (
        <ProfessionalResults
          ids={answer.professionalIds}
          language={language}
          selected={selected}
          onToggle={onToggle}
        />
      )}
      {interactive && answer.suggestions.length > 0 && (
        <div className="ai-suggestions">
          {answer.suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onSuggestion(suggestion)}
            >
              <span>{suggestion}</span>
              <PiPlus aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
