import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import { categoryName } from "../../src/data/catalog";
import {
  crmKey,
  emptyCrm,
  isClosedCrmStage,
  crmStages,
  crmChannels,
  type CrmAccount,
  type CrmEvent,
  type CrmLead,
  type CrmStore,
  type CrmWorkspace,
} from "../../src/domain/admin-crm";
import { suspendedNow } from "../../src/domain/admin-operations";
import { platformAllows } from "../../src/domain/platform-roles";
import {
  subscriptionDay,
  subscriptionState,
} from "../../src/domain/subscriptions";
import { ticketSla, type SupportTicket } from "../../src/domain/support";
import type { DemoState } from "../../src/domain/types";
import type { Database } from "../database/database";
import { readSetting } from "../seo/routes";
import type { Accounts } from "./accounts";
import { readAdminOperations } from "./admin-operations";

const id = z.string().trim().min(1).max(140);
const title = z.string().trim().min(2).max(150);
const channel = z.enum(["call", "email", "meeting", "task", "note"]);
const inputSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("profile"),
    id: id.optional(),
    name: title,
    type: z.enum(["owner", "contractor", "partner", "strategic"]),
    trade: z.string().trim().max(90),
    county: z.string().trim().max(90),
    status: z.enum(["active", "following", "risk", "inactive"]),
    origin: z.enum([
      "marketplace",
      "referral",
      "advertising",
      "direct",
      "other",
    ]),
    priority: z.enum(["high", "medium", "low"]),
    executive: id.or(z.literal("")),
  }),
  z.object({
    action: z.literal("opportunity"),
    id: id.optional(),
    accountId: id,
    title,
    stage: z.enum([
      "new",
      "contacted",
      "qualified",
      "proposal",
      "negotiation",
      "won",
      "lost",
    ]),
    leadId: id.or(z.literal("")),
    cents: z.number().int().min(0).max(100_000_000_000),
  }),
  z.object({
    action: z.literal("followup"),
    id: id.optional(),
    accountId: id,
    title,
    kind: channel,
    executive: id.or(z.literal("")),
    due: z.iso.date(),
  }),
  z.object({ action: z.literal("complete"), id, done: z.boolean() }),
  z.object({
    action: z.literal("interaction"),
    accountId: id,
    kind: channel,
    note: z.string().trim().min(3).max(1200),
  }),
]);

const visibleCrm = (store: CrmStore, demo: boolean): CrmStore => ({
  profiles: store.profiles.filter((row) => demo || !row.sample),
  opportunities: store.opportunities.filter((row) => demo || !row.sample),
  followups: store.followups.filter((row) => demo || !row.sample),
  events: store.events.filter((row) => demo || !row.sample),
});

