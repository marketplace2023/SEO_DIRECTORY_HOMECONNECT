import { allowedRequests } from "@/domain/store";
import type {
  DemoState,
  QuoteRequest,
  Proposal,
  Project,
} from "@/domain/types";
import type { LeadRecord } from "@/domain/contractor-leads";

export const leadStages = [
  "new",
  "following",
  "quoting",
  "converted",
  "closed",
] as const;

export function leadStage(
  request: QuoteRequest,
  record?: LeadRecord,
  quote?: Proposal,
  job?: Project,
): (typeof leadStages)[number] {
  if (job || quote?.status === "accepted") return "converted";
  if (request.status === "cancelled" || quote?.status === "declined")
    return "closed";
  if (quote?.status === "submitted") return "quoting";
  return record?.stage ?? "new";
}

export function contractorPipeline(state: DemoState, professionalId: string) {
  const opportunities = allowedRequests(state, professionalId);
  const availableIds = new Set(opportunities.map((request) => request.id));
  const proposals = state.proposals.filter(
    (p) => p.professionalId === professionalId,
  );
  const quotedIds = new Set(proposals.map((p) => p.requestId));
  return {
    leads: opportunities.filter((request) => !quotedIds.has(request.id)),
    proposals,
    projects: state.projects.filter((p) => p.professionalId === professionalId),
    related: state.requests.filter(
      (request) => quotedIds.has(request.id) || availableIds.has(request.id),
    ),
  };
}
