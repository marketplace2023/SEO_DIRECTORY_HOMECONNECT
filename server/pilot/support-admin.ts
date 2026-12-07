import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import {
  defaultSupportPolicy,
  priorities,
  supportAreas,
  supportTypes,
  ticketStates,
  type SupportArea,
  type SupportPolicy,
  type SupportTicket,
} from "../../src/domain/support";
import type { Database } from "../database/database";
import { readSetting, writeSetting } from "../seo/routes";

const setting = "support:policy";
const hours = z.number().int().min(1).max(720);
const target = z
  .object({ response: hours, resolution: hours })
  .refine(
    ({ response, resolution }) => response <= resolution,
    "El plazo de resolución debe ser igual o mayor al de respuesta.",
  );
const priority = z.enum(["high", "medium", "low"]);
const area = z.enum([
  "technical",
  "account",
  "billing",
  "seo",
  "marketplace",
  "directory",
  "general",
]);
const type = z.enum(["incident", "question", "request"]);
const classification = z.object({ priority, area, type });
export const supportPolicy = (db: Database, namespace: string) =>
  readSetting(db, namespace, setting, defaultSupportPolicy);

export function topicArea(topic?: string): SupportArea {
  switch (topic) {
    case "account":
      return "account";
    case "vip":
    case "quotes":
    case "favorites":
      return "marketplace";
    case "images":
    case "map":
    case "messages":
      return "technical";
    default:
      return "general";
  }
}

