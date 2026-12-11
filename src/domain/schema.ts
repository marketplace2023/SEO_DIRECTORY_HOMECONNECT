import { z } from "zod";
import { leadMetadata, leadOrigin } from "./lead-distribution";
import { budgetCents, budgetLineSchema, estimatingSchema } from "./estimating";
import { socialLinksSchema } from "./social-links";
import { profileDetails } from "./public-profile";
import { privateCompany } from "./contractor-settings";
import { guestContactSchema } from "./quote-input";
import { projectPlan, projectUpdate } from "./project-tracking";
import type { DemoState } from "./types";
import { territorySchema } from "./coverage-network";
import { credentialAlertWindow, credentialDetails, credentialReview, verificationBadgeKinds } from "./credentials";
import { services } from "@/data/catalog";
import { validSpecialties } from "./professional-specialties";
const text = z.string();
const localized = z.object({ es: text, en: text });
const credential = z.object({
  id: text,
  name: localized,
  status: z.enum(["declared", "pending", "verified", "rejected"]),
  reference: text,
  note: text,
  details: credentialDetails.optional(),
  review: credentialReview.optional(),
});

/** Validate references as well as shape when restoring local demo data. */
export function hasValidRelations(state: DemoState, allowEmptyDirectory = false): boolean {
  const unique = (items: { id: string }[]) =>
    items.every((item) => item.id.length > 0) &&
    new Set(items.map((item) => item.id)).size === items.length;
  const people = new Map(
    state.professionals.map((person) => [person.id, person]),
  );
  const requests = new Map(
    state.requests.map((request) => [request.id, request]),
  );
  const proposals = new Map(
    state.proposals.map((proposal) => [proposal.id, proposal]),
  );
  const estimating = state.estimating;
  const parts = new Map(estimating?.parts.map((part) => [part.id, part]));
  return (
    (allowEmptyDirectory || state.professionals.length > 0) &&
    [
      state.professionals,
      state.requests,
      state.proposals,
      state.projects,
      state.messages,
      state.materials,
      state.team,
    ].every(unique) &&
    state.professionals.every(
      (person) =>
        validSpecialties(person) &&
        unique(person.credentials) &&
        unique(person.portfolio),
    ) &&
    state.requests.every(
      (request) =>
        services.some(
          (service) =>
            service.id === request.serviceId &&
            service.categoryId === request.categoryId,
        ) &&
        (!request.professionalId || people.has(request.professionalId)),
    ) &&
    state.proposals.every(
      (proposal) =>
        people.has(proposal.professionalId) &&
        requests.has(proposal.requestId) &&
        (!proposal.lines ||
          (proposal.lines.length > 0 &&
            new Set(proposal.lines.map((line) => line.partId)).size ===
              proposal.lines.length &&
            budgetCents(proposal.lines) / 100 === proposal.amount)),
    ) &&
    (!estimating ||
      (unique(estimating.parts) &&
        unique(estimating.valuations) &&
        estimating.parts.every((part) => people.has(part.professionalId)) &&
        estimating.measurements.every(
          (row) =>
            row.quantity > 0 &&
            requests.has(row.requestId) &&
            parts.get(row.partId)?.professionalId === row.professionalId,
        ) &&
        new Set(
          estimating.measurements.map((row) =>
            JSON.stringify([row.requestId, row.partId]),
          ),
        ).size === estimating.measurements.length &&
        estimating.valuations.every(
          (row) => proposals.get(row.proposalId)?.status === "accepted",
        ))) &&
    state.projects.every((project) => {
      const proposal = proposals.get(project.proposalId);
      return (
        requests.has(project.requestId) &&
        people.has(project.professionalId) &&
        proposal?.requestId === project.requestId &&
        proposal.professionalId === project.professionalId &&
        proposal.status === "accepted" &&
        project.milestones.length > 0 &&
        unique(project.milestones)
      );
    }) &&
    new Set(state.projects.map((project) => project.requestId)).size ===
      state.projects.length &&
    state.favorites.every((id) => people.has(id)) &&
    Object.values(state.favoritesByOwner || {}).every((ids) =>
      ids.every((id) => people.has(id)),
    ) &&
    state.messages.every((message) => people.has(message.professionalId))
  );
}
export const stateSchema: z.ZodType<DemoState> = z.object({
  version: z.literal(1),
  seedRevision: z.number().optional(),
  credentialAlertDays: credentialAlertWindow.optional(),
  territory: territorySchema.optional(),
  estimating: estimatingSchema.optional(),
  professionals: z.array(
    z.object({
      id: text,
      fur: text,
      name: text,
      address: text.optional(),
      phone: text.optional(),
      postalCode: text.optional(),
      serviceAreaBusiness: z.boolean().optional(),
      categoryId: text,
      socialLinks: socialLinksSchema.optional(),
      publicProfile: profileDetails.optional(),
      company: privateCompany.optional(),
      suspension: z.object({ reason: text, at: z.iso.datetime(), until: z.iso.datetime().optional() }).optional(),
      serviceIds: z.array(text),
      secondaryCategoryIds: z.array(text).optional(),
      subcategoryIds: z.array(text).optional(),
      city: text,
      region: text,
      country: text,
      coverage: z.array(text),
      coverageCityIds: z.array(text).optional(),
      location: z
        .object({
          latitude: z.number().min(-90).max(90),
          longitude: z.number().min(-180).max(180),
          precision: z.enum(["city", "public"]),
        })
        .nullable()
        .optional(),
      years: z.number().nonnegative(),
      rating: z.number().min(0).max(5),
      img: text,
      bio: localized,
      vip: z.boolean().optional(),
      vipWindows: z.array(z.object({start: z.iso.date(), end: z.iso.date()})).optional(),
      vipRequested: z.boolean().optional(),
      publication: z.enum(["published", "draft"]),
      verifiedBadgeKinds: z.array(z.enum(verificationBadgeKinds)).optional(),
      credentials: z.array(credential),
      portfolio: z.array(
        z.object({
          id: text,
          title: localized,
          image: text,
          kind: z.enum(["work", "photo"]).optional(),
        }),
      ),
    }),
  ),
  requests: z.array(
    z.object({
      id: text,
      ownerId: text,
      guestContact: guestContactSchema.optional(),
      title: text,
      categoryId: text,
      serviceId: text,
      professionalId: text.optional(),
      location: text,
      description: text,
      budget: z.number().nonnegative().nullable(),
      date: text,
      createdAt: text,
      publicAt: z.string().datetime().optional(),
      origin: leadOrigin.optional(),
      lead: leadMetadata.optional(),
      status: z.enum(["open", "awarded", "cancelled"]),
      assignedArea: text.optional(),
    }),
  ),
  proposals: z.array(
    z.object({
      id: text,
      requestId: text,
      contractorEstimateId: z.uuid().optional(),
      professionalId: text,
      amount: z.number().positive(),
      currency: z.literal("USD"),
      lines: z.array(budgetLineSchema).optional(),
      days: z.number().int().positive(),
      description: text,
      createdAt: text,
      ownerReview: z
        .object({
          decision: z.enum(["changes", "reject"]),
          note: z.string().max(1600),
        })
        .optional(),
      status: z.enum(["submitted", "accepted", "declined"]),
    }),
  ),
  projects: z.array(
    z.object({
      id: text,
      requestId: text,
      proposalId: text,
      title: text,
      professionalId: text,
      amount: z.number().positive(),
      status: z.enum(["active", "completed"]),
      createdAt: z.iso.datetime().optional(),
      plan: projectPlan.optional(),
      updates: z
        .array(
          projectUpdate.extend({
            id: text,
            at: z.iso.datetime(),
            editedAt: z.iso.datetime().optional(),
          }),
        )
        .max(200)
        .optional(),
      milestones: z.array(
        z.object({
          id: text,
          title: localized,
          done: z.boolean(),
          due: z.iso.date().optional(),
        }),
      ),
    }),
  ),
  favorites: z.array(text),
  favoritesByOwner: z.record(z.string(), z.array(text)).optional(),
  messages: z.array(
    z.object({
      id: text,
      professionalId: text,
      ownerName: text.optional(),
      readBy: z.array(text).optional(),
      sender: z.enum(["owner", "contractor"]),
      ownerId: text.optional(),
      reviewProjectId: text.optional(),
      billing: z.object({ projectId: text, invoiceId: z.uuid() }).optional(),
      text,
      createdAt: text,
    }),
  ),
  materials: z.array(
    z.object({
      id: text,
      name: text,
      unit: text,
      stock: z.number().int().nonnegative(),
      price: z.number().nonnegative(),
    }),
  ),
  team: z.array(z.object({ id: text, name: text, specialty: text })),
  audit: z.array(
    z.object({
      id: text,
      at: text,
      actorId: text.optional(),
      actor: z.enum([
        "visitor",
        "owner",
        "contractor",
        "supplier",
        "business",
        "ally",
        "admin",
      ]),
      action: text,
      entityId: text,
    }),
  ),
});
