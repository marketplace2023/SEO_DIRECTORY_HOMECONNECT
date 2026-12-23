// Site data exposed to the assistant. Every tool reads the state already filtered
// by visibleState(), so the model only sees what the current account may see.
import { z } from "zod";
import {
  categories,
  services,
  subcategories,
  categoryName,
  serviceName,
} from "../../src/data/catalog";
import { serviceGuide } from "../../src/data/service-guides";
import { findProfessionals } from "../../src/domain/queries";
import {
  normalize,
  type Language,
  type Professional,
} from "../../src/domain/types";
import type { AiTool, AiToolContext } from "./types";

const limited = (max: number, fallback: number) =>
  z.coerce.number().int().min(1).max(max).catch(fallback);
const optionalText = z.string().max(200).optional().catch(undefined);

function verifiedCount(person: Professional) {
  return person.credentials.filter((c) => c.status === "verified").length;
}

function summary(person: Professional, context: AiToolContext) {
  const { language, state } = context;
  return {
    id: person.id,
    name: person.name,
    category: categoryName(person.categoryId, language),
    categoryId: person.categoryId,
    city: person.city,
    region: person.region,
    country: person.country,
    rating: person.rating,
    yearsOfExperience: person.years,
    verifiedCredentials: verifiedCount(person),
    totalCredentials: person.credentials.length,
    services: person.serviceIds
      .slice(0, 6)
      .map((id) => serviceName(id, language)),
    coverage: person.coverage.slice(0, 6),
    completedProjects: state.projects.filter(
      (p) => p.professionalId === person.id && p.status === "completed",
    ).length,
  };
}

function proposalStats(personId: string, context: AiToolContext) {
  const proposals = context.state.proposals.filter(
    (p) => p.professionalId === personId,
  );
  if (!proposals.length) return null;
  const amounts = proposals.map((p) => p.amount);
  return {
    visibleProposals: proposals.length,
    minAmountUsd: Math.min(...amounts),
    maxAmountUsd: Math.max(...amounts),
    averageDays: Math.round(
      proposals.reduce((total, p) => total + p.days, 0) / proposals.length,
    ),
  };
}

const searchArgs = z.object({
  query: optionalText,
  categoryId: optionalText,
  serviceId: optionalText,
  city: optionalText,
  region: optionalText,
  verifiedOnly: z.boolean().optional().catch(undefined),
  minRating: z.coerce.number().min(0).max(5).optional().catch(undefined),
  sort: z
    .enum(["relevance", "rating", "experience"])
    .optional()
    .catch(undefined),
  limit: limited(12, 9),
});

const idsArgs = z.object({
  ids: z.array(z.string().max(100)).min(1).max(8),
});

const catalogArgs = z.object({
  query: optionalText,
  categoryId: optionalText,
  limit: limited(20, 10),
});

const guideArgs = z.object({ serviceId: z.string().max(100) });

const text = (es: string, en: string, language: Language) =>
  language === "es" ? es : en;

