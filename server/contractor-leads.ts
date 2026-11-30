import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Database } from "./database/database";
import type { AuthUser } from "../src/auth/types";
import type { DemoState } from "../src/domain/types";
import {
  agendaKinds,
  agendaStatuses,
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
  const records = await readSetting<LeadRecord[]>(db, namespace, key, []);
  if (method === "GET") {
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
      records: records.filter(
        (record) =>
          eligible.has(record.requestId) || quoted.has(record.requestId),
      ),
      owners,
      contacts: await readSetting<CrmContact[]>(db, namespace, contactKey, []),
      activities: (
        await readSetting<ContractorActivity[]>(db, namespace, agendaKey, [])
      ).filter(
        (activity) => !activity.requestId || canAccess(activity.requestId),
      ),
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
    let activity: ContractorActivity;
    if (input.action === "activity-status") {
      activity = { ...current!, status: input.status };
    } else {
      const { action, ...fields } = input;
      activity = { ...fields, status: current?.status ?? "scheduled" };
    }
    await writeSetting(db, namespace, agendaKey, [
      ...list.filter((item) => item.id !== activity.id),
      activity,
    ]);
    send(200, { activity });
    return;
  }
  if (input.action === "contact") {
    const { action, ...fields } = input;
    const contacts = await readSetting<CrmContact[]>(
      db,
      namespace,
      contactKey,
      [],
    );
    const contact = { ...fields, updatedAt: new Date().toISOString() };
    if (
      contacts.length >= 500 &&
      !contacts.some((item) => item.id === contact.id)
    ) {
      send(409, { error: "El CRM alcanzó su límite de contactos." });
      return;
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
