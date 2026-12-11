import { z } from "zod";
import {
  coversRequestLocation,
  resolveTerritory,
  type Territory,
} from "./coverage-network";
import { isGuestOwner } from "./guest-quotes";
import type { DemoState, Professional, QuoteRequest } from "./types";
import { isMarketplaceProfessional } from "./us-area";

export const leadRulesSchema = z.object({
  mode: z.enum(["manual", "automatic"]),
  priority: z.enum(["workload", "reputation"]),
  maxOpen: z.number().int().min(0).max(1000),
  pausedIds: z.array(z.string().min(1).max(120)).max(2000),
});
export type LeadRules = z.infer<typeof leadRulesSchema>;
export const defaultLeadRules: LeadRules = {
  mode: "manual",
  priority: "workload",
  maxOpen: 0,
  pausedIds: [],
};

export const leadOrigin = z.enum([
  "marketplace",
  "directory",
  "profile",
  "google",
  "advertising",
]);
export type LeadOrigin = z.infer<typeof leadOrigin>;
export const leadQualification = z.enum([
  "qualified",
  "following",
  "unqualified",
]);
const eventKind = z.enum([
  "assigned",
  "automatic",
  "released",
  "qualified",
  "following",
  "unqualified",
]);
export const leadMetadata = z.object({
  qualification: leadQualification.optional(),
  history: z.array(
    z.object({
      kind: eventKind,
      at: z.string(),
      actor: z.string(),
      previous: z.string().optional(),
      professionalId: z.string().optional(),
      note: z.string().optional(),
    }),
  ),
});
export type LeadMetadata = z.infer<typeof leadMetadata>;
type LeadEvent = LeadMetadata["history"][number];

export function distributable(
  request: QuoteRequest,
  proposals: DemoState["proposals"],
) {
  return (
    request.status === "open" &&
    !isGuestOwner(request.ownerId) &&
    !proposals.some(({ requestId }) => requestId === request.id)
  );
}

export function supportsLead(
  person: Professional,
  request: QuoteRequest,
  territory: Territory,
) {
  return (
    person.publication === "published" &&
    isMarketplaceProfessional(person) &&
    person.serviceIds.includes(request.serviceId) &&
    coversRequestLocation(
      person,
      request.location,
      undefined,
      territory,
      request.categoryId,
    )
  );
}

export function leadCandidates(
  state: DemoState,
  request: QuoteRequest,
  territory: Territory,
  rules: LeadRules,
) {
  const workload = new Map<string, number>();
  for (const row of state.requests) {
    if (
      row.id !== request.id &&
      row.status === "open" &&
      row.professionalId &&
      row.lead?.qualification !== "unqualified"
    )
      workload.set(
        row.professionalId,
        (workload.get(row.professionalId) ?? 0) + 1,
      );
  }
  const paused = new Set(rules.pausedIds);
  return state.professionals
    .filter((person) => supportsLead(person, request, territory))
    .map((person) => {
      const open = workload.get(person.id) ?? 0;
      return {
        person,
        open,
        available:
          !paused.has(person.id) && (!rules.maxOpen || open < rules.maxOpen),
      };
    });
}

export function recordLeadEvent(
  request: QuoteRequest,
  event: LeadEvent,
  qualification = request.lead?.qualification,
): QuoteRequest {
  return {
    ...request,
    lead: { qualification, history: [event, ...(request.lead?.history ?? [])] },
  };
}

export function distributeLead(
  request: QuoteRequest,
  professionalId: string | undefined,
  territory: Territory,
  at: string,
  actor: string,
  automatic = false,
): QuoteRequest {
  return recordLeadEvent(
    {
      ...request,
      professionalId,
      assignedArea: professionalId
        ? resolveTerritory(request.location, territory).cityName
        : undefined,
      publicAt: professionalId ? undefined : at,
    },
    {
      kind: professionalId
        ? automatic
          ? "automatic"
          : "assigned"
        : "released",
      at,
      actor,
      professionalId,
      previous: request.professionalId,
    },
  );
}
