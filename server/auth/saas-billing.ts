import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AdminOperations } from "../../src/domain/admin-operations";
import {
  emptySaasBilling,
  invoiceAmounts,
  saasMethods,
  saasPolicySchema,
  type SaasInvoice,
} from "../../src/domain/saas-billing";
import { daysFrom, priceForPlan } from "../../src/domain/subscriptions";

const cents = z.number().int().positive().max(100_000_000);
const id = z.string().min(1).max(200);
export const billingCommands = [
  z.object({ action: z.literal("saas-policy"), policy: saasPolicySchema }),
  z.object({
    action: z.literal("saas-issue"),
    professionalId: id,
    kind: z.literal("advertising"),
    concept: z.string().trim().min(2).max(300),
    subtotal: cents,
  }),
  z.object({
    action: z.literal("saas-issue-subscriptions"),
    subscriptionId: z.uuid().optional(),
  }),
  z.object({
    action: z.literal("saas-credit"),
    invoiceId: z.uuid(),
    cents,
    reason: z.string().trim().min(5).max(500),
  }),
] as const;
export const methodSchema = z.enum(
  Object.keys(saasMethods) as (keyof typeof saasMethods)[],
);
const billingCommand = z.discriminatedUnion("action", billingCommands);

export function updateSaasBilling(
  current: AdminOperations,
  action: z.infer<typeof billingCommand>,
  today: string,
  actor: string,
) {
  const billing = (current.saasBilling ??= structuredClone(emptySaasBilling));
  const issue = (
    fields: Pick<
      SaasInvoice,
      | "professionalId"
      | "kind"
      | "concept"
      | "subtotal"
      | "planName"
      | "subscriptionId"
    >,
  ) => {
    const tax = Math.round((fields.subtotal * billing.policy.taxBps) / 10_000);
    const number = "SAA-" + String(++billing.sequence).padStart(6, "0");
    billing.invoices.push({
      ...fields,
      id: randomUUID(),
      number,
      tax,
      taxBps: billing.policy.taxBps,
      total: fields.subtotal + tax,
      issuedOn: today,
      dueOn: daysFrom(today, billing.policy.dueDays),
      issuedBy: actor,
    });
    return number;
  };
  switch (action.action) {
    case "saas-policy":
      billing.policy = action.policy;
      return "Se actualizaron el impuesto y el plazo de pago SaaS.";
    case "saas-issue":
      return issue({
        professionalId: action.professionalId,
        kind: action.kind,
        concept: action.concept,
        subtotal: action.subtotal,
      });
    case "saas-issue-subscriptions": {
      const billed = new Set(
        billing.invoices.map(({ subscriptionId }) => subscriptionId),
      );
      const rows = current.subscriptions.filter(
        (row) =>
          (!action.subscriptionId || row.id === action.subscriptionId) &&
          !row.cancelledAt &&
          !row.suspendedAt &&
          row.start <= today &&
          row.end >= today &&
          !billed.has(row.id),
      );
      let count = 0;
      for (const row of rows) {
        const plan = current.plans.find(({ id }) => id === row.planId);
        if (!plan) continue;
        const subtotal = row.agreedCents ?? priceForPlan(plan, row.start).cents;
        if (subtotal === 0) continue;
        issue({
          professionalId: row.professionalId,
          kind: "subscription",
          subscriptionId: row.id,
          planName: plan.name,
          concept: `Suscripción ${plan.name} · ${row.start} a ${row.end}`,
          subtotal,
        });
        count++;
      }
      if (!count)
        throw Error("No hay períodos vigentes pendientes de facturación.");
      return `${count} factura(s) de suscripción emitidas.`;
    }
    case "saas-credit": {
      const invoice = billing.invoices.find(
        ({ id }) => id === action.invoiceId,
      );
      if (
        !invoice ||
        action.cents >
          invoiceAmounts(invoice, current.payments, billing.credits).balance
      )
        throw Error(
          "La nota de crédito debe corresponder a una factura con saldo suficiente.",
        );
      const number =
        "NC-SAA-" + String(billing.credits.length + 1).padStart(6, "0");
      billing.credits.push({
        id: randomUUID(),
        number,
        invoiceId: invoice.id,
        cents: action.cents,
        reason: action.reason,
        date: today,
        actor,
      });
      return number + " · " + invoice.number;
    }
  }
}
