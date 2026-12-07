import { isGuestOwner } from "@/domain/guest-quotes";
import type { QuoteRequest, Proposal } from "@/domain/types";

export const stages = {
  assigned: "Asignados",
  pending: "Pendientes",
  following: "En gestión",
  unqualified: "No calificados",
  cancelled: "Cancelados",
} as const;
export type Stage = keyof typeof stages;
export function leadStage(row: QuoteRequest, proposals: Proposal[]): Stage {
  if (row.status === "cancelled") return "cancelled";
  if (row.lead?.qualification === "unqualified") return "unqualified";
  if (
    row.status === "awarded" ||
    row.lead?.qualification === "following" ||
    proposals.length
  )
    return "following";
  return row.professionalId ? "assigned" : "pending";
}
export const originLabel = (row: QuoteRequest) =>
  isGuestOwner(row.ownerId)
    ? "Invitado"
    : row.origin
      ? {
          marketplace: "Marketplace",
          directory: "Directorio SEO",
          profile: "Perfil del contratista",
          google: "Google / GBP",
          advertising: "Publicidad",
        }[row.origin]
      : "Sin origen registrado";

export function tally(values: string[]) {
  const counts = new Map<string, number>();
  for (const label of values) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export const mean = (values: number[]) =>
  values.length
    ? values.reduce((total, value) => total + value, 0) / values.length
    : null;
export function elapsed(created: string, later?: string) {
  if (!later) return [];
  const minutes = (Date.parse(later) - Date.parse(created)) / 60_000;
  return Number.isFinite(minutes) && minutes >= 0 ? [minutes] : [];
}

export function monthlyVolume(rows: QuoteRequest[]) {
  const today = new Date();
  const months = new Intl.DateTimeFormat("es", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5 + index, 1),
    );
    const key = date.toISOString().slice(0, 7);
    return {
      label: months.format(date),
      count: rows.filter(({ createdAt }) => createdAt.slice(0, 7) === key)
        .length,
    };
  });
}
