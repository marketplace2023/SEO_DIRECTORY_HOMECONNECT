import { z } from "zod";
import type { SaasPayment } from "./admin-operations";

export const saasMethods = {
  transfer: "Transferencia",
  card: "Tarjeta",
  paypal: "PayPal",
  other: "Otro",
} as const;
export const saasPolicySchema = z.object({
  taxBps: z.number().int().min(0).max(10000),
  dueDays: z.number().int().min(0).max(365),
});
export type SaasPolicy = z.infer<typeof saasPolicySchema>;
export const defaultSaasPolicy: SaasPolicy = { taxBps: 0, dueDays: 30 };
export type SaasInvoice = {
  id: string;
  number: string;
  professionalId: string;
  subscriptionId?: string;
  planName?: string;
  kind: SaasPayment["kind"];
  concept: string;
  subtotal: number;
  taxBps: number;
  tax: number;
  total: number;
  issuedOn: string;
  dueOn: string;
  issuedBy: string;
};
export type SaasCredit = {
  id: string;
  invoiceId: string;
  number: string;
  cents: number;
  reason: string;
  date: string;
  actor: string;
};
export type SaasBilling = {
  policy: SaasPolicy;
  invoices: SaasInvoice[];
  credits: SaasCredit[];
  sequence: number;
};
export const emptySaasBilling: SaasBilling = {
  policy: defaultSaasPolicy,
  invoices: [],
  credits: [],
  sequence: 0,
};
export function invoiceAmounts(
  invoice: SaasInvoice,
  payments: SaasPayment[],
  credits: SaasCredit[],
) {
  const paid = payments
    .filter(({ invoiceId }) => invoiceId === invoice.id)
    .reduce((sum, { cents }) => sum + cents, 0);
  const credited = credits
    .filter(({ invoiceId }) => invoiceId === invoice.id)
    .reduce((sum, { cents }) => sum + cents, 0);
  return { paid, credited, balance: invoice.total - paid - credited };
}
