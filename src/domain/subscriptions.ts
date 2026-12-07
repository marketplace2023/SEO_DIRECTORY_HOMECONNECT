import { z } from "zod";
import type { AdminPlan, AdminSubscription } from "./admin-operations";

export const planDetails = {
  benefits: z.array(z.string().trim().min(1).max(130)).max(20).optional(),
  serviceLimit: z.number().int().min(1).max(10000).nullable().optional(),
  billingInterval: z.enum(["month", "year"]).optional(),
  promotion: z
    .object({
      percent: z.number().int().min(1).max(100),
      from: z.iso.date(),
      until: z.iso.date(),
    })
    .refine(
      (row) => row.from <= row.until,
      "Revisa las fechas de la promoción.",
    )
    .nullable()
    .optional(),
};

export const subscriptionStates = {
  active: "Activa",
  expiring: "Por vencer",
  scheduled: "Programada",
  expired: "Vencida",
  suspended: "Suspendida",
  cancelled: "Cancelada",
} as const;

export const subscriptionDay = (now = Date.now()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/New_York",
  }).format(now);
export function daysFrom(day: string, offset: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export function subscriptionState(
  row: AdminSubscription,
  today: string,
): keyof typeof subscriptionStates {
  if (row.cancelledAt) return "cancelled";
  if (row.end < today) return "expired";
  if (row.suspendedAt) return "suspended";
  if (row.start > today) return "scheduled";
  return row.end <= daysFrom(today, 7) ? "expiring" : "active";
}
export function priceForPlan(plan: AdminPlan, day: string) {
  const offer = plan.promotion;
  const discount =
    offer && offer.from <= day && day <= offer.until ? offer.percent : 0;
  return { discount, cents: Math.round((plan.cents * (100 - discount)) / 100) };
}
