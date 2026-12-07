import type { AdminOperations } from "../../src/domain/admin-operations";
import {
  emptySaasBilling,
  type SaasInvoice,
} from "../../src/domain/saas-billing";
import type { Database } from "./database";
import {
  sampleAt,
  sampleCompany,
  sampleDay,
  sampleId,
} from "./sample-scenario";

export async function seedSaasSamples(db: Database, namespace: string) {
  const key = "demo:saas-billing-samples:v1";
  await db.sql.transaction(async (tx) => {
    if (
      (
        await tx.query(
          "SELECT 1 FROM ir_config_parameter WHERE namespace=$1 AND id=$2",
          [namespace, key],
        )
      ).rows.length
    )
      return;
    const { rows } = await tx.query<{ data: AdminOperations }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id='admin:operations' FOR UPDATE",
      [namespace],
    );
    const ops = rows[0]?.data;
    if (!ops) return;
    const ledger = (ops.saasBilling ??= structuredClone(emptySaasBilling));
    const build = (
      i: number,
      invoice: Omit<
        SaasInvoice,
        "id" | "number" | "professionalId" | "issuedBy"
      >,
    ): SaasInvoice => ({
      ...invoice,
      id: sampleId(160 + i),
      number: "SAA-MUE-00" + i,
      professionalId: sampleCompany,
      issuedBy: "Administración de muestra",
    });
    const invoices = [
      build(1, {
        kind: "subscription",
        subscriptionId: sampleId(103),
        planName: "Profesional · muestra",
        concept: "Renovación ficticia del plan Profesional",
        issuedOn: sampleDay(-25),
        dueOn: sampleDay(5),
        subtotal: 4900,
        taxBps: 0,
        tax: 0,
        total: 4900,
      }),
      build(2, {
        kind: "advertising",
        concept: "Publicidad local · muestra",
        issuedOn: sampleDay(-15),
        dueOn: sampleDay(3),
        subtotal: 3000,
        taxBps: 500,
        tax: 150,
        total: 3150,
      }),
      build(3, {
        kind: "advertising",
        concept: "Campaña de temporada · muestra",
        issuedOn: sampleDay(-22),
        dueOn: sampleDay(-4),
        subtotal: 5500,
        taxBps: 0,
        tax: 0,
        total: 5500,
      }),
      build(4, {
        kind: "advertising",
        concept: "Promoción de acabados · muestra",
        issuedOn: sampleDay(-10),
        dueOn: sampleDay(15),
        subtotal: 2500,
        taxBps: 0,
        tax: 0,
        total: 2500,
      }),
    ];
    for (const invoice of invoices)
      if (!ledger.invoices.some(({ id }) => id === invoice.id))
        ledger.invoices.push(invoice);
    if (!ledger.credits.some(({ id }) => id === sampleId(165)))
      ledger.credits.push({
        id: sampleId(165),
        invoiceId: sampleId(163),
        number: "NC-SAA-MUE-001",
        cents: 1000,
        reason: "Ajuste comercial ficticio por cambio de alcance",
        date: sampleDay(-2),
        actor: "Administración de muestra",
      });
    ops.payments = ops.payments.map((payment) =>
      payment.id === sampleId(104)
        ? { ...payment, invoiceId: sampleId(161), method: "transfer" }
        : payment.id === sampleId(105)
          ? { ...payment, invoiceId: sampleId(164), method: "card" }
          : payment,
    );
    if (
      ops.plans.some(({ id }) => id === sampleId(100)) &&
      !ops.subscriptions.some(
        (row) =>
          row.professionalId === "demo-cobb" &&
          !row.cancelledAt &&
          row.start <= sampleDay(25) &&
          row.end >= sampleDay(-4),
      )
    ) {
      ops.subscriptions.push({
        id: sampleId(166),
        professionalId: "demo-cobb",
        planId: sampleId(100),
        start: sampleDay(-4),
        end: sampleDay(25),
        agreedCents: 2900,
        createdAt: sampleAt(-4),
      });
    }
    await tx.query(
      "UPDATE ir_config_parameter SET data=$2 WHERE namespace=$1 AND id='admin:operations'",
      [namespace, JSON.stringify(ops)],
    );
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,'true'::jsonb)",
      [namespace, key],
    );
  });
}
