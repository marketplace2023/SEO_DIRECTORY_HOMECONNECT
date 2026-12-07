import { randomUUID } from "node:crypto";
import type { Transaction } from "@electric-sql/pglite";
import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import {
  credentialAlertWindow,
  credentialDecisionKinds,
  defaultCredentialAlertDays,
  type CredentialReviewRecord,
} from "../../src/domain/credentials";
import { platformAllows } from "../../src/domain/platform-roles";
import { reducer } from "../../src/domain/store";
import type { DemoState } from "../../src/domain/types";
import type { Database } from "../database/database";

const identifier = z.string().min(1).max(150);
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("review"),
    decision: z.enum(credentialDecisionKinds),
    note: z.string().trim().max(500),
    documents: z
      .array(
        z.object({
          professionalId: identifier,
          credentialId: identifier,
          revision: z.iso.datetime().optional(),
        }),
      )
      .min(1)
      .max(50),
  }),
  z.object({ action: z.literal("alerts"), days: credentialAlertWindow }),
]);

export function reviewRecord(
  state: DemoState,
  professionalId: string,
  credentialId: string,
  reviewer: string,
): CredentialReviewRecord | undefined {
  const person = state.professionals.find((item) => item.id === professionalId);
  const document = person?.credentials.find((item) => item.id === credentialId);
  if (!document?.review || !person) return;
  return {
    id: randomUUID(),
    professionalId,
    professional: person.name,
    credentialId,
    title: document.name.es,
    reference: document.reference,
    revision: document.details?.revision,
    decision: document.review.decision,
    at: document.review.at,
    reviewer,
    note: document.note,
  };
}

export async function saveCredentialReviews(
  tx: Transaction,
  namespace: string,
  records: CredentialReviewRecord[],
) {
  for (const record of records)
    await tx.query(
      "INSERT INTO credential_review_log(namespace,id,professional_id,reviewed_at,data) VALUES($1,$2,$3,$4,$5)",
      [
        namespace,
        record.id,
        record.professionalId,
        record.at,
        JSON.stringify(record),
      ],
    );
}

export async function adminCredentials({
  method,
  body,
  professionalId,
  user,
  namespace,
  db,
  state,
  send,
  publish,
}: {
  method: "GET" | "POST";
  body?: unknown;
  professionalId: string;
  user: AuthUser | null;
  namespace: string;
  db: Database;
  state: DemoState;
  send: (status: number, data: unknown) => void;
  publish: (state: DemoState) => void;
}) {
  if (
    user?.role !== "admin" ||
    !platformAllows(user.platformAccess, "verifications", method === "POST")
  ) {
    send(user ? 403 : 401, {
      error: "Se requiere acceso a Verificación documental.",
    });
    return;
  }
  if (method === "GET") {
    const { rows } = await db.sql.query<{ data: CredentialReviewRecord }>(
      professionalId
        ? "SELECT data FROM credential_review_log WHERE namespace=$1 AND professional_id=$2 ORDER BY reviewed_at DESC,id DESC LIMIT 300"
        : "SELECT data FROM credential_review_log WHERE namespace=$1 ORDER BY reviewed_at DESC,id DESC LIMIT 300",
      professionalId ? [namespace, professionalId] : [namespace],
    );
    send(200, {
      history: rows.map((row) => row.data),
      alertDays: state.credentialAlertDays ?? defaultCredentialAlertDays,
    });
    return;
  }
  const parsed = command.safeParse(body);
  if (!parsed.success) {
    send(400, {
      error: "Revisa los documentos, la observación y el plazo de alertas.",
    });
    return;
  }
  const input = parsed.data;
  const at = new Date().toISOString();
  if (input.action === "alerts") {
    const next = {
      ...state,
      credentialAlertDays: input.days,
      audit: [
        {
          id: randomUUID(),
          at,
          actor: "admin" as const,
          actorId: user.id,
          action: "credentialAlerts",
          entityId: String(input.days),
        },
        ...state.audit,
      ].slice(0, 500),
    };
    await db.saveState(namespace, next);
    publish(next);
    send(200, { ok: true });
    return;
  }
  if (input.decision !== "approve" && !input.note) {
    send(400, { error: "Indica el motivo para el contratista." });
    return;
  }
  const targets = new Set<string>();
  const records: CredentialReviewRecord[] = [];
  let next = state;
  for (const document of input.documents) {
    const key = JSON.stringify([
      document.professionalId,
      document.credentialId,
    ]);
    if (targets.has(key)) {
      send(400, { error: "La selección contiene documentos repetidos." });
      return;
    }
    targets.add(key);
    const reviewed = reducer(next, {
      ...document,
      type: "review",
      actor: "admin",
      actorId: user.id,
      actingProfessional: document.professionalId,
      id: randomUUID(),
      at,
      status: input.decision === "approve" ? "verified" : "rejected",
      decision: input.decision,
      note: input.note,
    });
    if (reviewed === next) {
      send(409, {
        error:
          "Un documento cambió o dejó de estar en revisión. Actualiza la selección y vuelve a intentarlo.",
      });
      return;
    }
    const record = reviewRecord(
      reviewed,
      document.professionalId,
      document.credentialId,
      user.name,
    );
    if (!record) throw Error("No se pudo registrar la decisión.");
    records.push(record);
    next = reviewed;
  }
  await db.saveState(namespace, next, (tx) =>
    saveCredentialReviews(tx, namespace, records),
  );
  publish(next);
  send(200, { ok: true, reviewed: records.length });
}
