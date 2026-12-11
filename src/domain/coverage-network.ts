import { z } from "zod";
import { registrationCounties, usCities, usCounties } from "@/data/us-areas";
import type { CoverageZip } from "./admin-operations";
import { normalize, type Professional } from "./types";
import {
  cityById,
  matchesUsArea,
  parseAreaQuery,
  professionalState,
  type UsArea,
} from "./us-area";

export const coverageStatuses = ["active", "inactive", "hidden"] as const;
export const coverageColors = [
  "#1773c5",
  "#d3424d",
  "#996700",
  "#8151ad",
  "#367b29",
] as const;
const id = z.string().regex(/^[a-z0-9-]{1,80}$/);
const name = z.string().trim().min(2).max(100);
const status = z.enum(coverageStatuses);
const county = z.enum(registrationCounties);
export const zoneSchema = z.object({
  id,
  name,
  status,
  color: z.enum(coverageColors),
  categoryIds: z.array(id).max(200).optional(),
});
export const citySchema = z.object({
  id,
  name,
  county,
  zoneId: id,
  status,
  aliases: z.array(name).max(8).optional(),
});
export const zipSchema = z.object({
  zip: z.string().regex(/^\d{5}$/),
  cityId: id,
  active: z.boolean(),
  status: status.optional(),
});
export const territorySchema = z.object({
  zones: z.array(zoneSchema),
  cities: z.array(citySchema),
  assignments: z.record(z.string(), z.array(id)),
  zips: z.array(
    zipSchema.extend({ county, updatedAt: z.iso.datetime().optional() }),
  ),
});
export type CoverageStatus = z.infer<typeof status>;
export type Territory = Omit<z.infer<typeof territorySchema>, "zips"> & {
  zips: CoverageZip[];
};
export type CoverageCity = Territory["cities"][number];
export type CoverageZone = Territory["zones"][number];

export function defaultTerritory(zips: CoverageZip[] = []): Territory {
  return {
    zones: usCounties.map(([id, name], index) => ({
      id,
      name,
      color: coverageColors[index],
      status: "active",
    })),
    cities: usCities.flatMap(([id, name, , , county]) =>
      registrationCounties.includes(
        county as (typeof registrationCounties)[number],
      )
        ? [
            {
              id,
              name,
              county: county as CoverageCity["county"],
              zoneId: county,
              status: "active" as const,
            },
          ]
        : [],
    ),
    assignments: {},
    zips,
  };
}

export function cityIsActive(city: CoverageCity, territory: Territory) {
  return (
    city.status === "active" &&
    territory.zones.some(
      (zone) => zone.id === city.zoneId && zone.status === "active",
    )
  );
}

export function zipStatus(zip: CoverageZip): CoverageStatus {
  return zip.status ?? (zip.active ? "active" : "inactive");
}

export function zipIsActive(zip: CoverageZip, territory: Territory) {
  const city = territory.cities.find((entry) => entry.id === zip.cityId);
  return zipStatus(zip) === "active" && !!city && cityIsActive(city, territory);
}

export function territoryCityName(
  territory: Territory | undefined,
  id: string,
) {
  return territory?.cities.find((city) => city.id === id)?.name;
}

export function territoryArea(
  params: URLSearchParams,
  territory?: Territory,
): UsArea | undefined {
  const city = territory?.cities.find(
    (entry) => entry.id === params.get("areaCity"),
  );
  return city ? { state: "GA", county: city.county, city: city.id } : undefined;
}

export function resolveTerritory(
  location: string,
  territory?: Territory,
): { area?: UsArea; blocked: boolean; cityName?: string } {
  const code = location.match(/\b\d{5}\b/)?.[0];
  const parsed = parseAreaQuery(location).area ?? (code === "30047"
    ? { state: "GA", county: "gwinnett", city: "lilburn-ga" }
    : undefined);
  if (!territory) return {
    area: parsed,
    cityName: parsed?.city ? cityById.get(parsed.city)?.[1] : undefined,
    blocked: false,
  };
  const zip = code && territory.zips.find((entry) => entry.zip === code);
  const word = (value: string) =>
    normalize(value)
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const input = " " + word(location) + " ";
  const city = zip
    ? territory.cities.find((entry) => entry.id === zip.cityId)
    : (territory.cities.find((entry) => entry.id === parsed?.city) ??
      territory.cities
        .filter((entry) =>
          [entry.name, ...(entry.aliases ?? [])].some((alias) =>
            input.includes(" " + word(alias) + " "),
          ),
        )
        .sort((left, right) => right.name.length - left.name.length)[0]);
  if (!city) return { area: parsed, blocked: Boolean(zip) };
  return {
    area: { state: "GA", county: city.county, city: city.id },
    cityName: city.name,
    blocked:
      !cityIsActive(city, territory) ||
      Boolean(zip && !zipIsActive(zip, territory)),
  };
}

export function matchesTerritory(
  person: Professional,
  area: UsArea,
  territory?: Territory,
  categoryId?: string,
) {
  if (
    !territory ||
    (area.state && area.state !== "GA") ||
    (!area.city && !area.county)
  )
    return matchesUsArea(person, area);
  const relevant = citiesForArea(area, territory);
  if (!relevant.length) return matchesUsArea(person, area);
  if (professionalState(person) !== "GA") return false;
  const assigned = territory.assignments[person.id];
  return relevant.some(
    (item) =>
      cityIsActive(item, territory) &&
      zoneAccepts(item, territory, categoryId) &&
      (assigned
        ? assigned.includes(item.zoneId)
        : matchesUsArea(person, {
            state: "GA",
            county: item.county,
            city: item.id,
          }) ||
          [person.city, ...person.coverage].some((value) =>
            [item.name, ...(item.aliases ?? [])].some(
              (alias) => normalize(value) === normalize(alias),
            ),
          )),
  );
}

function citiesForArea(area: UsArea, territory: Territory) {
  const city =
    area.city && territory.cities.find((item) => item.id === area.city);
  return city
    ? [city]
    : territory.cities.filter((item) => item.county === area.county);
}

function zoneAccepts(
  city: CoverageCity,
  territory: Territory,
  categoryId?: string,
) {
  const categories = territory.zones.find(
    (zone) => zone.id === city.zoneId,
  )?.categoryIds;
  return !categoryId || !categories?.length || categories.includes(categoryId);
}

export function territoryAllowsCategory(
  area: UsArea | undefined,
  categoryId: string,
  territory?: Territory,
) {
  if (!area || !territory || (area.state && area.state !== "GA")) return true;
  const cities = citiesForArea(area, territory);
  return (
    !cities.length ||
    cities.some(
      (city) =>
        cityIsActive(city, territory) &&
        zoneAccepts(city, territory, categoryId),
    )
  );
}

export function coversRequestLocation(
  person: Professional,
  location: string,
  assignedArea?: string,
  territory?: Territory,
  categoryId?: string,
) {
  const resolved = resolveTerritory(location, territory);
  if (resolved.blocked) return false;
  if (
    categoryId &&
    !territoryAllowsCategory(resolved.area, categoryId, territory)
  )
    return false;
  if (
    territory &&
    resolved.area &&
    (resolved.area.city || resolved.area.county)
  ) {
    if (matchesTerritory(person, resolved.area, territory, categoryId))
      return true;
    if (territory.assignments[person.id] && resolved.area.state === "GA")
      return false;
    if (resolved.cityName && resolved.area.city)
      return person.coverage.some(
        (value) => normalize(value) === normalize(resolved.cityName!),
      );
  }
  return person.coverage.some((area) =>
    normalize(assignedArea ?? location).includes(normalize(area)),
  );
}
