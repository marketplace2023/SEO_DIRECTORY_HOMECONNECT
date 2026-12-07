import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database } from "./database/database";
import type { AuthUser } from "../src/auth/types";
import type { DemoState } from "../src/domain/types";
import {
  agendaKinds,
  agendaStatuses,
  clientStatuses,
  type ContractorActivity,
  type CrmContact,
  type LeadRecord,
} from "../src/domain/contractor-leads";
import { allowedRequests } from "../src/domain/store";
import { readSetting, writeSetting } from "./seo/routes";

const requestId = z.string().min(1).max(100);
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const schedule = {
  date: z.iso.date(),
  time,
  location: z.string().trim().max(180),
  end: z.union([time, z.literal("")]).optional(),
  notes: z.string().trim().max(1500).optional(),
  reminder: z
    .union([z.literal(0), z.literal(15), z.literal(30), z.literal(60)])
    .optional(),
};
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("stage"),
    requestId,
    stage: z.enum(["new", "following", "closed"]),
  }),
  z.object({
    action: z.literal("note"),
    requestId,
    text: z.string().trim().min(1).max(1500),
  }),
  z.object({
    action: z.literal("visit"),
    requestId,
    ...schedule,
  }),
  z.object({
    action: z.literal("visit-status"),
    requestId,
    status: z.enum(agendaStatuses),
  }),
  z.object({
    action: z.literal("activity"),
    id: z.uuid(),
    requestId: z.union([requestId, z.literal("")]),
    contactId: z.uuid().optional(),
    title: z.string().trim().min(2).max(140),
    kind: z.enum(agendaKinds),
    ...schedule,
  }),
  z.object({
    action: z.literal("activity-status"),
    id: z.uuid(),
    status: z.enum(agendaStatuses),
  }),
  z.object({ action: z.literal("cancel-visit"), requestId }),
  z.object({
    action: z.literal("contact"),
    id: z.uuid(),
    name: z.string().trim().min(2).max(100),
    email: z.union([z.literal(""), z.email().max(254)]),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9+(). -]{0,32}$/),
    notes: z.string().trim().max(1500),
    company: z.string().trim().max(120).optional(),
    location: z.string().trim().max(180).optional(),
    status: z.enum(clientStatuses).optional(),
    ownerId: z.string().min(1).max(100).optional(),
    projectId: z.string().min(1).max(100).optional(),
  }),
  z.object({
    action: z.literal("contact-note"),
    id: z.uuid(),
    text: z.string().trim().min(1).max(1500),
  }),
]);

