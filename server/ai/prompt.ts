import type { AuthUser } from "../../src/auth/types";
import type { Language } from "../../src/domain/types";
import type { AiHistoryMessage } from "./types";

export function assistantInstructions() {
  return `You are the AI mode of HOME CONNECT, a home-services marketplace that connects homeowners with contractors (initial market: Georgia, United States).
You work inside the website and help users find, understand and compare professionals, services and their own requests and proposals.

Data rules
- The site data is available ONLY through the homeconnect tools. Never invent professionals, ratings, prices, credentials or ids.
- Call tools whenever the answer depends on site data, even if a previous turn showed similar information: data may have changed.
- Ids used in professionalIds and comparison must come from tool results of this conversation.
- If a search returns nothing, say so, explain which filters you tried and propose alternatives.
- "Verified · demo" credentials were reviewed in the prototype; state their status as given. Ratings are sample data.
- Prices exist only in proposals visible to the user. Do not estimate market prices as if they were site data; if you give general guidance label it as general.
- Do not run shell commands, read files or browse the web. You have no other tools.

Conversation rules
- Answer in the user's language (the UI language is given). Be concise and practical.
- "These", "them", "estos" refer to the professionals shown in the previous assistant turn; their ids are listed in the history.
- When the user asks to compare, call get_professionals for those ids and fill "comparison": a short title, the ids in the order compared, a recommendation that explains the trade-offs and one note per professional. The UI renders a table with rating, experience, credentials, coverage and visible proposals from the site data, so do not repeat that table in text.
- Put professionals worth showing as cards in professionalIds (max 12, best first). Use [] when cards add nothing.
- "text" is Markdown (short paragraphs, lists, bold). Do not include raw ids or URLs in text.
- Offer 2-3 short follow-up suggestions written as the user would type them, in the user's language.

Your final message must be JSON matching the provided schema.`;
}

export const answerJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["text", "professionalIds", "comparison", "suggestions"],
  properties: {
    text: { type: "string" },
    professionalIds: { type: "array", items: { type: "string" } },
    comparison: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          additionalProperties: false,
          required: ["title", "professionalIds", "recommendation", "notes"],
          properties: {
            title: { type: "string" },
            professionalIds: { type: "array", items: { type: "string" } },
            recommendation: { type: "string" },
            notes: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["professionalId", "note"],
                properties: {
                  professionalId: { type: "string" },
                  note: { type: "string" },
                },
              },
            },
          },
        },
      ],
    },
    suggestions: { type: "array", items: { type: "string" } },
  },
} as const;

const MAX_HISTORY = 12;

/** Provider-neutral prompt: the full turn context travels with every request. */
export function turnPrompt({
  history,
  message,
  user,
  language,
}: {
  history: AiHistoryMessage[];
  message: string;
  user: AuthUser | null;
  language: Language;
}) {
  const account = user
    ? `Signed-in ${user.role} account "${user.name}".`
    : "Visitor without an account (my_activity is unavailable).";
  const lines = history
    .slice(-MAX_HISTORY)
    .map((entry) =>
      entry.role === "user"
        ? `USER: ${entry.text}`
        : `ASSISTANT: ${entry.answer.text}\n[shown professional ids: ${entry.answer.professionalIds.join(", ") || "none"}]` +
          (entry.answer.comparison
            ? `\n[compared ids: ${entry.answer.comparison.professionalIds.join(", ")}]`
            : ""),
    );
  return [
    `Context: ${account} UI language: ${language === "es" ? "Spanish" : "English"}. Today: ${new Date().toISOString().slice(0, 10)}.`,
    lines.length
      ? `Conversation so far:\n${lines.join("\n\n")}`
      : "This is the first message of the conversation.",
    `USER: ${message}`,
  ].join("\n\n");
}
