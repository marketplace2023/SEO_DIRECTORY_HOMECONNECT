import { isMarketplaceProfessional } from "@/domain/us-area";
import {
  createContext,
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createSeed } from "@/data/seed";
import { upgradeSeed } from "@/data/seed-migration";
import { services } from "@/data/catalog";
import { validSpecialties } from "./professional-specialties";
import { namesOfServiceCities, validServiceCities } from "./service-cities";
import { normalize } from "./types";
import { stateSchema, hasValidRelations } from "./schema";
import { demoPost, demoEndpoint } from "./demo-client";
import { socialLinksSchema, type SocialLinks } from "./social-links";
import { useAuth } from "@/auth/auth-provider";
import { readToken } from "@/auth/auth-client";
import { coversRequestLocation } from "./coverage-network";
import { cityLocation } from "./geography";
import { isGuestOwner } from "./guest-quotes";
import { inviteText } from "./reputation";
import { profileDetails, type PublicProfileDetails } from "./public-profile";
import {
  projectPlan,
  projectUpdate,
  projectDeliverable,
} from "./project-tracking";
import {
  budgetCents,
  budgetLines,
  budgetInput,
  measurementInput,
  partInput,
  valuationInput,
} from "./estimating";
import type { z } from "zod";
import type {
  DemoState,
  Role,
  QuoteRequest,
  Proposal,
  EvidenceState,
  Material,
  TeamMember,
  Professional,
} from "./types";

export const STORAGE_KEY = "servinexo.ecosystem.v1";
type Command =
  | {
      type: "request";
      vipDelay?: number;
      value: Omit<
        QuoteRequest,
        "id" | "createdAt" | "ownerId" | "status" | "publicAt" | "lead"
      >;
    }
  | {
      type: "proposal";
      value: Pick<Proposal, "requestId" | "amount" | "days" | "description" | "contractorEstimateId">;
    }
  | { type: "part"; partId?: string; value: z.input<typeof partInput> }
  | { type: "measurement"; value: z.input<typeof measurementInput> }
  | { type: "budget"; value: z.input<typeof budgetInput> }
  | { type: "valuation"; value: z.input<typeof valuationInput> }
  | {
      type: "proposalReview";
      proposalId: string;
      decision: "reject" | "changes";
      note: string;
    }
  | { type: "accept"; proposalId: string }
  | { type: "cancel"; requestId: string }
  | { type: "milestone"; projectId: string; milestoneId: string }
  | {
      type: "projectPlan";
      projectId: string;
      value: z.input<typeof projectPlan>;
    }
  | {
      type: "projectUpdate";
      projectId: string;
      updateId?: string;
      value: z.input<typeof projectUpdate>;
    }
  | {
      type: "projectDeliverable";
      projectId: string;
      value: z.input<typeof projectDeliverable>;
    }
  | { type: "favorite"; professionalId: string }
  | { type: "message"; professionalId: string; text: string; ownerId?: string }
  | { type: "readMessages"; ids: string[] }
  | { type: "reviewInvite"; projectId: string; language: "es" | "en" }
  | { type: "invoiceNotice"; projectId: string; invoiceId: string; number: string; language: "es" | "en" }
  | { type: "credential"; credentialId: string; reference: string }
  | {
      type: "review";
      professionalId: string;
      credentialId: string;
      status: EvidenceState;
      note: string;
      revision?: string;
      decision?: import("./credentials").CredentialDecision;
    }
  | { type: "requestVip" }
  | { type: "vip"; professionalId: string; enabled: boolean }
  | { type: "publication"; professionalId: string }
  | {
      type: "profile";
      socialLinks?: SocialLinks;
      publicProfile?: PublicProfileDetails;
      years?: number;
      categoryId?: string;
      secondaryCategoryIds?: string[];
      subcategoryIds?: string[];
      serviceIds?: string[];
      name: string;
      city: string;
      coverage: string[];
      coverageCityIds?: string[];
      bio: string;
      language: "es" | "en";
      location?: Professional["location"];
    }
  | { type: "material"; value: Omit<Material, "id">; materialId?: string }
  | { type: "member"; value: Omit<TeamMember, "id"> }
  | { type: "reset" };
