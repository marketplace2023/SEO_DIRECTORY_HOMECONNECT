import { apiEndpoint } from "@/lib/api";
import { readToken } from "@/auth/auth-client";
import type {
  AiChatInput,
  AiConfig,
  AiConversation,
  AiConversationSummary,
  AiEffort,
  AiStreamEvent,
} from "@/domain/ai-mode";

const CLIENT_KEY = "servinexo.ai-client";
const PREFERENCES_KEY = "servinexo.ai-preferences";
let memoryClient = "";

/** Anonymous browser id so visitors keep their own history. */
export function aiClientId() {
  try {
    const saved = localStorage.getItem(CLIENT_KEY);
    if (saved) return saved;
  } catch {
    /* Storage is optional. */
  }
  memoryClient ||= (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`)
    .replace(/[^a-zA-Z0-9-]/g, "")
    .slice(0, 60);
  try {
    localStorage.setItem(CLIENT_KEY, memoryClient);
  } catch {
    /* Keep the id in memory. */
  }
  return memoryClient;
}

export function readPreferences(): { model?: string; effort?: AiEffort } {
  try {
    return JSON.parse(localStorage.getItem(PREFERENCES_KEY) || "{}");
  } catch {
    return {};
  }
}
export function savePreferences(value: { model: string; effort: AiEffort }) {
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(value));
  } catch {
    /* Preferences are a convenience. */
  }
}

function endpoint(path: string) {
  const url = new URL(apiEndpoint(path));
  url.searchParams.set("client", aiClientId());
  return url.toString();
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(endpoint(path), {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Authorization: `Bearer ${readToken()}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => ({}));
  // An API process started before AI mode existed answers every /api/ai route with 404.
  if (response.status === 404 && path === "/api/ai/config")
    throw Error(
      "El servicio de datos en ejecución no incluye el modo IA. Reinicia `npm run dev` (Ctrl+C y vuelve a ejecutarlo).",
    );
  if (!response.ok) throw Error(data.error || "No se pudo conectar.");
  return data;
}

export const aiApi = {
  config: () => request<AiConfig>("/api/ai/config"),
  conversations: () =>
    request<{ conversations: AiConversationSummary[] }>(
      "/api/ai/conversations",
    ).then((data) => data.conversations),
  conversation: (id: string) =>
    request<{ conversation: AiConversation }>(
      `/api/ai/conversations/${encodeURIComponent(id)}`,
    ).then((data) => data.conversation),
  remove: (id: string) =>
    request(`/api/ai/conversations/${encodeURIComponent(id)}/delete`, {}),
  async chat(
    input: Omit<AiChatInput, "client">,
    onEvent: (event: AiStreamEvent) => void,
    signal: AbortSignal,
  ) {
    const response = await fetch(endpoint("/api/ai/chat"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${readToken()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ...input, client: aiClientId() }),
      signal,
    });
    if (!response.ok || !response.body) {
      const data = await response.json().catch(() => ({}));
      throw Error(data.error || "No se pudo enviar el mensaje.");
    }
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) if (line.trim()) onEvent(JSON.parse(line));
    }
    if (buffer.trim()) onEvent(JSON.parse(buffer));
  },
};