export async function supportAdmin(
  path: string,
  method: string,
  body: unknown,
  db: Database,
  user: AuthUser,
  namespace: string,
  send: (status: number, data: unknown) => void,
) {
  if (user.role !== "admin")
    return send(403, { error: "Acceso reservado a administración." });
  if (method === "GET" && path === "/api/support/admin") {
    const [tickets, customers, policy] = await Promise.all([
      db.sql.query<{ data: SupportTicket }>(
        `SELECT t.data || jsonb_build_object('number', 'HC-' || t.ticket_number::text, 'customer', COALESCE(u.data->>'name', t.data->>'customer', 'Cuenta no disponible')) AS data
           FROM support_ticket t LEFT JOIN res_users u ON u.namespace=t.namespace AND u.id=t.data->>'userId' AND u.kind=''
          WHERE t.namespace=$1 AND t.ticket_number IS NOT NULL AND t.data->>'status' IN ('open','reviewing','resolved')
          ORDER BY COALESCE(t.data->>'openedAt', t.data->>'createdAt') DESC`,
        [namespace],
      ),
      db.sql.query<{ id: string; name: string; role: "owner" | "contractor" }>(
        "SELECT id, data->>'name' AS name, data->>'role' AS role FROM res_users WHERE namespace=$1 AND kind='' AND data->>'role' IN ('owner','contractor') ORDER BY data->>'name'",
        [namespace],
      ),
      supportPolicy(db, namespace),
    ]);
    return send(200, {
      tickets: tickets.rows.map(({ data }) => data),
      customers: customers.rows,
      policy,
    });
  }
  if (method !== "POST")
    return send(404, { error: "Operación no disponible." });
  if (path === "/api/support/policy") {
    const policy: SupportPolicy = z
      .object({
        automatic: z.boolean(),
        targets: z.object({ high: target, medium: target, low: target }),
      })
      .parse(body);
    await writeSetting(db, namespace, setting, policy);
    return send(200, { ok: true });
  }
  const policy = await supportPolicy(db, namespace);
  const at = new Date().toISOString();
  if (path === "/api/support/create") {
    const input = classification
      .extend({
        userId: z.string().min(1),
        subject: z.string().trim().min(1).max(150),
        message: z.string().trim().min(1).max(3000),
      })
      .parse(body);
    const id = randomUUID();
    const result = await db.sql.query(
      `INSERT INTO support_ticket(namespace,id,ticket_number,data)
       SELECT namespace,$2,nextval(pg_get_serial_sequence('support_ticket','ticket_number')),$4::jsonb
         FROM res_users WHERE namespace=$1 AND id=$3 AND kind='' AND data->>'role' IN ('owner','contractor')
       RETURNING id`,
      [
        namespace,
        id,
        input.userId,
        JSON.stringify({
          ...input,
          id,
          status: "open",
          createdAt: at,
          openedAt: at,
          targets: policy.targets[input.priority],
          queue: policy.automatic ? input.area : undefined,
          log: [
            {
              at,
              actor: user.name,
              text: policy.automatic
                ? "Ticket registrado. Asignación automática a " +
                  supportAreas[input.area] +
                  "."
                : "Ticket registrado sin asignar.",
            },
          ],
        }),
      ],
    );
    return result.rows.length
      ? send(201, { id })
      : send(404, { error: "Solicitante no disponible." });
  }
  const input = classification
    .extend({
      id: z.string(),
      status: z.enum(["open", "reviewing", "resolved"]),
      assignment: z.union([
        area,
        z.literal("automatic"),
        z.literal("unassigned"),
      ]),
      escalated: z.boolean(),
      note: z.string().trim().max(2000),
      reply: z.string().trim().max(2000),
    })
    .parse(body);
  const result = await db.sql.transaction(async (tx) => {
    const row = (
      await tx.query<{ data: SupportTicket }>(
        "SELECT data FROM support_ticket WHERE namespace=$1 AND id=$2 AND ticket_number IS NOT NULL AND data->>'status' IN ('open','reviewing','resolved') FOR UPDATE",
        [namespace, input.id],
      )
    ).rows[0]?.data;
    if (!row) return 404;
    if (
      input.status === "resolved" &&
      row.status !== "resolved" &&
      !input.reply &&
      !row.response &&
      !row.history?.some(({ author }) => author === "agent")
    )
      return 409;
    const queue =
      input.assignment === "automatic"
        ? input.area
        : input.assignment === "unassigned"
          ? undefined
          : input.assignment;
    const changes: string[] = [];
    if (row.status !== input.status)
      changes.push("Estado: " + ticketStates[input.status]);
    if ((row.priority ?? "medium") !== input.priority)
      changes.push("Prioridad: " + priorities[input.priority]);
    if ((row.area ?? topicArea(row.topicId)) !== input.area)
      changes.push("Área: " + supportAreas[input.area]);
    if ((row.type ?? "question") !== input.type)
      changes.push("Tipo: " + supportTypes[input.type]);
    if (row.queue !== queue)
      changes.push(
        queue ? "Asignación: " + supportAreas[queue] : "Asignación retirada",
      );
    if (Boolean(row.escalated) !== input.escalated)
      changes.push(input.escalated ? "Escalado" : "Escalamiento retirado");
    if (input.reply) changes.push("Respuesta enviada al chat");
    if (input.note) changes.push("Nota interna: " + input.note);
    const history =
      row.history ??
      (row.response
        ? [
            {
              author: "agent" as const,
              text: row.response,
              at: row.updatedAt ?? row.createdAt,
            },
          ]
        : []);
    const updated = {
      ...row,
      priority: input.priority,
      area: input.area,
      type: input.type,
      queue,
      escalated: input.escalated,
      status: input.status,
      updatedAt: at,
      targets:
        row.targets && (row.priority ?? "medium") === input.priority
          ? row.targets
          : policy.targets[input.priority],
      firstResponseAt:
        row.firstResponseAt ??
        history.find(({ author }) => author === "agent")?.at ??
        (input.reply ? at : undefined),
      resolvedAt:
        input.status === "resolved"
          ? (row.resolvedAt ?? (row.status === "resolved" ? undefined : at))
          : undefined,
      history: input.reply
        ? [...history, { author: "agent", text: input.reply, at }]
        : history,
      response: input.reply || row.response,
      log: [
        ...(row.log ?? []),
        ...changes.map((text) => ({ text, at, actor: user.name })),
      ],
    };
    if (changes.length)
      await tx.query(
        "UPDATE support_ticket SET data=$3 WHERE namespace=$1 AND id=$2",
        [namespace, input.id, JSON.stringify(updated)],
      );
    return 200;
  });
  const errors: Record<number, string> = {
    404: "Ticket no disponible.",
    409: "Escribe una respuesta para el solicitante antes de resolver el ticket.",
  };
  send(result, result === 200 ? { ok: true } : { error: errors[result] });
}
