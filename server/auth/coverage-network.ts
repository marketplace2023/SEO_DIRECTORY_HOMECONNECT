import { z } from "zod";
import { categories } from "../../src/data/catalog";
import {
  citySchema,
  defaultTerritory,
  zipSchema,
  zoneSchema,
  type Territory,
} from "../../src/domain/coverage-network";
import type {
  AdminOperations,
  CoverageZip,
} from "../../src/domain/admin-operations";
import { professionalState } from "../../src/domain/us-area";
import { normalize, type DemoState } from "../../src/domain/types";

export const territoryCommands = [
  zipSchema.extend({ action: z.literal("zip") }),
  z.object({
    action: z.literal("zip-import"),
    rows: z.array(zipSchema).min(1).max(1000),
  }),
  zoneSchema.extend({ action: z.literal("coverage-zone") }),
  citySchema
    .omit({ aliases: true })
    .extend({ action: z.literal("coverage-city") }),
  z.object({
    action: z.literal("coverage-zone-delete"),
    id: zoneSchema.shape.id,
  }),
  z.object({
    action: z.literal("coverage-assign"),
    professionalId: z.string().min(1).max(120),
    zoneIds: z.array(zoneSchema.shape.id).max(80),
  }),
] as const;
type Action = z.infer<(typeof territoryCommands)[number]>;

export function operationTerritory(operations: AdminOperations): Territory {
  return operations.coverage
    ? { ...operations.coverage, zips: operations.zips }
    : defaultTerritory(operations.zips);
}

export function updateTerritory(
  action: Action,
  ops: AdminOperations,
  state: DemoState,
  now: string,
) {
  const territory = operationTerritory(ops);
  let detail: string;
  if (action.action === "coverage-zone") {
    const { action: _, ...row } = action;
    if (
      row.categoryIds?.some(
        (id) => !categories.some((category) => category.id === id),
      )
    )
      throw Error("Hay categorías inexistentes en la selección.");
    if (
      !territory.zones.some((item) => item.id === row.id) &&
      territory.zones.length >= 80
    )
      throw Error("Se alcanzó el límite de zonas.");
    if (
      territory.zones.some(
        (item) =>
          item.id !== row.id && normalize(item.name) === normalize(row.name),
      )
    )
      throw Error("Ya existe una zona con ese nombre.");
    territory.zones = [
      ...territory.zones.filter((item) => item.id !== row.id),
      row,
    ];
    detail = row.name;
  } else if (action.action === "coverage-city") {
    const { action: _, ...row } = action;
    if (
      !territory.cities.some((item) => item.id === row.id) &&
      territory.cities.length >= 300
    )
      throw Error("Se alcanzó el límite de ciudades.");
    if (!territory.zones.some((zone) => zone.id === row.zoneId))
      throw Error("Elige una zona registrada.");
    const existing = territory.cities.find((item) => item.id === row.id);
    if (existing && existing.county !== row.county)
      throw Error(
        "El condado de una ciudad registrada conserva su referencia geográfica.",
      );
    if (
      territory.cities.some(
        (item) =>
          item.id !== row.id &&
          [item.name, ...(item.aliases ?? [])].some(
            (alias) => normalize(alias) === normalize(row.name),
          ),
      )
    )
      throw Error("Ya existe una ciudad con ese nombre.");
    const aliases = existing
      ? [...new Set([existing.name, ...(existing.aliases ?? [])])]
          .filter((alias) => alias !== row.name)
          .slice(0, 8)
      : undefined;
    territory.cities = [
      ...territory.cities.filter((item) => item.id !== row.id),
      { ...row, aliases },
    ];
    detail = row.name;
  } else if (action.action === "coverage-zone-delete") {
    const zone = territory.zones.find((item) => item.id === action.id);
    if (!zone) throw Error("La zona no está disponible.");
    if (
      territory.cities.some((city) => city.zoneId === zone.id) ||
      Object.values(territory.assignments).some((ids) => ids.includes(zone.id))
    )
      throw Error(
        "Reasigna las ciudades y contratistas antes de eliminar esta zona.",
      );
    territory.zones = territory.zones.filter((item) => item.id !== zone.id);
    detail = zone.name;
  } else if (action.action === "coverage-assign") {
    const person = state.professionals.find(
      (item) => item.id === action.professionalId,
    );
    if (!person || professionalState(person) !== "GA")
      throw Error("Elige un contratista de Georgia.");
    if (
      action.zoneIds.some(
        (id) => !territory.zones.some((zone) => zone.id === id),
      )
    )
      throw Error("Hay zonas inexistentes en la selección.");
    if (action.zoneIds.length)
      territory.assignments[person.id] = [...new Set(action.zoneIds)];
    else delete territory.assignments[person.id];
    detail = person.name + " · " + action.zoneIds.length + " zonas";
  } else {
    const input = action.action === "zip" ? [action] : action.rows;
    const updated = new Map<string, CoverageZip>();
    for (const row of input) {
      const city = territory.cities.find((item) => item.id === row.cityId);
      if (!city)
        throw Error("Elige una ciudad registrada para el ZIP " + row.zip + ".");
      if (updated.has(row.zip))
        throw Error("El ZIP " + row.zip + " está repetido.");
      const status = row.status ?? (row.active ? "active" : "inactive");
      updated.set(row.zip, {
        zip: row.zip,
        cityId: city.id,
        county: city.county,
        active: status === "active",
        status,
        updatedAt: now,
      });
    }
    territory.zips = [
      ...territory.zips.filter((item) => !updated.has(item.zip)),
      ...updated.values(),
    ];
    detail =
      action.action === "zip" ? action.zip : updated.size + " ZIP importados";
  }
  const { zips, ...coverage } = territory;
  ops.zips = zips;
  ops.coverage = coverage;
  return { territory, detail };
}