export async function adminCrmRoute(
  method: "GET" | "POST",
  raw: unknown,
  user: AuthUser | null,
  namespace: string,
  db: Database,
  accounts: Accounts,
  state: DemoState,
  send: (code: number, body: unknown) => void,
) {
  if (
    !user ||
    user.role !== "admin" ||
    !platformAllows(user.platformAccess, "crm", method === "POST")
  ) {
    return send(user ? 403 : 401, {
      error: "Tu cuenta no tiene acceso al CRM de Superadministración.",
    });
  }
  const production = process.env.NODE_ENV === "production";
  const demo = !production && namespace === "default" && user.demo;
  const people = accounts
    .managedAccounts(namespace)
    .filter((row) => !production || !row.demo);
  const peopleById = new Map(people.map((row) => [row.id, row]));
  const professionals = new Map(
    state.professionals.map((row) => [row.id, row]),
  );
  const policy = accounts.platformRoles(namespace);
  const staff = accounts
    .platformStaff(namespace)
    .filter(
      (row) =>
        !row.invited &&
        !row.suspended &&
        (row.protected ||
          policy.roles.some(
            ({ id, active, grants }) =>
              id === row.roleId && active && grants.crm === "write",
          )),
    )
    .map(({ id, name }) => ({ id, name }));
  const requests = state.requests.filter(({ ownerId }) =>
    peopleById.has(ownerId),
  );
  const leads: CrmLead[] = requests.map(
    ({ id, ownerId, title, professionalId }) => ({
      id,
      accountId: ownerId,
      title,
      professionalId,
    }),
  );

  if (method === "GET") {
    const [stored, ops, tickets] = await Promise.all([
      readSetting(db, namespace, crmKey, emptyCrm),
      readAdminOperations(db, namespace),
      db.sql.query<{ data: SupportTicket }>(
        "SELECT data || jsonb_build_object('number','HC-' || ticket_number::text) AS data FROM support_ticket WHERE namespace=$1 AND ticket_number IS NOT NULL",
        [namespace],
      ),
    ]);
    const store = visibleCrm(stored, demo);
    const profiles = new Map(store.profiles.map((row) => [row.id, row]));
    const plans = new Map(ops.plans.map(({ id, name }) => [id, name]));
    const now = Date.now();
    const today = subscriptionDay(now);
    const subscriptions = [...ops.subscriptions].sort((a, b) =>
      b.end.localeCompare(a.end),
    );
    const accountRows: CrmAccount[] = people.map((row) => {
      const saved = profiles.get(row.id);
      const profile = row.professionalId
        ? professionals.get(row.professionalId)
        : undefined;
      const sub = row.professionalId
        ? subscriptions.find(
            (item) =>
              item.professionalId === row.professionalId &&
              ["active", "expiring"].includes(subscriptionState(item, today)),
          )
        : undefined;
      const suspended = suspendedNow(row.suspension);
      return {
        id: row.id,
        linked: true,
        name: row.name,
        type: row.role,
        professionalId: row.professionalId,
        lastAccess: row.lastAccess ?? row.registeredAt,
        plan: sub && plans.get(sub.planId),
        renewal: sub?.end,
        trade:
          saved?.trade ??
          (profile ? categoryName(profile.categoryId, "es") : ""),
        county: saved?.county ?? row.county ?? "",
        status: suspended ? "inactive" : (saved?.status ?? "active"),
        suspended,
        priority: saved?.priority ?? "medium",
        origin: saved?.origin ?? "marketplace",
        executive: saved?.executive ?? "",
        sample: saved?.sample,
      };
    });
    accountRows.push(
      ...store.profiles
        .filter(
          (row) =>
            !peopleById.has(row.id) &&
            (row.type === "partner" || row.type === "strategic"),
        )
        .map((row) => ({ ...row, linked: false })),
    );
    const accountIds = new Set(accountRows.map(({ id }) => id));
    const response: CrmWorkspace = {
      accounts: accountRows,
      staff,
      leads,
      opportunities: store.opportunities.filter(({ accountId }) =>
        accountIds.has(accountId),
      ),
      followups: store.followups.filter(({ accountId }) =>
        accountIds.has(accountId),
      ),
      events: store.events.filter(({ accountId }) => accountIds.has(accountId)),
      tickets: tickets.rows
        .filter(
          ({ data }) => accountIds.has(data.userId) && (demo || !data.sample),
        )
        .map(({ data }) => {
          const sla = ticketSla(data, now);
          return {
            accountId: data.userId,
            number: data.number,
            status: data.status,
            sla: sla.state === "late" ? "late" : sla.dueSoon ? "due" : "normal",
          };
        }),
    };
    return send(200, response);
  }

  const input = inputSchema.parse(raw);
  const at = new Date().toISOString();
  const result = await db.sql.transaction(async (tx) => {
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [namespace, crmKey, JSON.stringify(emptyCrm)],
    );
    const { rows } = await tx.query<{ data: CrmStore }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id=$2 FOR UPDATE",
      [namespace, crmKey],
    );
    const store = rows[0].data;
    const visible = visibleCrm(store, demo);
    const findAccount = (id: string) =>
      peopleById.get(id) ??
      visible.profiles.find(
        (row) =>
          row.id === id && (row.type === "partner" || row.type === "strategic"),
      );
    if (
      "executive" in input &&
      input.executive &&
      !staff.some(({ id }) => id === input.executive)
    )
      return {
        status: 409,
        error: "El ejecutivo debe tener acceso operativo al CRM.",
      };
    const audit = (
      accountId: string,
      kind: CrmEvent["kind"],
      description: string,
      sample?: boolean,
      stage?: CrmEvent["stage"],
    ) =>
      store.events.unshift({
        id: randomUUID(),
        at,
        accountId,
        actor: user.name,
        kind,
        description,
        sample,
        stage,
      });
    let accountId = "accountId" in input ? input.accountId : "";
    if (accountId && !findAccount(accountId))
      return { status: 404, error: "Cuenta no disponible." };
    if (input.action === "profile") {
      const { action, ...values } = input;
      const previous = visible.profiles.find(({ id }) => id === input.id);
      const current = input.id ? findAccount(input.id) : undefined;
      if (input.id && !current)
        return { status: 404, error: "Cuenta no disponible." };
      const linked = input.id ? peopleById.get(input.id) : undefined;
      if (!linked && !["partner", "strategic"].includes(input.type))
        return {
          status: 409,
          error:
            "Selecciona un usuario o contratista registrado, o crea una cuenta externa.",
        };
      accountId = input.id ?? randomUUID();
      const row = {
        ...values,
        id: accountId,
        name: linked?.name ?? input.name,
        type: linked?.role ?? input.type,
        sample: previous?.sample,
      };
      if (previous) store.profiles[store.profiles.indexOf(previous)] = row;
      else store.profiles.push(row);
      audit(
        accountId,
        "account",
        input.id
          ? "Ficha comercial actualizada"
          : "Cuenta comercial registrada",
        row.sample,
      );
    } else if (input.action === "opportunity") {
      const previous = visible.opportunities.find(({ id }) => id === input.id);
      if (input.id && (!previous || previous.accountId !== accountId))
        return { status: 404, error: "Oportunidad no disponible." };
      const account = peopleById.get(accountId);
      if (
        input.leadId &&
        !leads.some(
          (row) =>
            row.id === input.leadId &&
            (row.accountId === accountId ||
              (account?.professionalId &&
                row.professionalId === account.professionalId)),
        )
      )
        return {
          status: 409,
          error: "La solicitud no pertenece a esta cuenta.",
        };
      const { action, ...values } = input;
      const row = {
        ...values,
        id: input.id ?? randomUUID(),
        at: previous?.at ?? at,
        closedAt: isClosedCrmStage(input.stage)
          ? previous?.stage === input.stage && previous.closedAt
            ? previous.closedAt
            : at
          : undefined,
        sample: previous?.sample,
      };
      if (previous)
        store.opportunities[store.opportunities.indexOf(previous)] = row;
      else store.opportunities.unshift(row);
      audit(
        accountId,
        "opportunity",
        row.title + " · " + crmStages[row.stage],
        row.sample,
        previous?.stage !== row.stage ? row.stage : undefined,
      );
    } else if (input.action === "followup") {
      const previous = visible.followups.find(({ id }) => id === input.id);
      if (input.id && (!previous || previous.accountId !== accountId))
        return { status: 404, error: "Seguimiento no disponible." };
      const { action, ...values } = input;
      const row = {
        ...values,
        id: input.id ?? randomUUID(),
        done: previous?.done ?? false,
        sample: previous?.sample,
      };
      if (previous) store.followups[store.followups.indexOf(previous)] = row;
      else store.followups.unshift(row);
      audit(
        accountId,
        "followup",
        (previous ? "Reprogramación" : "Programación") +
          " · " +
          row.title +
          " · " +
          row.due,
        row.sample,
      );
    } else if (input.action === "complete") {
      const row = visible.followups.find(({ id }) => id === input.id);
      if (!row || !findAccount(row.accountId))
        return { status: 404, error: "Seguimiento no disponible." };
      accountId = row.accountId;
      if (row.done === input.done) return { status: 200, accountId };
      row.done = input.done;
      audit(
        accountId,
        "followup",
        (row.done ? "Completado" : "Reabierto") + " · " + row.title,
        row.sample,
      );
    } else {
      audit(
        accountId,
        "interaction",
        crmChannels[input.kind] + " · " + input.note,
      );
    }
    await tx.query(
      "UPDATE ir_config_parameter SET data=$3 WHERE namespace=$1 AND id=$2",
      [namespace, crmKey, JSON.stringify(store)],
    );
    return { status: 200, accountId };
  });
  send(
    result.status,
    result.status === 200
      ? { ok: true, accountId: result.accountId }
      : { error: result.error },
  );
}
