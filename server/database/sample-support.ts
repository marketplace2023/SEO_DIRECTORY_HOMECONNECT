import {
  defaultSupportPolicy,
  hourMs,
  type Priority,
  type SupportArea,
  type SupportTicket,
  type SupportType,
  type TicketStatus,
} from "../../src/domain/support";
import type { Database } from "./database";
import {
  sampleAt,
  sampleContractor,
  sampleId,
  sampleOwner,
} from "./sample-scenario";

const cases: [
  string,
  string,
  SupportArea,
  SupportType,
  Priority,
  TicketStatus,
  number,
][] = [
  [
    "Error al acceder al perfil GBP",
    "El enlace devuelve un error al abrir el perfil del negocio.",
    "seo",
    "incident",
    "high",
    "reviewing",
    1,
  ],
  [
    "Ajuste del plan Profesional",
    "¿Cómo puedo actualizar los servicios incluidos en mi plan?",
    "billing",
    "request",
    "medium",
    "open",
    2,
  ],
  [
    "No se muestra la reseña",
    "La reseña de mi proyecto no aparece en el directorio.",
    "directory",
    "incident",
    "medium",
    "reviewing",
    3,
  ],
  [
    "Consulta sobre citaciones",
    "Necesito revisar la dirección que aparece en el directorio local.",
    "seo",
    "question",
    "low",
    "resolved",
    12,
  ],
  [
    "Facturación duplicada",
    "Aparecen dos comprobantes para el mismo mes.",
    "billing",
    "incident",
    "high",
    "resolved",
    43,
  ],
  [
    "Seguimiento a una solicitud",
    "Quiero comprobar el estado de mi solicitud de remodelación.",
    "marketplace",
    "question",
    "low",
    "resolved",
    76,
  ],
  [
    "Actualización de acceso",
    "Necesito ayuda con la configuración de mi cuenta.",
    "account",
    "request",
    "medium",
    "resolved",
    105,
  ],
  [
    "Fallo al adjuntar una foto",
    "La imagen aparece vacía al adjuntarla al proyecto.",
    "technical",
    "incident",
    "low",
    "resolved",
    135,
  ],
  [
    "Consulta sobre verificación",
    "¿Dónde puedo consultar mis documentos?",
    "general",
    "question",
    "low",
    "resolved",
    161,
  ],
];

export async function seedSupportSamples(db: Database, namespace: string) {
  await db.sql.transaction(async (tx) => {
    const marker = await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,'demo:support-samples:v1','{}') ON CONFLICT DO NOTHING RETURNING id",
      [namespace],
    );
    if (!marker.rows.length) return;
    for (const [
      index,
      [subject, message, area, type, priority, status, days],
    ] of cases.entries()) {
      const id = sampleId(810 + index);
      const createdAt = sampleAt(-days);
      const after = (hours: number) =>
        new Date(Date.parse(createdAt) + hours * hourMs).toISOString();
      const firstResponseAt =
        status === "open" ? undefined : after(index === 4 ? 4 : 1);
      const resolvedAt =
        status === "resolved" ? after(index === 4 ? 12 : 5) : undefined;
      const response = firstResponseAt
        ? "Respuesta de muestra: revisamos la incidencia y registramos el seguimiento en este ticket."
        : undefined;
      const ticket: Omit<SupportTicket, "number" | "customer"> = {
        id,
        userId: index % 2 ? sampleOwner : sampleContractor,
        subject,
        message: "Consulta ficticia de demostración. " + message,
        status,
        createdAt,
        openedAt: createdAt,
        area,
        type,
        priority,
        queue: status === "open" ? undefined : area,
        targets: defaultSupportPolicy.targets[priority],
        sample: true,
        firstResponseAt,
        resolvedAt,
        response,
        updatedAt: resolvedAt ?? firstResponseAt ?? createdAt,
        history:
          firstResponseAt && response
            ? [{ author: "agent", text: response, at: firstResponseAt }]
            : [],
        log: [
          {
            at: createdAt,
            actor: "Administración de muestra",
            text: "Ticket ficticio registrado para demostración.",
          },
        ],
      };
      await tx.query(
        "INSERT INTO support_ticket(namespace,id,ticket_number,data) VALUES($1,$2,nextval(pg_get_serial_sequence('support_ticket','ticket_number')),$3) ON CONFLICT DO NOTHING",
        [namespace, id, JSON.stringify(ticket)],
      );
    }
  });
}
