import { usCities, usStates } from "@/data/us-areas";
import { normalize, type Professional } from "./types";

export const serviceCities = [
  ...usCities.map(([id, name, , state]) => ({
    id, name, country: "United States", region: usStates.find(([code]) => code === state)?.[1] ?? state,
  })),
  ...["Madrid", "Getafe", "Leganés"].map((name) => ({
    id: "es-md-" + normalize(name), name, country: "España", region: "Madrid",
  })),
];
const byId = new Map(serviceCities.map((city) => [city.id, city]));
export const serviceCity = (id: string) => byId.get(id);
export function validServiceCities(ids: string[]) {
  return new Set(ids).size === ids.length && ids.every((id) => byId.has(id));
}
export function namesOfServiceCities(ids: string[]) {
  return ids.flatMap((id) => serviceCity(id)?.name ?? []);
}
export function coverageCityId(name: string, country: string, region: string) {
  const unitedStates = /^(estados unidos|united states|usa|us)$/i.test(country);
  return serviceCities.find((city) =>
    normalize(city.name) === normalize(name) &&
    (city.country === "United States" ? unitedStates && normalize(city.region) === normalize(region) :
      normalize(city.country) === normalize(country) || (city.country === "España" && /^(es|spain)$/i.test(country))),
  )?.id;
}
export function legacyCoverageNames(person: Pick<Professional, "coverage" | "coverageCityIds">) {
  const selected = namesOfServiceCities(person.coverageCityIds ?? []).map(normalize);
  return person.coverage.filter((name) => !selected.includes(normalize(name)));
}
