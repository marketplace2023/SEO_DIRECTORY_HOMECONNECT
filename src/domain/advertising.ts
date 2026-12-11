import { z } from "zod";
import type { AdminAd } from "./admin-operations";

export const adChannels = {
  marketplace: "Marketplace",
  directory: "Directorio",
  google: "Google Ads",
  meta: "Meta",
  local: "Google Maps / GBP",
} as const;
export const adObjectives = {
  leads: "Leads",
  traffic: "Tráfico",
  visibility: "Visibilidad",
  calls: "Llamadas",
  appointments: "Citas",
  sales: "Conversiones",
} as const;
const quantity = z.number().int().min(0).max(100_000_000);
export const adMeasurement = z
  .object({
    date: z.iso.date(),
    impressions: quantity,
    clicks: quantity,
    leads: quantity,
    calls: quantity,
    appointments: quantity,
    conversions: quantity,
    spend: quantity,
    revenue: quantity,
  })
  .refine(
    (row) => row.clicks <= row.impressions,
    "Los clics no pueden superar las impresiones.",
  );
export type AdMeasurement = z.infer<typeof adMeasurement>;
export const adDetails = {
  offer: z.string().trim().max(180).optional(),
  channel: z
    .enum(Object.keys(adChannels) as (keyof typeof adChannels)[])
    .optional(),
  objective: z
    .enum(Object.keys(adObjectives) as (keyof typeof adObjectives)[])
    .optional(),
  budgetCents: quantity.optional(),
  zone: z.string().trim().max(80).optional(),
  zip: z.union([z.string().regex(/^\d{5}$/), z.literal("")]).optional(),
  audience: z.string().trim().max(250).optional(),
  keywords: z.string().trim().max(250).optional(),
};
export const emptyAdMetrics = {
  impressions: 0,
  clicks: 0,
  leads: 0,
  calls: 0,
  appointments: 0,
  conversions: 0,
  spend: 0,
  revenue: 0,
};
export function sumAdMetrics(rows: AdMeasurement[]) {
  const total = { ...emptyAdMetrics };
  for (const row of rows)
    for (const key of Object.keys(total) as (keyof typeof total)[])
      total[key] += row[key];
  return total;
}
export const adStatusLabels = {
  active: "Activa",
  scheduled: "Programada",
  paused: "Pausada",
  completed: "Finalizada",
  limited: "Presupuesto agotado",
  archived: "Archivada",
} as const;
export function adStatus(
  row: AdminAd,
  today: string,
): keyof typeof adStatusLabels {
  if (row.archivedAt) return "archived";
  if (!row.active) return "paused";
  if (row.end < today) return "completed";
  if (row.start > today) return "scheduled";
  if (
    row.budgetCents &&
    sumAdMetrics(row.measurements ?? []).spend >= row.budgetCents
  )
    return "limited";
  return "active";
}
