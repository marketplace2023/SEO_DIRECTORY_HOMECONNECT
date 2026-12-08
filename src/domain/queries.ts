import {
  publicServices as services,
  categoryAvailable,
  subcategoryAvailable,
  serviceAvailable,
  serviceInCategory,
  serviceInSubcategory,
} from "@/data/catalog";
import {
  normalize,
  type DemoState,
  type Language,
  type Professional,
} from "./types";
import { isUsProfessional, parseAreaQuery, type UsArea } from "./us-area";
import { displayedLocation, parseBounds, type MapBounds } from "./geography";
import { matchesSearch } from "./search";
import {
  verificationBadgeKinds,
  verifiedBadgeKinds,
  type VerificationBadgeKind,
} from "./credentials";
import {
  matchesTerritory,
  resolveTerritory,
  territoryAllowsCategory,
} from "./coverage-network";

export type ProfessionalFilters = {
  query?: string;
  categoryId?: string;
  subcategoryId?: string;
  country?: string;
  city?: string;
  verifiedOnly?: boolean;
  badges?: VerificationBadgeKind[];
  minimumRating?: number;
  usArea?: UsArea;
  region?: string;
  serviceId?: string;
  bounds?: MapBounds;
  initials?: string;
};
export const initialRanges = ["A-F", "G-L", "M-R", "S-Z"] as const;

export function matchesInitial(name: string, range?: string) {
  const selected = initialRanges.find((item) => item === range);
  if (!selected) return true;
  const first = normalize(name).charAt(0);
  const [start, end] = selected.toLowerCase().split("-");
  return first >= start && first <= end;
}

export function orderProfessionals(
  people: Professional[],
  sort: string | null,
  language: Language,
) {
  return [...people].sort(
    (a, b) =>
      (sort === "best" ? b.rating - a.rating : 0) ||
      a.name.localeCompare(b.name, language),
  );
}
export function mostRequestedProfessionals(state: DemoState) {
  const counts = new Map<string, number>();
  for (const request of state.requests) {
    if (request.professionalId)
      counts.set(
        request.professionalId,
        (counts.get(request.professionalId) ?? 0) + 1,
      );
  }
  return state.professionals
    .filter(
      (person) =>
        person.publication === "published" && isUsProfessional(person),
    )
    .map((person) => ({ person, requests: counts.get(person.id) ?? 0 }))
    .sort(
      (a, b) =>
        b.requests - a.requests ||
        b.person.rating - a.person.rating ||
        a.person.name.localeCompare(b.person.name),
    )
    .slice(0, 12);
}
export function filtersFromParams(
  params: URLSearchParams,
  defaultRegion = "",
): ProfessionalFilters {
  return {
    query: params.get("q") || "",
    initials: params.get("initials") || "",
    categoryId: params.get("category") || "",
    subcategoryId: params.get("subcategory") || "",
    serviceId: params.get("service") || "",
    country: params.get("country") || "",
    city: params.get("city") || "",
    region:
      params.get("region") === "all"
        ? ""
        : params.get("region") || defaultRegion,
    verifiedOnly: params.get("verified") === "1",
    badges: verificationBadgeKinds.filter((kind) =>
      params.getAll("badge").includes(kind),
    ),
    minimumRating: Number(params.get("rating")) || 0,
    bounds: parseBounds(params.get("bounds")),
  };
}
/** Shared query boundary for the local adapter; no network requests are made. */
export function findProfessionals(
  state: DemoState,
  filters: ProfessionalFilters = {},
) {
  const resolved =
    filters.city && state.territory
      ? resolveTerritory(filters.city, state.territory)
      : undefined;
  if (resolved?.blocked) return [];
  const area =
    filters.usArea ?? (resolved?.cityName ? resolved.area : undefined);
  const county =
    area?.county || parseAreaQuery(filters.city || "").area?.county;
  return state.professionals.filter((person) => {
    const offered = services.filter(
      (service) =>
        person.serviceIds.includes(service.id) &&
        (!county || serviceAvailable(service.id, county)) &&
        (!area ||
          matchesTerritory(person, area, state.territory, service.categoryId)),
    );
    return (
      person.publication === "published" &&
      isUsProfessional(person) &&
      matchesInitial(person.name, filters.initials) &&
      (!area || matchesTerritory(person, area, state.territory)) &&
      (!filters.categoryId ||
        (categoryAvailable(filters.categoryId, county) &&
          territoryAllowsCategory(area, filters.categoryId, state.territory) &&
          ((!county && person.categoryId === filters.categoryId) ||
            offered.some((service) =>
              serviceInCategory(service, filters.categoryId!),
            )))) &&
      (!filters.region || person.region === filters.region) &&
      (!filters.serviceId ||
        offered.some((service) => service.id === filters.serviceId)) &&
      (!filters.bounds || !!displayedLocation(person, filters.bounds)) &&
      (!filters.subcategoryId ||
        (subcategoryAvailable(filters.subcategoryId, county) &&
          offered.some((service) =>
            serviceInSubcategory(service, filters.subcategoryId!),
          ))) &&
      (!filters.country || person.country === filters.country) &&
      (resolved?.cityName ||
        normalize([person.city, ...person.coverage].join(" ")).includes(
          normalize(filters.city || ""),
        )) &&
      (!filters.verifiedOnly ||
        person.credentials.some(
          (credential) => credential.status === "verified",
        )) &&
      (!filters.badges?.length ||
        filters.badges.every((kind) =>
          (person.verifiedBadgeKinds ?? verifiedBadgeKinds(person.credentials)).includes(kind),
        )) &&
      person.rating >= (filters.minimumRating || 0) &&
      matchesSearch(person, filters.query || "")
    );
  });
}
export function acceptedQuotes(state: DemoState, ownerId?: string) {
  if (!ownerId) return [];
  const requests = new Map(
    state.requests
      .filter((request) => request.ownerId === ownerId)
      .map((request) => [request.id, request]),
  );
  return state.proposals.flatMap((proposal) => {
    const request = requests.get(proposal.requestId);
    return proposal.status === "accepted" && request?.status === "awarded"
      ? [{ proposal, request }]
      : [];
  });
}