export const aiTools: AiTool[] = [
  {
    name: "search_professionals",
    description:
      "Search published HOME CONNECT professionals (contractors). Combine a free-text query (trade, service or place, in Spanish or English) with optional filters. Returns ids and comparable facts. Use browse_catalog first when you need an exact categoryId or serviceId.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Free text such as 'roof leak Atlanta' or 'pintor'.",
        },
        categoryId: { type: "string", description: "Exact category id." },
        serviceId: { type: "string", description: "Exact service id." },
        city: { type: "string", description: "City or covered area." },
        region: { type: "string", description: "State or region name." },
        verifiedOnly: {
          type: "boolean",
          description:
            "Only professionals with at least one verified credential.",
        },
        minRating: { type: "number", minimum: 0, maximum: 5 },
        sort: { type: "string", enum: ["relevance", "rating", "experience"] },
        limit: { type: "integer", minimum: 1, maximum: 12 },
      },
      additionalProperties: false,
    },
    label: (args, language) =>
      text("Buscando profesionales", "Searching professionals", language) +
      (args.query ? `: ${String(args.query).slice(0, 60)}` : ""),
    run(input, context) {
      const args = searchArgs.parse(input ?? {});
      const run = (filters: Parameters<typeof findProfessionals>[1]) =>
        findProfessionals(context.state, {
          ...filters,
          verifiedOnly: args.verifiedOnly,
          minimumRating: args.minRating,
          categoryId: args.categoryId,
          serviceId: args.serviceId,
          region: args.region,
        });
      let found = run({ query: args.query, city: args.city });
      // A place written in the query or an unknown city should not hide every result.
      const relaxed = !found.length && (args.city || args.query);
      if (relaxed) found = run({ query: args.query });
      if (!found.length && args.query && (args.categoryId || args.serviceId))
        found = run({});
      if (args.sort === "rating")
        found = [...found].sort((a, b) => b.rating - a.rating);
      if (args.sort === "experience")
        found = [...found].sort((a, b) => b.years - a.years);
      return {
        total: found.length,
        note: relaxed
          ? "No exact location match; results ignore the city filter."
          : undefined,
        results: found.slice(0, args.limit).map((p) => summary(p, context)),
      };
    },
  },
  {
    name: "get_professionals",
    description:
      "Full profile facts for up to 8 professional ids: services, credentials and their verification status, coverage, portfolio, completed projects and the proposal prices visible to this user. Use it before comparing professionals.",
    parameters: {
      type: "object",
      properties: {
        ids: {
          type: "array",
          items: { type: "string" },
          minItems: 1,
          maxItems: 8,
        },
      },
      required: ["ids"],
      additionalProperties: false,
    },
    label: (args, language) =>
      text("Revisando perfiles", "Reviewing profiles", language) +
      (Array.isArray(args.ids) ? ` (${args.ids.length})` : ""),
    run(input, context) {
      const { ids } = idsArgs.parse(input);
      const { language, state, user } = context;
      const favorites =
        user?.role === "owner"
          ? user.id === "demo-owner"
            ? state.favorites
            : state.favoritesByOwner?.[user.id] || []
          : [];
      return ids.map((id) => {
        const person = state.professionals.find((p) => p.id === id);
        if (!person) return { id, error: "Not found or not visible." };
        return {
          ...summary(person, context),
          bio: person.bio[language],
          services: person.serviceIds.map((s) => ({
            id: s,
            name: serviceName(s, language),
          })),
          coverage: person.coverage,
          credentials: person.credentials.map((c) => ({
            name: c.name[language],
            status: c.status,
          })),
          portfolio: person.portfolio.map((item) => item.title[language]),
          locationPrecision: person.location?.precision ?? "city",
          publication: person.publication,
          isFavorite: favorites.includes(person.id),
          proposals: proposalStats(person.id, context),
          activeProjects: state.projects.filter(
            (p) => p.professionalId === person.id && p.status === "active",
          ).length,
        };
      });
    },
  },
  {
    name: "browse_catalog",
    description:
      "Browse the service catalog (categories, subcategories and services with their ids). Filter by text or category id.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string" },
        categoryId: { type: "string" },
        limit: { type: "integer", minimum: 1, maximum: 20 },
      },
      additionalProperties: false,
    },
    label: (args, language) =>
      text("Consultando el catálogo", "Browsing the catalog", language) +
      (args.query ? `: ${String(args.query).slice(0, 60)}` : ""),
    run(input, context) {
      const args = catalogArgs.parse(input ?? {});
      const { language } = context;
      const words = normalize(args.query || "")
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 2);
      const matches = (values: string[]) =>
        !words.length ||
        words.some((word) => values.some((v) => normalize(v).includes(word)));
      const result = categories
        .filter((c) => !args.categoryId || c.id === args.categoryId)
        .map((category) => {
          const offered = services.filter((s) => s.categoryId === category.id);
          const own = matches([category.name.es, category.name.en]);
          const hits = offered.filter((s) => matches([s.name.es, s.name.en]));
          if (!own && !hits.length) return null;
          return {
            id: category.id,
            name: category.name[language],
            description: category.description[language],
            subcategories: subcategories
              .filter((s) => s.categoryId === category.id)
              .map((s) => ({ id: s.id, name: s.name[language] })),
            services: (own ? offered : hits).map((s) => ({
              id: s.id,
              name: s.name[language],
              mode: s.mode,
            })),
          };
        })
        .filter(Boolean);
      return { total: result.length, categories: result.slice(0, args.limit) };
    },
  },
  {
    name: "service_guide",
    description:
      "Scope, requirements, what is delivered on completion and what is quoted separately for one service id.",
    parameters: {
      type: "object",
      properties: { serviceId: { type: "string" } },
      required: ["serviceId"],
      additionalProperties: false,
    },
    label: (args, language) =>
      text(
        "Leyendo la guía del servicio",
        "Reading the service guide",
        language,
      ) +
      (args.serviceId
        ? `: ${serviceName(String(args.serviceId), language)}`
        : ""),
    run(input, context) {
      const { serviceId } = guideArgs.parse(input);
      const service = services.find((s) => s.id === serviceId);
      if (!service) return { error: "Unknown service id." };
      const guide = serviceGuide(service);
      const { language } = context;
      return {
        id: service.id,
        name: service.name[language],
        category: categoryName(service.categoryId, language),
        scope: guide.scope?.[language],
        requirements: guide.requirements?.[language],
        completion: guide.completion[language],
        quotedSeparately: guide.separate?.[language],
      };
    },
  },
  {
    name: "my_activity",
    description:
      "The signed-in user's own requests, received proposals (amount, days, status, professional), projects with milestone progress and favorite professionals. Returns signedIn=false for visitors.",
    parameters: { type: "object", properties: {}, additionalProperties: false },
    label: (_args, language) =>
      text("Revisando tu actividad", "Reviewing your activity", language),
    run(_input, context) {
      const { state, user, language } = context;
      if (!user) return { signedIn: false };
      const name = (id?: string) =>
        state.professionals.find((p) => p.id === id)?.name ?? id;
      const favorites =
        user.role === "owner"
          ? user.id === "demo-owner"
            ? state.favorites
            : state.favoritesByOwner?.[user.id] || []
          : [];
      return {
        signedIn: true,
        role: user.role,
        requests: state.requests.map((r) => ({
          id: r.id,
          title: r.title,
          service: serviceName(r.serviceId, language),
          location: r.location,
          budgetUsd: r.budget,
          date: r.date,
          status: r.status,
          proposals: state.proposals
            .filter((p) => p.requestId === r.id)
            .map((p) => ({
              id: p.id,
              professionalId: p.professionalId,
              professional: name(p.professionalId),
              amountUsd: p.amount,
              days: p.days,
              status: p.status,
              description: p.description.slice(0, 400),
            })),
        })),
        projects: state.projects.map((p) => ({
          id: p.id,
          title: p.title,
          professionalId: p.professionalId,
          professional: name(p.professionalId),
          amountUsd: p.amount,
          status: p.status,
          milestonesDone: p.milestones.filter((m) => m.done).length,
          milestonesTotal: p.milestones.length,
        })),
        favorites: favorites.map((id) => ({ id, name: name(id) })),
      };
    },
  },
];

export function findTool(name: string) {
  return aiTools.find((tool) => tool.name === name);
}
