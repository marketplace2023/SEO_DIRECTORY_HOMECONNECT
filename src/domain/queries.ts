import {
  publicServices as services,
  publicSubcategories as subcategories,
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
import { cityById, isMarketplaceProfessional, parseAreaQuery, stateByCode, type UsArea } from "./us-area";
import { legacyCoverageNames, serviceCity } from "./service-cities";
import { displayedLocation, parseBounds, searchCenter, serviceAreaWithin, type MapBounds } from "./geography";
import { matchesSearch } from "./search";
import {
  verificationBadgeKinds,
  verifiedBadgeKinds,
  credentialDate,
  credentialIsVerified,
  type VerificationBadgeKind,
} from "./credentials";
import {
  matchesTerritory,
  resolveTerritory,
  territoryAllowsCategory,
} from "./coverage-network";
import { professionalCategories, professionalSubcategories } from "./professional-specialties";

export type ProfessionalFilters = {
  query?: string;
  categoryId?: string;
  subcategoryId?: string;
  country?: string;
  city?: string;
  verifiedOnly?: boolean;
  badges?: VerificationBadgeKind[];
  minimumRating?: number;
  minimumYears?: number;
  radius?: number;
  usArea?: UsArea;
  region?: string;
  serviceId?: string;
  bounds?: MapBounds;
  initials?: string;
};
export const initialRanges = ["A-F", "G-L", "M-R", "S-Z"] as const;
export const searchRadii = [10, 25, 50, 100];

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
      (sort === "experience" ? b.years - a.years :
        sort === "best" || sort === "recommended" ? b.rating - a.rating : 0) ||
      (sort === "recommended" ? b.years - a.years : 0) ||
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
        person.publication === "published" && isMarketplaceProfessional(person),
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
    minimumYears: Number(params.get("years")) || 0,
    radius: searchRadii.find((value) => value === Number(params.get("radius"))),
    usArea: params.get("us") === "1"
      ? { state: params.get("state") || "", county: params.get("county") || "", city: params.get("areaCity") || "" }
      : undefined,
    bounds: parseBounds(params.get("bounds")),
  };
}
/** Shared query boundary for the local adapter; no network requests are made. */
export function findProfessionals(
  state: DemoState,
  filters: ProfessionalFilters = {},
) {
  const resolved =
    filters.city
      ? resolveTerritory(filters.city, state.territory)
      : undefined;
  if (resolved?.blocked) return [];
  const parsed = parseAreaQuery(filters.city || "").area;
  const area = filters.usArea ?? (resolved?.cityName ? resolved.area : undefined) ??
    (parsed?.city || parsed?.county ? parsed : undefined);
  const county = area?.county || parsed?.county;
  const city = area?.city && cityById.get(area.city);
  const origin = filters.radius ? searchCenter(
    resolved?.cityName ?? (city ? city[1] : filters.city || ""),
    (area?.state ? stateByCode.get(area.state)?.[1] : filters.region) || "",
    area?.state ? "US" : filters.country,
  ) : null;
  const subcategory = subcategories.find(({ id }) => id === filters.subcategoryId);
  const today = credentialDate();
  return state.professionals.filter((person) => {
    const place = normalize(filters.city || "").trim();
    const declared = person.coverageCityIds?.flatMap((id) => serviceCity(id) ?? []);
    const near = origin && serviceAreaWithin(person, origin, filters.radius!);
    const matchesPlace = (categoryId?: string) => {
      if (near && (!categoryId || territoryAllowsCategory(area, categoryId, state.territory)) &&
        (!area || !state.territory?.assignments[person.id] || matchesTerritory(person, area, state.territory, categoryId))) return true;
      if (!declared) {
        return (!area || matchesTerritory(person, area, state.territory, categoryId)) &&
          (!place || resolved?.cityName || (parsed && area === parsed) ||
            normalize([person.city, ...person.coverage].join(" ")).includes(place));
      }
      if (!area && !place && !filters.region && !filters.country) return true;
      const locations = [
        ...declared,
        ...legacyCoverageNames(person).map((name) => ({ name, region: person.region, country: person.country })),
      ];
      return locations.some((city) => {
        const sameArea = !area || matchesTerritory(
          { ...person, city: "", coverage: [city.name], region: city.region, country: city.country },
          area, state.territory, categoryId,
        );
        const sameCity = !place || !!area ||
          [city.name, `${city.name}, ${city.region}`, `${city.name}, ${city.country}`, `${city.name}, ${city.region}, ${city.country}`]
            .some((label) => normalize(label) === place);
        const sameCountry = !filters.country || normalize(city.country) === normalize(filters.country) ||
          (city.country === "United States" && normalize(filters.country) === "estados unidos");
        return sameArea && sameCity && sameCountry && (!filters.region || city.region === filters.region);
      });
    };
    const selectedCategories = professionalCategories(person);
    const verified = person.verifiedBadgeKinds ?? verifiedBadgeKinds(person.credentials, today);
    const offered = services.filter(
      (service) =>
        person.serviceIds.includes(service.id) &&
        (!county || serviceAvailable(service.id, county)) &&
        matchesPlace(service.categoryId),
    );
    return (
      person.publication === "published" &&
      isMarketplaceProfessional(person) &&
      matchesInitial(person.name, filters.initials) &&
      matchesPlace() &&
      (!filters.categoryId ||
        (categoryAvailable(filters.categoryId, county) &&
          territoryAllowsCategory(area, filters.categoryId, state.territory) &&
          ((selectedCategories.includes(filters.categoryId) &&
            matchesPlace(filters.categoryId)) ||
            offered.some((service) =>
              serviceInCategory(service, filters.categoryId!),
            )))) &&
      (declared || !filters.region || person.region === filters.region) &&
      (!filters.serviceId ||
        offered.some((service) => service.id === filters.serviceId)) &&
      (!filters.bounds || !!displayedLocation(person, filters.bounds)) &&
      (!filters.subcategoryId ||
        (subcategoryAvailable(filters.subcategoryId, county) &&
          (person.subcategoryIds !== undefined
            ? professionalSubcategories(person).includes(filters.subcategoryId) &&
              (!filters.categoryId || subcategory?.categoryId === filters.categoryId) &&
              matchesPlace(subcategory?.categoryId)
            : offered.some((service) => serviceInSubcategory(service, filters.subcategoryId!))))) &&
      (declared || !filters.country || person.country === filters.country) &&
      (!filters.verifiedOnly ||
        verified.length > 0 ||
        person.credentials.some((credential) => credentialIsVerified(credential, today))) &&
      (!filters.badges?.length ||
        filters.badges.every((kind) => verified.includes(kind))) &&
      person.rating >= (filters.minimumRating || 0) &&
      person.years >= (filters.minimumYears || 0) &&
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