export async function contractorLeadRoute(
  method: "GET" | "POST",
  body: unknown,
  db: Database,
  user: AuthUser | null,
  namespace: string,
  state: DemoState,
  ownerName: (id: string) => string | undefined,
  send: (status: number, data: unknown) => void,
) {
  const professionalId = user?.professionalId;
  if (
    user?.role !== "contractor" ||
    !professionalId ||
    !state.professionals.some(
      (professional) => professional.id === professionalId,
    )
  ) {
    send(403, { error: "Acceso de contratista requerido." });
    return;
  }

  const eligible = new Set(
    allowedRequests(state, professionalId).map((request) => request.id),
  );
  const quoted = new Set(
    state.proposals
      .filter((proposal) => proposal.professionalId === professionalId)
      .map((proposal) => proposal.requestId),
  );
  const key = "contractor:leads:" + professionalId;
  const contactKey = "contractor:contacts:" + professionalId;
  const agendaKey = "contractor:agenda:" + professionalId;
  const canAccess = (id: string) => eligible.has(id) || quoted.has(id);
  const canLinkOwner = (id: string) =>
    state.requests.some(
      (request) =>
        request.ownerId === id &&
        (quoted.has(request.id) ||
          (eligible.has(request.id) &&
            request.professionalId === professionalId)),
    );
  const records = await readSetting<LeadRecord[]>(db, namespace, key, []);
  if (method === "GET") {
    const fullContacts = may(user, ["crm", "clients", "leads"]);
    const visibleRecords = may(user, ["leads", "crm", "agenda", "requests"]);
    const contacts = await readSetting<CrmContact[]>(db, namespace, contactKey, []);
    const owners = Object.fromEntries(
      state.requests.flatMap((request) => {
        if (
          !quoted.has(request.id) &&
          !(
            eligible.has(request.id) &&
            request.professionalId === professionalId
          )
        )
          return [];
        const name = ownerName(request.ownerId);
        return name ? [[request.id, name]] : [];
      }),
    );
    send(200, {
      records: visibleRecords ? records.filter(
        (record) =>
          eligible.has(record.requestId) || quoted.has(record.requestId),
      ) : [],
      owners,
      contacts: fullContacts ? contacts : contacts.map(({ id, name, company, ownerId }) => ({ id, name, company, ownerId })),
      activities: may(user, ["agenda", "crm", "clients", "projects"]) ? (
        await readSetting<ContractorActivity[]>(db, namespace, agendaKey, [])
      ).filter(
        (activity) => !activity.requestId || canAccess(activity.requestId),
      ) : [],
    });
    return;
  }

  const parsed = command.safeParse(body);
  if (!parsed.success) {
    send(400, { error: "Revisa los datos del seguimiento o de la visita." });
    return;
  }
  const input = parsed.data;
  if ("end" in input && input.end && input.end <= input.time) {
    send(400, { error: "La hora de fin debe ser posterior al inicio." });
    return;
  }
  if (input.action === "activity" || input.action === "activity-status") {
    const list = await readSetting<ContractorActivity[]>(
      db,
      namespace,
      agendaKey,
      [],
    );
    const current = list.find((item) => item.id === input.id);
    const linkedId =
      input.action === "activity" ? input.requestId : current?.requestId;
    if (
      (current?.requestId && !canAccess(current.requestId)) ||
      (linkedId && !canAccess(linkedId)) ||
      (input.action === "activity-status" && !current)
    ) {
      send(404, { error: "Actividad o proyecto no disponible." });
      return;
    }
    if (input.action === "activity" && input.contactId) {
      const contacts = await readSetting<CrmContact[]>(
        db,
        namespace,
        contactKey,
        [],
      );
      const contact = contacts.find((entry) => entry.id === input.contactId);
      const linkedRequest = state.requests.find(
        (entry) => entry.id === input.requestId,
      );
      if (
        !contact ||
        (linkedRequest && contact.ownerId !== linkedRequest.ownerId)
      ) {
        send(409, {
          error: "El contacto debe corresponder al proyecto seleccionado.",
        });
        return;
      }
    }
    const savedAt = new Date().toISOString();
    let activity: ContractorActivity;
    if (input.action === "activity-status") {
      activity = { ...current!, status: input.status, savedAt };
    } else {
      const { action, ...fields } = input;
      activity = { ...fields, status: current?.status ?? "scheduled", savedAt };
    }
    await writeSetting(db, namespace, agendaKey, [
      ...list.filter((item) => item.id !== activity.id),
      activity,
    ]);
    send(200, { activity });
    return;
  }
  if (input.action === "contact" || input.action === "contact-note") {
    const contacts = await readSetting<CrmContact[]>(
      db,
      namespace,
      contactKey,
      [],
    );
    const current = contacts.find((item) => item.id === input.id);
    if (
      input.action === "contact-note" &&
      (!current || (current.history?.length ?? 0) >= 200)
    ) {
      send(409, {
        error: "Contacto no disponible o límite de notas alcanzado.",
      });
      return;
    }
    if (contacts.length >= 500 && !current) {
      send(409, { error: "El CRM alcanzó su límite de contactos." });
      return;
    }
    const now = new Date().toISOString();
    let contact: CrmContact;
    if (input.action === "contact-note") {
      contact = {
        ...current!,
        updatedAt: now,
        history: [
          { id: randomUUID(), text: input.text, createdAt: now },
          ...(current!.history ?? []),
        ],
      };
    } else {
      const { action, ...fields } = input;
      const { projectId, ...contactFields } = fields;
      if (projectId) {
        const project = state.projects.find(
          (entry) =>
            entry.id === projectId && entry.professionalId === professionalId,
        );
        const request = state.requests.find(
          (entry) => entry.id === project?.requestId,
        );
        if (
          !request ||
          (contactFields.ownerId && contactFields.ownerId !== request.ownerId)
        ) {
          send(404, { error: "Proyecto no disponible para este contacto." });
          return;
        }
        contactFields.ownerId = request.ownerId;
      }
      if (
        contactFields.ownerId &&
        (!canLinkOwner(contactFields.ownerId) ||
          (current?.ownerId && current.ownerId !== contactFields.ownerId) ||
          contacts.some(
            (item) =>
              item.ownerId === contactFields.ownerId &&
              item.id !== contactFields.id,
          ))
      ) {
        send(409, {
          error:
            "Este cliente de Home Connect ya está vinculado o no está disponible.",
        });
        return;
      }
      contact = {
        ...current,
        ...contactFields,
        createdAt: current?.createdAt ?? current?.updatedAt ?? now,
        updatedAt: now,
      };
    }
    await writeSetting(db, namespace, contactKey, [
      contact,
      ...contacts.filter((item) => item.id !== contact.id),
    ]);
    send(200, { contact });
    return;
  }
  if (!eligible.has(input.requestId) && !quoted.has(input.requestId)) {
    send(404, { error: "Este lead ya no está disponible para tu perfil." });
    return;
  }
  const request = state.requests.find((item) => item.id === input.requestId);
  if (input.action === "visit" && request?.status === "cancelled") {
    send(409, { error: "La solicitud está cancelada." });
    return;
  }
  const record = records.find((item) => item.requestId === input.requestId) ?? {
    requestId: input.requestId,
    notes: [],
  };
  switch (input.action) {
    case "stage":
      if (quoted.has(input.requestId)) {
        send(409, {
          error: "El estado de este lead se actualiza con su cotización.",
        });
        return;
      }
      record.stage = input.stage === "new" ? undefined : input.stage;
      break;
    case "note":
      record.notes = [
        {
          id: randomUUID(),
          text: input.text,
          createdAt: new Date().toISOString(),
        },
        ...record.notes,
      ];
      break;
    case "visit": {
      const { action, requestId, ...visit } = input;
      record.visit = {
        ...record.visit,
        ...visit,
        status: "scheduled",
      };
      if (record.visit.end && record.visit.end <= visit.time)
        delete record.visit.end;
      break;
    }
    case "visit-status":
      if (!record.visit) {
        send(404, { error: "Visita no disponible." });
        return;
      }
      record.visit.status = input.status;
      break;
    case "cancel-visit":
      delete record.visit;
      break;
  }
  await writeSetting(db, namespace, key, [
    ...records.filter((item) => item.requestId !== record.requestId),
    record,
  ]);
  send(200, { record });
}
import { may } from "./security/contractor-access";