type Action = Command & {
  actor: Role;
  actingProfessional: string;
  id: string;
  at: string;
  actorId?: string;
};
type StoreAction = Action | { type: "hydrate"; value: DemoState } | { type: "confirmRequest"; value: QuoteRequest };
export const vipWindowMs = 5 * 60 * 1000;
export function allowedRequests(
  state: DemoState,
  professionalId: string,
  now = Date.now(),
) {
  const person = state.professionals.find((p) => p.id === professionalId);
  if (person?.publication !== "published" || suspendedNow(person.suspension, now)) return [];
  return state.requests.filter(
    (r) =>
      r.status === "open" &&
      r.lead?.qualification !== "unqualified" &&
      !isGuestOwner(r.ownerId) &&
      coversRequestLocation(person, r.location, r.assignedArea, state.territory, r.categoryId) &&
      (r.professionalId
        ? r.professionalId === person.id
        : person.serviceIds.includes(r.serviceId) &&
          (hasVipAccess(person, now) || !r.publicAt || Date.parse(r.publicAt) <= now)),
  );
}

export function reducer(state: DemoState, action: StoreAction): DemoState {
  if (action.type === "hydrate") return action.value;
  if (action.type === "confirmRequest") {
    return {
      ...state,
      requests: [action.value, ...state.requests.filter(({ id }) => id !== action.value.id)],
    };
  }
  const audit = (next: DemoState, entityId: string) => ({
    ...next,
    audit: [
      {
        id: action.id,
        at: action.at,
        actor: action.actor,
        actorId: action.actorId,
        action: action.type,
        entityId,
      },
      ...next.audit,
    ].slice(0, 500),
  });
  switch (action.type) {
    case "part": {
      const professionalId = action.actingProfessional;
      const estimating = state.estimating ?? {
        parts: [],
        measurements: [],
        valuations: [],
      };
      const input = partInput.safeParse(action.value);
      if (
        action.actor !== "contractor" ||
        !input.success ||
        !state.professionals.some((person) => person.id === professionalId)
      )
        return state;
      const id = action.partId ?? action.id;
      const current = estimating.parts.find((part) => part.id === id);
      if (
        action.partId
          ? current?.professionalId !== professionalId
          : Boolean(current)
      )
        return state;
      const part = { ...input.data, id, professionalId };
      const parts = current
        ? estimating.parts.map((row) => (row.id === id ? part : row))
        : [...estimating.parts, part];
      return audit({ ...state, estimating: { ...estimating, parts } }, id);
    }
    case "measurement": {
      const professionalId = action.actingProfessional;
      const estimating = state.estimating;
      const input = measurementInput.safeParse(action.value);
      if (action.actor !== "contractor" || !estimating || !input.success)
        return state;
      const { requestId, partId, quantity } = input.data;
      if (
        !estimating.parts.some(
          (part) =>
            part.id === partId && part.professionalId === professionalId,
        ) ||
        !allowedRequests(state, professionalId).some(
          (request) => request.id === requestId,
        ) ||
        state.proposals.some(
          (proposal) =>
            proposal.requestId === requestId &&
            proposal.professionalId === professionalId,
        )
      )
        return state;
      const measurements = estimating.measurements.filter(
        (row) => row.requestId !== requestId || row.partId !== partId,
      );
      if (quantity > 0) measurements.push({ ...input.data, professionalId });
      return audit(
        { ...state, estimating: { ...estimating, measurements } },
        requestId,
      );
    }
    case "valuation": {
      const input = valuationInput.safeParse(action.value);
      if (action.actor !== "contractor" || !input.success) return state;
      const { proposalId, progress } = input.data;
      if (
        !state.proposals.some(
          (proposal) =>
            proposal.id === proposalId &&
            proposal.professionalId === action.actingProfessional &&
            proposal.status === "accepted",
        )
      )
        return state;
      const estimating = state.estimating ?? {
        parts: [],
        measurements: [],
        valuations: [],
      };
      if (
        estimating.valuations.some(
          (row) =>
            row.id === action.id ||
            (row.proposalId === proposalId && row.progress >= progress),
        )
      )
        return state;
      return audit(
        {
          ...state,
          estimating: {
            ...estimating,
            valuations: [
              ...estimating.valuations,
              { ...input.data, id: action.id, at: action.at },
            ],
          },
        },
        proposalId,
      );
    }
    case "request": {
      if (
        action.actor !== "owner" ||
        !action.value.title.trim() ||
        !action.value.description.trim() ||
        !action.value.location.trim()
      )
        return state;
      const service = services.find(
        (s) =>
          s.id === action.value.serviceId &&
          s.categoryId === action.value.categoryId,
      );
      const recipient =
        action.value.professionalId &&
        state.professionals.find((p) => p.id === action.value.professionalId);
      if (
        !service ||
        (action.value.budget !== null &&
          (!Number.isFinite(action.value.budget) || action.value.budget < 0)) ||
        (action.value.professionalId &&
          (!recipient ||
            recipient.publication !== "published" ||
            !isMarketplaceProfessional(recipient) ||
            !recipient.serviceIds.includes(service.id)))
      )
        return state;
      return audit(
        {
          ...state,
          requests: [
            {
              ...action.value,
              id: action.id,
              ownerId: action.actorId || "demo-owner",
              status: "open",
              publicAt: recipient
                ? undefined
                : new Date(Date.parse(action.at) + (action.vipDelay ?? vipWindowMs)).toISOString(),
              createdAt: action.at,
            },
            ...state.requests,
          ],
        },
        action.id,
      );
    }
    case "budget":
    case "proposal": {
      let value: Pick<
        Proposal,
        "requestId" | "amount" | "days" | "description" | "lines" | "contractorEstimateId"
      >;
      if (action.type === "budget") {
        const input = budgetInput.safeParse(action.value);
        if (!input.success || !state.estimating) return state;
        const lines = budgetLines(
          state.estimating,
          action.actingProfessional,
          input.data.requestId,
        );
        const cents = budgetCents(lines);
        if (!Number.isSafeInteger(cents) || cents !== input.data.expectedCents)
          return state;
        const { requestId, days, description } = input.data;
        value = { requestId, days, description, amount: cents / 100, lines };
      } else {
        const { requestId, amount, days, description } = action.value;
        value = { requestId, amount, days, description, contractorEstimateId: action.value.contractorEstimateId };
      }
      if (
        action.actor !== "contractor" ||
        !allowedRequests(state, action.actingProfessional).some(
          (r) => r.id === value.requestId,
        ) ||
        state.proposals.some(
          (p) =>
            p.requestId === value.requestId &&
            p.professionalId === action.actingProfessional,
        ) ||
        !Number.isFinite(value.amount) ||
        value.amount <= 0 ||
        !Number.isInteger(value.days) ||
        value.days < 1 ||
        !value.description.trim()
      )
        return state;
      return audit(
        {
          ...state,
          proposals: [
            {
              ...value,
              professionalId: action.actingProfessional,
              id: action.id,
              currency: "USD",
              createdAt: action.at,
              status: "submitted",
            },
            ...state.proposals,
          ],
        },
        action.id,
      );
    }
    case "proposalReview": {
      const proposal = state.proposals.find(p => p.id === action.proposalId && p.status === "submitted");
      const request = state.requests.find(r => r.id === proposal?.requestId && r.ownerId === action.actorId && r.status === "open");
      const note = action.note.trim();
      if (action.actor !== "owner" || !proposal || !request || !note || note.length > 1600 || state.messages.some(m=>m.id===action.id)) return state;
      return audit({
        ...state,
        proposals: state.proposals.map(p => p.id !== proposal.id ? p : {...p, status: action.decision === "reject" ? "declined" : p.status, ownerReview: { decision: action.decision, note }}),
        messages: [...state.messages, {id:action.id,ownerId:request.ownerId,professionalId:proposal.professionalId,sender:"owner",createdAt:action.at,text:(action.decision==="reject"?"Presupuesto rechazado":"Solicitud de cambios")+" · "+request.title+"\n"+note}],
      },proposal.id);
    }
    case "accept": {
      const proposal = state.proposals.find(
        (p) => p.id === action.proposalId && p.status === "submitted",
      );
      const request =
        proposal &&
        state.requests.find(
          (r) =>
            r.id === proposal.requestId &&
            r.status === "open" &&
            r.ownerId === (action.actorId || "demo-owner"),
        );
      if (
        action.actor !== "owner" ||
        !proposal ||
        !request ||
        state.projects.some((p) => p.requestId === request.id)
      )
        return state;
      return audit(
        {
          ...state,
          requests: state.requests.map((r) =>
            r.id === request.id ? { ...r, status: "awarded" } : r,
          ),
          proposals: state.proposals.map((p) =>
            p.requestId === request.id
              ? { ...p, status: p.id === proposal.id ? "accepted" : "declined" }
              : p,
          ),
          projects: [
            {
              id: action.id,
              requestId: request.id,
              proposalId: proposal.id,
              title: request.title,
              professionalId: proposal.professionalId,
              amount: proposal.amount,
              status: "active",
              createdAt: action.at,
              milestones: [
                {
                  id: "planning",
                  title: {
                    es: "Visita y planificación",
                    en: "Site visit and planning",
                  },
                  done: false,
                },
                {
                  id: "work",
                  title: {
                    es: "Ejecución del trabajo",
                    en: "Work in progress",
                  },
                  done: false,
                },
                {
                  id: "delivery",
                  title: {
                    es: "Entrega y revisión final",
                    en: "Delivery and final review",
                  },
                  done: false,
                },
              ],
            },
            ...state.projects,
          ],
        },
        action.id,
      );
    }
    case "cancel": {
      if (
        action.actor !== "owner" ||
        !state.requests.some(
          (r) =>
            r.id === action.requestId &&
            r.status === "open" &&
            r.ownerId === (action.actorId || "demo-owner"),
        )
      )
        return state;
      return audit(
        {
          ...state,
          requests: state.requests.map((r) =>
            r.id === action.requestId ? { ...r, status: "cancelled" } : r,
          ),
          proposals: state.proposals.map((p) =>
            p.requestId === action.requestId ? { ...p, status: "declined" } : p,
          ),
        },
        action.requestId,
      );
    }
    case "projectPlan":
    case "projectUpdate":
    case "projectDeliverable":
    case "milestone": {
      const project = state.projects.find(
        (p) =>
          p.id === action.projectId &&
          p.professionalId === action.actingProfessional &&
          p.status === "active",
      );
      if (action.actor !== "contractor" || !project) return state;
      let updated = project;
      if (action.type === "projectPlan") {
        const value = projectPlan.safeParse(action.value);
        if (!value.success) return state;
        updated = { ...project, plan: value.data };
      } else {
        if (project.plan?.paused) return state;
        if (action.type === "projectUpdate") {
          const value = projectUpdate.safeParse(action.value);
          const entries = project.updates ?? [];
          if (!value.success) return state;
          if (action.updateId ? !entries.some((update) => update.id === action.updateId)
            : entries.length >= 200 || entries.some((update) => update.id === action.id)) return state;
          updated = {
            ...project,
            updates: action.updateId
              ? entries.map((update) => update.id === action.updateId ? { ...update, ...value.data, editedAt: action.at } : update)
              : [{ ...value.data, at: action.at, id: action.id }, ...entries],
          };
        } else if (action.type === "projectDeliverable") {
          const value = projectDeliverable.safeParse(action.value);
          if (
            !value.success ||
            project.milestones.length >= 100 ||
            project.milestones.some((milestone) => milestone.id === action.id)
          )
            return state;
          updated = {
            ...project,
            milestones: [
              ...project.milestones,
              {
                id: action.id,
                title: { es: value.data.title, en: value.data.title },
                due: value.data.due,
                done: false,
              },
            ],
          };
        } else {
          if (!project.milestones.some((m) => m.id === action.milestoneId))
            return state;
          const milestones = project.milestones.map((m) =>
            m.id === action.milestoneId ? { ...m, done: !m.done } : m,
          );
          updated = {
            ...project,
            milestones,
            status: milestones.every((m) => m.done) ? "completed" : "active",
          };
        }
      }
      return audit(
        {
          ...state,
          projects: state.projects.map((p) =>
            p.id === project.id ? updated : p,
          ),
        },
        project.id,
      );
    }
    case "favorite": {
      if (action.actor !== "owner" && action.actor !== "contractor") return state;
      const ownerId = action.actorId || "demo-owner";
      const favorites =
        ownerId === "demo-owner"
          ? state.favorites
          : state.favoritesByOwner?.[ownerId] || [];
      if (!favorites.includes(action.professionalId) &&
          !state.professionals.some((p) => p.id === action.professionalId &&
            p.publication === "published" && isMarketplaceProfessional(p))) return state;
      const next = favorites.includes(action.professionalId)
        ? favorites.filter((id) => id !== action.professionalId)
        : [...favorites, action.professionalId];
      return {
        ...state,
        ...(ownerId === "demo-owner"
          ? { favorites: next }
          : {
              favoritesByOwner: { ...state.favoritesByOwner, [ownerId]: next },
            }),
      };
    }
    case "invoiceNotice": {
      if (action.actor !== "contractor") return state;
      const project = state.projects.find((item) => item.id === action.projectId && item.professionalId === action.actingProfessional);
      const request = state.requests.find((item) => item.id === project?.requestId);
      if (!project || !request || isGuestOwner(request.ownerId) || state.messages.some((item) => item.billing?.invoiceId === action.invoiceId)) return state;
      return { ...state, messages: [...state.messages, {
        id: action.id, professionalId: project.professionalId, ownerId: request.ownerId, sender: "contractor", createdAt: action.at,
        text: action.language === "es" ? `La factura ${action.number} de «${project.title}» está disponible en Pagos y facturas.` :
          `Invoice ${action.number} for “${project.title}” is available in Payments and invoices.`,
        billing: { projectId: project.id, invoiceId: action.invoiceId },
      }] };
    }
    case "reviewInvite": {
      if (action.actor !== "contractor") return state;
      const project = state.projects.find((entry) => entry.id === action.projectId && entry.professionalId === action.actingProfessional && entry.status === "completed");
      const request = state.requests.find((entry) => entry.id === project?.requestId);
      if (!project || !request || isGuestOwner(request.ownerId) ||
        state.messages.some((message) => message.reviewProjectId === project.id)) return state;
      return { ...state, messages: [...state.messages, {
        id: action.id, ownerId: request.ownerId, sender: "contractor", professionalId: project.professionalId,
        text: inviteText(project.title, action.language), createdAt: action.at, reviewProjectId: project.id,
      }] };
    }
    case "message": {
      const ownerId =
        action.actor === "owner"
          ? action.actorId || "demo-owner"
          : action.ownerId || "demo-owner";
      if (
        !["owner", "contractor"].includes(action.actor) ||
        !action.text.trim() ||
        !state.professionals.some((p) => p.id === action.professionalId) ||
        (action.actor === "contractor" &&
          action.professionalId !== action.actingProfessional)
      )
        return state;
      if (isGuestOwner(ownerId) || state.messages.some((message) => message.id === action.id)) return state;
      return {
        ...state,
        messages: [
          ...state.messages,
          {
            id: action.id,
            professionalId: action.professionalId,
            ownerId,
            sender: action.actor as "owner" | "contractor",
            text: action.text.trim(),
            createdAt: action.at,
          },
        ],
      };
    }
    case "readMessages": {
      const account = action.actorId;
      if (!account || (action.actor !== "contractor" && action.actor !== "owner")) return state;
      const ids = new Set(action.ids);
      let changed = false;
      const messages = state.messages.map((message) => {
        if (!ids.has(message.id) || message.sender === action.actor || message.readBy?.includes(account) ||
          (action.actor === "contractor"
            ? message.professionalId !== action.actingProfessional
            : (message.ownerId || "demo-owner") !== account)) return message;
        changed = true;
        return { ...message, readBy: [...(message.readBy ?? []), account] };
      });
      return changed ? { ...state, messages } : state;
    }
    case "credential": {
      if (action.actor !== "contractor" || !action.reference.trim())
        return state;
      if (!state.professionals.find((p) => p.id === action.actingProfessional)?.credentials
        .some((c) => c.id === action.credentialId && !c.details)) return state;
      return audit(
        {
          ...state,
          professionals: state.professionals.map((p) =>
            p.id === action.actingProfessional
              ? {
                  ...p,
                  credentials: p.credentials.map((c) =>
                    c.id === action.credentialId
                      ? {
                          ...c,
                          reference: action.reference.trim(),
                          status: "pending",
                          note: "",
                        }
                      : c,
                  ),
                }
              : p,
          ),
        },
        action.credentialId,
      );
    }
    case "review": {
      if (
        !["admin", "ally"].includes(action.actor) ||
        !["verified", "rejected"].includes(action.status) ||
        (action.status === "rejected" && !action.note.trim())
      )
        return state;
      const target = state.professionals.find(
        (p) => p.id === action.professionalId,
      );
      if (
        !target?.credentials.some(
          (c) => c.id === action.credentialId && c.status === "pending" && c.details?.revision === action.revision,
        )
      )
        return state;
      return audit(
        {
          ...state,
          professionals: state.professionals.map((p) =>
            p.id === action.professionalId
              ? {
                  ...p,
                  credentials: p.credentials.map((c) =>
                    c.id === action.credentialId
                      ? { ...c, status: action.status, note: action.note, review: {
                          decision: action.status === "verified" ? "approve" : action.decision === "reject" ? "reject" : "correction",
                          at: action.at,
                        } }
                      : c,
                  ),
                }
              : p,
          ),
        },
        action.credentialId,
      );
    }
    case "requestVip": {
      const person = state.professionals.find(
        (p) => p.id === action.actingProfessional,
      );
      if (
        action.actor !== "contractor" ||
        !person ||
        hasVipAccess(person) ||
        person.vipRequested
      )
        return state;
      return audit(
        {
          ...state,
          professionals: state.professionals.map((p) =>
            p.id === person.id ? { ...p, vipRequested: true } : p,
          ),
        },
        person.id,
      );
    }
    case "vip": {
      if (action.actor !== "admin") return state;
      return audit(
        {
          ...state,
          professionals: state.professionals.map((p) =>
            p.id === action.professionalId
              ? { ...p, vip: action.enabled, vipRequested: false }
              : p,
          ),
        },
        action.professionalId,
      );
    }
    case "publication": {
      if (action.actor !== "admin") return state;
      return audit(
        {
          ...state,
          professionals: state.professionals.map((p) =>
            p.id === action.professionalId
              ? {
                  ...p,
                  publication:
                    p.publication === "published" ? "draft" : "published",
                }
              : p,
          ),
        },
        action.professionalId,
      );
    }
    case "profile": {
      const person = state.professionals.find((p) => p.id === action.actingProfessional);
      if (!person) return state;
      const categoryId = action.categoryId ?? person.categoryId;
      const selected = action.serviceIds ?? person?.serviceIds ?? [];
      const specialties = {
        categoryId,
        secondaryCategoryIds: action.secondaryCategoryIds ?? person.secondaryCategoryIds,
        subcategoryIds: action.subcategoryIds ?? person.subcategoryIds,
        serviceIds: selected,
      };
      const coverageCityIds = action.coverageCityIds ?? person.coverageCityIds;
      const coverage = [...new Map([...action.coverage, ...namesOfServiceCities(coverageCityIds ?? [])]
        .map((city) => [normalize(city.trim()), city.trim()])).values()].filter(Boolean);
      const details = action.publicProfile === undefined ? undefined : profileDetails.safeParse(action.publicProfile);
      if (
        action.actor !== "contractor" ||
        !person ||
        !action.name.trim() ||
        !action.city.trim() ||
        !action.bio.trim() ||
        (action.socialLinks !== undefined &&
          !socialLinksSchema.safeParse(action.socialLinks).success) ||
        (coverageCityIds ? !validServiceCities(coverageCityIds) : !coverage.length) ||
        (action.years !== undefined && (!Number.isInteger(action.years) || action.years < 0 || action.years > 100)) ||
        (details !== undefined && (!details.success || [details.data.photoId, details.data.coverId].some((id) => id && !person.portfolio.some((image) => image.id === id)))) ||
        ((action.categoryId !== undefined || action.serviceIds !== undefined ||
          action.secondaryCategoryIds !== undefined || action.subcategoryIds !== undefined) &&
          (!selected.length || new Set(selected).size !== selected.length || !validSpecialties(specialties)))
      )
        return state;
      return audit(
        {
          ...state,
          professionals: state.professionals.map((p) =>
            p.id === action.actingProfessional
              ? {
                  ...p,
                  name: action.name.trim(),
                  city: action.city.trim(),
                  location:
                    action.location !== undefined
                      ? action.location
                      : p.city !== action.city.trim()
                        ? cityLocation(action.city.trim(), p.region, p.country)
                        : p.location,
                  coverage,
                  coverageCityIds,
                  years: action.years ?? p.years,
                  ...specialties,
                  publicProfile: details?.success ? details.data : p.publicProfile,
                  bio: { ...p.bio, [action.language]: action.bio.trim() },
                  socialLinks:
                    action.socialLinks === undefined
                      ? p.socialLinks
                      : socialLinksSchema.parse(action.socialLinks),
                }
              : p,
          ),
        },
        action.actingProfessional,
      );
    }
    case "material": {
      if (
        action.actor !== "supplier" ||
        !action.value.name.trim() ||
        !action.value.unit.trim() ||
        !Number.isInteger(action.value.stock) ||
        action.value.stock < 0 ||
        !Number.isFinite(action.value.price) ||
        action.value.price < 0
      )
        return state;
      const value = { ...action.value, id: action.materialId || action.id };
      return audit(
        {
          ...state,
          materials: action.materialId
            ? state.materials.map((m) =>
                m.id === action.materialId ? value : m,
              )
            : [...state.materials, value],
        },
        value.id,
      );
    }
    case "member": {
      if (
        action.actor !== "business" ||
        !action.value.name.trim() ||
        !action.value.specialty.trim()
      )
        return state;
      return audit(
        { ...state, team: [...state.team, { ...action.value, id: action.id }] },
        action.id,
      );
    }
    case "reset":
      return action.actor === "admin" ? createSeed() : state;
  }
}
function load(): DemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = stateSchema.safeParse(JSON.parse(raw));
      if (parsed.success && hasValidRelations(parsed.data))
        return { ...upgradeSeed(parsed.data), messages: [] };
    }
  } catch {
    /* Browsers may disallow storage. */
  }
  return { ...createSeed(), messages: [] };
}
type Store = {
  state: DemoState;
  role: Role;
  setRole: (role: Role) => void;
  professionalId: string;
  setProfessionalId: (id: string) => void;
  send: (
    command: Command,
    onSave?: (saved: Promise<DemoState>) => void,
    commandId?: string,
  ) => string;
  storageError: boolean;
  syncError: boolean;
  operationError: string;
};
const Context = createContext<Store | null>(null);
export function StoreProvider({
  children,
  initialRole = "owner",
}: {
  children: ReactNode;
  initialRole?: Role;
}) {
  const { application, user, checking, refresh } = useAuth();
  const marketplaceContractor = initialRole === "contractor" && application === "web";
  const [state, dispatch] = useReducer(reducer, undefined, () => {
    if (marketplaceContractor) {
      const seed = createSeed();
      return { ...seed, requests: [], proposals: [], projects: [], favorites: [], messages: [], audit: [] };
    }
    return initialRole === "admin" || user?.team ? createSeed() : load();
  });
  const [role, setRole] = useState<Role>(initialRole);
  const [professionalId, setProfessionalId] = useState(
    state.professionals[0]?.id ?? "",
  );
  const [storageError, setStorageError] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [operationError, setOperationError] = useState("");
  const transport = useRef({
    pending: 0,
    dirty: false,
    tail: Promise.resolve() as Promise<unknown>,
  });
  useEffect(() => {
    if (user?.professionalId) setProfessionalId(user.professionalId);
  }, [user?.professionalId]);
  useEffect(() => {
    if (checking) return;
    let active = true;
    sessionStorage.setItem("homeconnect.professional", professionalId);
    const boot = demoPost("/api/demo/bootstrap", {}).then((remote) => {
      if (active && transport.current.pending === 0)
        dispatch({ type: "hydrate", value: remote });
      if (active) setSyncError(false);
    });
    transport.current.tail = boot.catch(() => {
      if (active) setSyncError(true);
    });
    let stream: EventSource | undefined;
    let reconnect: number | undefined;
    const connect = async () => {
      let endpoint = demoEndpoint("/api/demo/events");
      if (user) {
        const response = await fetch(demoEndpoint("/api/demo/stream-ticket"), {
          method: "POST",
          headers: { Authorization: `Bearer ${readToken()}` },
        });
        if (!response.ok) throw Error("Session unavailable");
        const { ticket } = await response.json();
        endpoint += "&ticket=" + ticket;
      }
      if (!active) return;
      stream = new EventSource(endpoint);
      if (user?.team || user?.platformAccess) stream.addEventListener("team-access", () => {
        if (active) void refresh().catch(() => {});
      });
      stream.onmessage = (event) => {
        if (!active || transport.current.pending || transport.current.dirty)
          return;
        try {
          const parsed = stateSchema.safeParse(JSON.parse(event.data));
          if (parsed.success && hasValidRelations(parsed.data, true)) {
            dispatch({ type: "hydrate", value: parsed.data });
            setSyncError(false);
          }
        } catch {
          /* Ignore incomplete events. */
        }
      };
      stream.onerror = () => {
        stream?.close();
        if (active) {
          setSyncError(true);
          reconnect = window.setTimeout(() => {
            void connect().catch(() => setSyncError(true));
          }, 2000);
        }
      };
    };
    void connect().catch(() => {
      if (active) setSyncError(true);
    });
    return () => {
      active = false;
      stream?.close();
      window.clearTimeout(reconnect);
    };
  }, [user?.id, professionalId, checking]);
  useEffect(() => {
    const receive = (event: StorageEvent) => {
      if (user || initialRole === "contractor" || initialRole === "admin") return;
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        const parsed = stateSchema.safeParse(JSON.parse(event.newValue));
        if (parsed.success && hasValidRelations(parsed.data))
          dispatch({ type: "hydrate", value: { ...upgradeSeed(parsed.data), messages: [] } });
      } catch {
        /* Ignore incomplete external updates. */
      }
    };
    window.addEventListener("storage", receive);
    return () => window.removeEventListener("storage", receive);
  }, [initialRole, user]);
  useEffect(() => {
    try {
      if (marketplaceContractor || user?.team || initialRole === "admin") return;
      const { estimating, ...cacheable } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...cacheable, messages: [] }));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [state, user?.team, initialRole, marketplaceContractor]);
  return (
    <Context.Provider
      value={{
        state:
          role === "owner"
            ? {
                ...state,
                requests: state.requests.filter(
                  (r) => r.ownerId === (user?.id || "demo-owner"),
                ),
                projects: state.projects.filter((p) =>
                  state.requests.some(
                    (r) =>
                      r.id === p.requestId &&
                      r.ownerId === (user?.id || "demo-owner"),
                  ),
                ),
                favorites:
                  user?.id && user.id !== "demo-owner"
                    ? state.favoritesByOwner?.[user.id] || []
                    : state.favorites,
                messages: state.messages.filter(
                  (m) =>
                    (m.ownerId || "demo-owner") === (user?.id || "demo-owner"),
                ),
              }
            : state,
        role,
        setRole,
        professionalId,
        setProfessionalId: (id) => {
          sessionStorage.setItem("homeconnect.professional", id);
          setProfessionalId(id);
        },
        storageError,
        syncError,
        operationError,
        send: (command, onSave, commandId) => {
          if (!user) {
            window.location.hash =
              "/login?next=" +
              encodeURIComponent(window.location.hash.slice(1));
            return "";
          }
          const id = commandId ?? crypto.randomUUID();
          const action: Action = {
            ...command,
            actor: command.type === "favorite" && user.role === "contractor" ? "contractor" : role,
            actingProfessional: professionalId,
            id,
            at: new Date().toISOString(),
            actorId: user.id,
          };
          // A review tied to a file revision becomes visible only after the server
          // accepts that exact revision.
          const optimistic = !user.team &&
            !["profile", "message", "readMessages", "request"].includes(action.type) &&
            (action.type !== "review" || !action.revision);
          if (optimistic) dispatch(action);
          if (user.team) setOperationError("");
          transport.current.pending++;
          const saved = transport.current.tail.then(() =>
            demoPost("/api/demo/commands", action),
          );
          onSave?.(saved);
          transport.current.tail = saved
            .then((remote) => {
              transport.current.pending--;
              if (transport.current.pending === 0 && !transport.current.dirty) {
                dispatch({ type: "hydrate", value: remote });
              } else if (action.type === "request") {
                const confirmed = remote.requests.find((request) => request.id === id);
                if (confirmed) dispatch({ type: "confirmRequest", value: confirmed });
              }
              setSyncError(false);
            })
            .catch((cause: Error) => {
              transport.current.pending--;
              if (user.team) setOperationError(cause.message);
              if (optimistic) {
                transport.current.dirty = true;
                setSyncError(true);
              }
            });
          return id;
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useStore() {
  const store = useContext(Context);
  if (!store) throw new Error("StoreProvider is required");
  return store;
}
import { hasVipAccess, suspendedNow } from "./admin-operations";
