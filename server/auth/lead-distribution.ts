import type { DemoState, QuoteRequest } from "../../src/domain/types";
import type { Territory } from "../../src/domain/coverage-network";
import type { Database } from "../database/database";
import {
  distributable,
  distributeLead,
  leadCandidates,
  type LeadRules,
} from "../../src/domain/lead-distribution";

export async function automaticLead(
  db: Database,
  namespace: string,
  state: DemoState,
  request: QuoteRequest,
  territory: Territory,
  rules: LeadRules,
  at: string,
  actor = "Sistema",
) {
  if (
    request.professionalId ||
    request.lead?.qualification === "unqualified" ||
    !distributable(request, state.proposals)
  )
    return;
  const candidates = leadCandidates(state, request, territory, rules).filter(
    ({ available }) => available,
  );
  if (!candidates.length) return;
  const reputation = new Map<string, number>();
  if (candidates.length > 1 && rules.priority === "reputation") {
    const rows = await db.sql.query<{ professional_id: string; score: number }>(
      `SELECT data->>'professionalId' AS professional_id, avg((data->>'rating')::int)::float AS score
       FROM rating_rating WHERE namespace=$1 AND data->>'status'='published'
         AND data->>'professionalId' = ANY($2::text[]) GROUP BY 1`,
      [namespace, candidates.map(({ person }) => person.id)],
    );
    for (const { professional_id, score } of rows.rows)
      reputation.set(professional_id, score);
  }
  const lastAssigned = new Map<string, string>();
  for (const row of state.requests) {
    if (!row.professionalId) continue;
    const last =
      row.lead?.history.find(
        ({ professionalId }) => professionalId === row.professionalId,
      )?.at ?? row.createdAt;
    if (last > (lastAssigned.get(row.professionalId) ?? ""))
      lastAssigned.set(row.professionalId, last);
  }
  candidates.sort(
    (a, b) =>
      (reputation.get(b.person.id) ?? 0) - (reputation.get(a.person.id) ?? 0) ||
      a.open - b.open ||
      (lastAssigned.get(a.person.id) ?? "").localeCompare(
        lastAssigned.get(b.person.id) ?? "",
      ) ||
      a.person.id.localeCompare(b.person.id),
  );
  return distributeLead(
    request,
    candidates[0].person.id,
    territory,
    at,
    actor,
    true,
  );
}
