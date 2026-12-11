import { randomUUID } from "node:crypto";
import {
  operationTerritory,
  territoryCommands,
  updateTerritory,
} from "./coverage-network";
import { resolveTerritory, zipIsActive } from "../../src/domain/coverage-network";
import { adDetails, adMeasurement, adStatus } from "../../src/domain/advertising";
import { defaultLeadRules, distributable, distributeLead, leadQualification, leadRulesSchema, recordLeadEvent, supportsLead } from "../../src/domain/lead-distribution";
import { automaticLead } from "./lead-distribution";
import { platformAllows, platformModules, type PlatformModule } from "../../src/domain/platform-roles";
import { adminAccents, adminTimeZones, configurationChanges, defaultPlatformConfiguration } from "../../src/domain/platform-configuration";
import { registryKey } from "../../src/domain/integrations";
import { sampleId } from "../database/sample-scenario";
import { platformOperationAllowed } from "../security/platform-access";
import type { Transaction } from "@electric-sql/pglite";
import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import {
  services,
  categoryAvailable,
  serviceAvailable,
} from "../../src/data/catalog";
import { registrationCounties } from "../../src/data/us-areas";
import {
  emptyAdminOperations,
  reportKinds,
  reportSeverities,
  suspendedNow,
  type AdminOperations,
  type AdminSnapshot,
  type ReviewReport,
} from "../../src/domain/admin-operations";
import { cityLocation } from "../../src/domain/geography";
import { isMarketplaceProfessional, isUsProfessional, cityById } from "../../src/domain/us-area";
import {
  normalize,
  type DemoState,
  type Professional,
} from "../../src/domain/types";
import type { Accounts } from "../auth/accounts";
import type { Database } from "../database/database";
import { readSetting } from "../seo/routes";
import { safeUrl } from "../local-seo/management";
import { invoiceAmounts } from "../../src/domain/saas-billing";
import { billingCommands, methodSchema, updateSaasBilling } from "./saas-billing";
import { planDetails, priceForPlan } from "../../src/domain/subscriptions";

type Report = ReviewReport & { reporter: string };
type Send = (status: number, body: unknown) => void;
const key = "admin:operations";
export const readAdminOperations = (db: Database, namespace: string) =>
  readSetting(db, namespace, key, emptyAdminOperations);
const reportsKey = "admin:review-reports";
const text = z.string().trim().min(1).max(200);
const name = z.string().trim().min(2).max(110);
const optionalId = z.uuid().optional();
const cents = z.number().int().min(0).max(100_000_000);
const password = z.string().min(1).max(128);
const code = z.string().trim().min(1).max(48);
const county = z.enum(registrationCounties);
const reportDetails = {
  kind: z.enum(Object.keys(reportKinds) as (keyof typeof reportKinds)[]),
  severity: z.enum(Object.keys(reportSeverities) as (keyof typeof reportSeverities)[]),
  evidenceUrl: safeUrl,
};
const reportNote = z.string().trim().min(8).max(500);
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("invite"),
    name,
    email: z.email().max(160),
    role: z.enum(["owner", "contractor"]),
    county,
    categoryId: text.optional(),
    cityId: text.optional(),
  }),
  z.object({
    action: z.literal("edit-account"),
    id: text,
    name,
    phone: z.string().trim().max(32).optional(),
    area: z.string().trim().max(160).optional(),
  }),
  z.object({
    action: z.literal("suspend"),
    id: text,
    reason: z.string().trim().min(8).max(500),
    until: z.iso.date().optional(),
  }),
  z.object({ action: z.literal("resume"), id: text }),
  z.object({
    action: z.literal("edit-contractor-profile"),
    professionalId: text,
    name,
  }),
  z.object({ action: z.literal("resend"), id: text }),
  z.object({ action: z.literal("invitation-link"), id: text }),
  z.object({
    action: z.literal("assign-lead"),
    id: text,
    professionalId: z.string().max(120),
  }),
  z.object({ action: z.literal("auto-assign-lead"), id: text }),
  z.object({
    action: z.literal("qualify-lead"), id: text,
    qualification: leadQualification,
    note: z.string().trim().min(5).max(500),
  }),
  z.object({ action: z.literal("lead-rules"), rules: leadRulesSchema }),
  z.object({
    action: z.literal("plan"),
    id: optionalId,
    name,
    description: z.string().trim().max(450),
    cents,
    vip: z.boolean(),
    active: z.boolean(),
    ...planDetails,
  }),
  z.object({ action: z.literal("delete-plan"), id: z.uuid() }),
  z.object({
    action: z.literal("subscription"),
    id: z.uuid().optional(),
    professionalId: text,
    planId: z.uuid(),
    start: z.iso.date(),
    end: z.iso.date(),
    renewedFrom: optionalId,
  }),
  z.object({ action: z.literal("end-subscription"), id: z.uuid() }),
  z.object({
    action: z.literal("set-subscription-status"), id: z.uuid(),
    status: z.enum(["suspended", "active"]),
    note: z.string().trim().min(5).max(500),
  }),
  z.object({
    action: z.literal("payment"),
    professionalId: text,
    kind: z.enum(["subscription", "advertising"]),
    cents: cents.min(1),
    reference: text,
    date: z.iso.date(),
    invoiceId: optionalId,
    method: methodSchema.optional(),
  }),
  ...billingCommands,
  z.object({
    action: z.literal("ad"),
    id: optionalId,
    professionalId: text,
    title: name,
    start: z.iso.date(),
    end: z.iso.date(),
    active: z.boolean(),
    ...adDetails,
  }),
  z.object({ action: z.literal("ad-measurement"), id: z.uuid(), measurement: adMeasurement }),
  z.object({ action: z.literal("ad-status"), id: z.uuid(), status: z.enum(["active", "paused", "archived"]) }),
  ...territoryCommands,
  z.object({
    action: z.literal("create-report"),
    professionalId: text,
    reviewId: optionalId,
    reason: reportNote,
    ...reportDetails,
  }),
  z.object({
    action: z.literal("triage-report"),
    id: z.uuid(),
    status: z.enum(["open", "in_review", "escalated", "resolved"]),
    note: reportNote,
    ...reportDetails,
  }),
  z.object({
    action: z.literal("resolve-report"),
    id: z.uuid(),
    resolution: z.string().trim().min(8).max(500),
  }),
  z.object({
    action: z.literal("platform-settings"),
    vipMinutes: z.number().int().min(0).max(1440),
  }),
  z.object({
    action: z.literal("configure-platform"),
    revision: z.string().uuid().nullable(),
    configuration: z.object({
      name: z.string().trim().min(2).max(55),
      language: z.enum(["es", "en"]),
      timeZone: z.enum(Object.keys(adminTimeZones) as [keyof typeof adminTimeZones]),
      accent: z.enum(Object.keys(adminAccents) as [keyof typeof adminAccents]),
      notifications: z.object({ verification: z.boolean(), support: z.boolean(), google: z.boolean() }),
      maintenance: z.string().trim().max(300),
    }),
  }),
  z.object({ action: z.literal("begin-mfa"), password }),
  z.object({
    action: z.literal("enable-mfa"),
    code: z.string().regex(/^\d{6}$/),
  }),
  z.object({ action: z.literal("disable-mfa"), password, code }),
  z.object({
    action: z.literal("password"),
    password,
    next: z
      .string()
      .min(8)
      .max(128)
      .regex(/^(?=.*[A-Za-z])(?=.*\d).+$/),
    code: code.optional(),
  }),
  z.object({ action: z.literal("revoke") }),
]);
async function saveConfig(
  tx: Pick<Transaction, "query">,
  namespace: string,
  id: string,
  data: unknown,
) {
  await tx.query(
    "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT(namespace,id) DO UPDATE SET data=excluded.data",
    [namespace, id, JSON.stringify(data)],
  );
}
export const adminToday = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(
    new Date(),
  );
const securityOps = new Set([
  "begin-mfa",
  "enable-mfa",
  "disable-mfa",
  "password",
  "revoke",
]);

export async function adminOperationsRoute(
  method: "GET" | "POST",
  body: unknown,
  user: AuthUser | null,
  token: string,
  namespace: string,
  db: Database,
  accounts: Accounts,
  state: DemoState,
  send: Send,
  publish: (state: DemoState) => void,
) {
  if (user?.role !== "admin") {
    send(user ? 403 : 401, {
      error: "Acceso de superadministración requerido.",
    });
    return;
  }
  const read = () => readAdminOperations(db, namespace);
  if (method === "GET") {
    const [operations, tickets, issues, closed, reports, reviews] =
      await Promise.all([
        read(),
        db.sql.query<{
          data: {
            userId: string;
            status: string;
            createdAt: string;
            topicId?: string;
            subject?: string;
            message?: string;
          };
          number: string;
        }>(
          "SELECT data, 'HC-' || ticket_number::text AS number FROM support_ticket WHERE namespace=$1 AND ticket_number IS NOT NULL ORDER BY data->>'createdAt' DESC",
          [namespace],
        ),
        db.sql.query<{
          account_id: string;
          issue: AdminSnapshot["googleAlerts"][number]["issue"];
          checked_at?: string;
        }>(
          "SELECT id AS account_id, data->>'issue' AS issue, data->>'checkedAt' AS checked_at FROM google_business_connection WHERE namespace=$1 AND data->>'issue' IN ('authorization','location','maps')",
          [namespace],
        ),
        db.sql.query<{ count: number }>(
          "SELECT count(*)::int AS count FROM closed_account WHERE namespace=$1",
          [namespace],
        ),
        readSetting<Report[]>(db, namespace, reportsKey, []),
        db.sql.query<AdminSnapshot["ownerReviews"][number]>(
          `SELECT id, data->>'ownerId' AS "ownerId", data->>'professionalId' AS "professionalId",
                data->>'projectId' AS "projectId",
                (data->>'rating')::int AS rating, data->>'status' AS status,
                data->>'createdAt' AS "createdAt"
         FROM rating_rating
         WHERE namespace=$1 AND data->>'ownerId' IS NOT NULL`,
          [namespace],
        ),
      ]);
    const snapshot: AdminSnapshot = {
      ...operations,
      checkedAt: new Date().toISOString(),
      sampleWorkspace: user.demo && namespace === "default" && process.env.NODE_ENV !== "production",
      accounts: accounts.managedAccounts(namespace),
      ownerReviews: reviews.rows,
      googleIssues: issues.rows.length,
      googleAlerts: issues.rows.map(({ account_id, issue, checked_at }) => ({
        accountId: account_id,
        issue,
        checkedAt: checked_at,
      })),
      closedCount: closed.rows[0].count,
      localInvites: accounts.email.local,
      tickets: tickets.rows.map(({ number, data }) => ({
        number,
        userId: data.userId,
        status: data.status,
        createdAt: data.createdAt,
        category: data.topicId ?? "",
        log: data.subject || data.message || "",
      })),
      reports: reports.map(({ reporter, ...row }) => ({
        ...row,
        reporterId: reporter,
      })),
      security: await accounts.contractorSecurity(namespace, user.id, token),
    };
    if (platformAllows(user.platformAccess, "saas"))
      snapshot.billingSubscriptions = operations.subscriptions.map(({ planId, agreedCents: _price, history: _history, discount: _discount, ...row }) => ({
        ...row, planName: operations.plans.find(({ id }) => id === planId)?.name ?? "Plan sin ficha",
      }));
    else snapshot.saasBilling = undefined;
    if (platformAllows(user.platformAccess, "plans"))
      snapshot.subscriptionRevenue = operations.payments.filter(({ kind }) => kind === "subscription")
        .map(({ professionalId, date, cents }) => ({ professionalId, date, cents }));
    if (platformAllows(user.platformAccess, "leads")) {
      const projectRequests = new Map(state.projects.map(({ id, requestId }) => [id, requestId]));
      snapshot.leadClients = Object.fromEntries(state.requests.flatMap((row) => {
        const name = accounts.ownerName(namespace, row.ownerId);
        return name ? [[row.id, name]] : [];
      }));
      snapshot.leadRatings = reviews.rows.flatMap(({ projectId, status, rating }) => {
        const requestId = projectRequests.get(projectId);
        return status === "published" && requestId ? [{ requestId, rating }] : [];
      });
    } else snapshot.leadRules = undefined;
    if (user.platformAccess) {
      const access = user.platformAccess;
      const profiles = platformAllows(access, "profiles");
      const users = platformAllows(access, "users");
      const reviews = platformAllows(access, "reviews");
      const plans = profiles || platformAllows(access, "plans");
      snapshot.accounts = snapshot.accounts.filter((account) =>
        account.role === "owner" ? users : profiles,
      );
      snapshot.ownerReviews = reviews ? snapshot.ownerReviews : [];
      snapshot.reports = reviews ? snapshot.reports : [];
      snapshot.tickets = platformAllows(access, "support")
        ? snapshot.tickets
        : [];
      snapshot.plans = plans ? snapshot.plans : [];
      snapshot.subscriptions = plans ? snapshot.subscriptions : [];
      snapshot.payments = platformAllows(access, "saas")
        ? snapshot.payments
        : [];
      snapshot.ads = platformAllows(access, "advertising") ? snapshot.ads : [];
      snapshot.zips =
        platformAllows(access, "coverage") || platformAllows(access, "leads")
          ? snapshot.zips
          : [];
      if (
        !platformAllows(access, "coverage") &&
        !platformAllows(access, "leads")
      )
        snapshot.coverage = undefined;
      const seo = profiles || platformAllows(access, "local-seo");
      snapshot.googleAlerts = seo ? snapshot.googleAlerts : [];
      snapshot.googleIssues = seo ? snapshot.googleIssues : 0;
      snapshot.events = [];
      snapshot.closedCount = 0;
      snapshot.vipMinutes = undefined;
      snapshot.configuration = undefined;
      snapshot.configurationHistory = undefined;
    } else {
      const inventory = await db.sql.query<{ count: number }>(
        `SELECT count(*)::int AS count
           FROM ir_config_parameter AS setting
           CROSS JOIN LATERAL jsonb_array_elements(setting.data->'connections') AS connection
           WHERE setting.namespace=$1 AND setting.id=$2 AND connection->>'enabled'='true'
             AND ($3::boolean OR connection->>'demo' IS DISTINCT FROM 'true')`,
        [namespace, registryKey, snapshot.sampleWorkspace],
      );
      const staff = accounts.platformStaff(namespace).filter((item) => !item.suspended && !item.invited);
      const roleCounts = accounts.platformExternalCounts(namespace);
      const sampleRole = sampleId(110);
      snapshot.configurationHistory = (snapshot.configurationHistory ?? []).filter(({ sample }) => !sample || snapshot.sampleWorkspace);
      snapshot.configurationSummary = {
        integrations: inventory.rows[0].count,
        origin: process.env.PUBLIC_SITE_URL || process.env.SERVINEXO_WEB_ORIGIN || "http://127.0.0.1:5175",
        environment: process.env.NODE_ENV === "production" ? "production" : "development",
        roles: [
          { name: "Superadministrador", accounts: staff.filter((item) => item.protected).length, scope: "Operación de la plataforma" },
          ...accounts.platformRoles(namespace).roles.filter(({ id }) => snapshot.sampleWorkspace || id !== sampleRole).map((role) => ({
            name: role.name, accounts: staff.filter((item) => item.roleId === role.id).length,
            scope: role.active ? Object.keys(role.grants).map((key) => platformModules[key as PlatformModule]).join(", ") || "Sin módulos asignados" : "Rol inactivo",
            sample: role.id === sampleRole,
          })),
          { name: "Contratista", accounts: roleCounts.contractor + roleCounts.team, scope: "Gestión del negocio y proyectos" },
          { name: "Usuario final", accounts: roleCounts.owner, scope: "Solicitudes, proyectos y reseñas propias" },
        ],
      };
    }
    send(200, snapshot);
    return;
  }
  const parsed = input.safeParse(body);
  if (!parsed.success) {
    send(400, {
      error: "Revisa los campos, importes y fechas de la operación.",
    });
    return;
  }
  const action = parsed.data;
  if (
    !securityOps.has(action.action) &&
    !platformOperationAllowed(user, action, () =>
      accounts.managedAccounts(namespace),
    )
  ) {
    send(403, { error: "Tu rol no tiene permiso para esta operación." });
    return;
  }
  if (
    !securityOps.has(action.action) &&
    process.env.NODE_ENV === "production" &&
    !user.mfaEnabled
  ) {
    send(403, {
      error:
        "Activa MFA desde Seguridad para realizar cambios administrativos.",
    });
    return;
  }
  try {
    if (action.action === "begin-mfa") {
      send(200, accounts.beginMfa(namespace, user.id, token, action.password));
      return;
    }
    if (action.action === "enable-mfa") {
      const result = await accounts.enableMfa(
        namespace,
        user.id,
        token,
        action.code,
      );
      publish(state);
      send(200, result);
      return;
    }
    if (action.action === "disable-mfa") {
      const result = await accounts.disableMfa(
        namespace,
        user.id,
        token,
        action.password,
        action.code,
      );
      publish(state);
      send(200, result);
      return;
    }
    if (action.action === "password") {
      const result = await accounts.changeContractorPassword(
        namespace,
        user.id,
        token,
        action.password,
        action.next,
        action.code ?? "",
      );
      publish(state);
      send(200, result);
      return;
    }
    if (action.action === "revoke") {
      const result = await accounts.contractorSecurity(
        namespace,
        user.id,
        token,
        true,
      );
      publish(state);
      send(200, result);
      return;
    }
    const current: AdminOperations = structuredClone(await read());
    const now = new Date().toISOString(),
      today = adminToday();
    let next = state;
    let detail = "";
    let result: { delivery?: string; link?: string } = {};
    let persisted = false;
    const commit = async (
      save?: (tx: Transaction) => Promise<void>,
      accountId?: string,
    ) => {
      const subjectId =
        accountId ||
        ("professionalId" in action && action.professionalId) ||
        ("id" in action ? action.id : undefined);
      current.events = [
        {
          id: randomUUID(),
          action: action.action,
          at: now,
          actor: user.name,
          detail,
          subjectId,
        },
        ...current.events,
      ].slice(0, 1500);
      if (next === state)
        await db.sql.transaction(async (tx) => {
          await save?.(tx);
          await saveConfig(tx, namespace, key, current);
        });
      else
        await db.saveState(namespace, next, async (tx) => {
          await save?.(tx);
          await saveConfig(tx, namespace, key, current);
        });
      if (next !== state && !save) publish(next);
      persisted = true;
    };
    const person = (id: string) => {
      const found = state.professionals.find((item) => item.id === id);
      if (!found) throw Error("El contratista no está disponible.");
      return found;
    };
    const account = (id: string) => {
      const found = accounts
        .managedAccounts(namespace)
        .find((item) => item.id === id);
      if (!found) throw Error("La cuenta no está disponible.");
      return found;
    };
    if (action.action === "invite") {
      let professionalId: string | undefined;
      if (action.role === "contractor") {
        const city = cityById.get(action.cityId ?? "");
        if (
          !city ||
          city[4] !== action.county ||
          !action.categoryId ||
          !categoryAvailable(action.categoryId, action.county)
        )
          throw Error("Selecciona una ciudad del condado y un oficio.");
        professionalId = "pro-" + randomUUID();
        const profile: Professional = {
          id: professionalId,
          name: action.name,
          fur: "HC-" + professionalId.slice(4, 12).toUpperCase(),
          categoryId: action.categoryId!,
          serviceIds: services
            .filter(
              (item) =>
                item.categoryId === action.categoryId &&
                serviceAvailable(item.id, action.county),
            )
            .map((item) => item.id),
          city: city[1],
          region: "Georgia",
          country: "United States",
          location: cityLocation(city[1], "Georgia", "United States"),
          coverage: [city[1]],
          years: 0,
          rating: 0,
          img: "/images/professional-1.jpg",
          bio: {
            es: "Ficha profesional en preparación.",
            en: "Professional listing in preparation.",
          },
          publication: "draft",
          credentials: [],
          portfolio: [],
        };
        next = { ...state, professionals: [...state.professionals, profile] };
      }
      detail = action.name;
      result.delivery = await accounts.inviteAdministrativeAccount(
        namespace,
        action,
        professionalId,
        commit,
      );
      if (next !== state) publish(next);
    } else if (
      action.action === "invitation-link" ||
      action.action === "resend"
    ) {
      detail = account(action.id).name;
      if (action.action === "invitation-link")
        result.link = await accounts.administrativeInvitation(
          namespace,
          action.id,
        );
      else
        result.delivery = await accounts.resendAdministrativeInvitation(
          namespace,
          action.id,
        );
    } else if (
      action.action === "suspend" ||
      action.action === "resume" ||
      action.action === "edit-account"
    ) {
      const member = account(action.id);
      detail = member.name;
      if (action.action === "edit-account") {
        detail += " → " + action.name;
        await accounts.saveAdministrativeAccount(
          namespace,
          member.id,
          {
            name: action.name,
            contact:
              member.role === "owner" &&
              (action.phone !== undefined || action.area !== undefined)
                ? {
                    phone: action.phone ?? member.phone,
                    area: action.area ?? member.area,
                  }
                : undefined,
          },
          commit,
        );
      } else {
        if (
          action.action === "suspend" &&
          action.until &&
          action.until <= today
        )
          throw Error("Elige una fecha de reactivación posterior a hoy.");
        const suspension =
          action.action === "suspend"
            ? {
                reason: action.reason,
                at: now,
                ...(action.until
                  ? { until: action.until + "T23:59:59.999Z" }
                  : {}),
              }
            : undefined;
        if (suspension) detail += " · " + suspension.reason;
        if (member.professionalId && !member.team)
          next = {
            ...state,
            professionals: state.professionals.map((record) =>
              record.id === member.professionalId
                ? { ...record, suspension }
                : record,
            ),
          };
        await accounts.saveAdministrativeAccount(
          namespace,
          member.id,
          { suspension },
          commit,
        );
      }
      publish(next);
    } else if (action.action === "edit-contractor-profile") {
      const existing = person(action.professionalId);
      detail = existing.name + " → " + action.name;
      next = {
        ...state,
        professionals: state.professionals.map((item) =>
          item.id === existing.id ? { ...item, name: action.name } : item,
        ),
      };
    } else if (action.action === "lead-rules") {
      if (action.rules.pausedIds.some((id) => !state.professionals.some((row) => row.id === id)))
        throw Error("Hay contratistas que ya no están disponibles.");
      current.leadRules = { ...action.rules, pausedIds: [...new Set(action.rules.pausedIds)] };
      detail = action.rules.mode === "automatic" ? "Asignación automática habilitada" : "Asignación manual";
    } else if (action.action === "qualify-lead") {
      const request = state.requests.find((item) => item.id === action.id);
      if (!request || request.status !== "open" ||
        (action.qualification === "unqualified" && !distributable(request, state.proposals)))
        throw Error("Solo puedes retirar de distribución solicitudes abiertas sin propuestas.");
      const changed = recordLeadEvent(request, {
        kind: action.qualification, at: now, actor: user.name, note: action.note,
      }, action.qualification);
      next = { ...state, requests: state.requests.map((row) => row.id === request.id ? changed : row) };
      detail = request.title + " · " + action.note;
    } else if (action.action === "assign-lead" || action.action === "auto-assign-lead") {
      const request = state.requests.find((item) => item.id === action.id);
      if (!request || request.lead?.qualification === "unqualified" || !distributable(request, state.proposals))
        throw Error("Solo puedes distribuir solicitudes abiertas, calificadas o pendientes, sin propuestas.");
      const territory = operationTerritory(current);
      let changed;
      if (action.action === "auto-assign-lead") {
        changed = await automaticLead(db, namespace, state, request, territory, current.leadRules ?? defaultLeadRules, now, user.name);
        if (!changed) throw Error("La solicitud ya está asignada o no tiene contratistas disponibles para las reglas vigentes.");
      } else {
        const id = action.professionalId || undefined;
        if (id && !supportsLead(person(id), request, territory))
          throw Error("Elige una ficha publicada con el oficio y la cobertura solicitados.");
        changed = distributeLead(request, id, territory, now, user.name);
      }
      detail = request.title + " → " + (changed.professionalId ? person(changed.professionalId).name : "Distribución general");
      next = { ...state, requests: state.requests.map((row) => row.id === request.id ? changed : row) };
    } else if (action.action === "plan") {
      const existing = current.plans.find(({ id }) => id === action.id);
      if (action.id && !existing)
        throw Error("El plan no está disponible.");
      const { action: _type, ...fields } = action;
      const row = { ...existing, ...fields, id: action.id ?? randomUUID() };
      current.plans = [
        ...current.plans.filter((item) => item.id !== row.id),
        row,
      ];
      detail = row.name;
    } else if (action.action === "delete-plan") {
      const plan = current.plans.find(({ id }) => id === action.id);
      if (!plan || current.subscriptions.some(({ planId }) => planId === action.id))
        throw Error("Solo puedes eliminar planes sin suscripciones registradas. Desactiva el plan para conservar su historial.");
      current.plans = current.plans.filter(({ id }) => id !== action.id);
      detail = plan.name;
    } else if (action.action === "subscription") {
      const chosen = person(action.professionalId);
      const existing = current.subscriptions.find(
        (row) => row.id === action.id,
      );
      const previous = current.subscriptions.find(({ id }) => id === action.renewedFrom);
      if (action.renewedFrom && (
        action.id || !previous || previous.professionalId !== chosen.id || previous.cancelledAt ||
        previous.start > today || action.start <= previous.end || action.start < today ||
        current.subscriptions.some((row) => row.renewedFrom === previous.id && !row.cancelledAt)
      )) throw Error("La renovación requiere un período posterior y una suscripción iniciada sin otra renovación vigente.");
      if (
        action.id &&
        (!existing ||
          existing.professionalId !== chosen.id ||
          existing.cancelledAt ||
          existing.end < today)
      )
        throw Error("Suscripción no disponible para editar.");
      const plan = current.plans.find((row) =>
        row.id === action.planId && (row.active || row.id === existing?.planId));
      if (action.start > action.end || !plan)
        throw Error("Elige un plan activo y un período válido.");
      const priorPeriod = existing?.renewedFrom && current.subscriptions.find(({ id }) => id === existing.renewedFrom);
      if (priorPeriod && action.start <= priorPeriod.end)
        throw Error("La renovación debe empezar después del período anterior.");
      if (
        current.subscriptions.some(
          (item) =>
            item.professionalId === chosen.id &&
            item.id !== action.id &&
            !item.cancelledAt &&
            item.start <= action.end &&
            action.start <= item.end,
        )
      )
        throw Error("Ya existe una suscripción en esas fechas.");
      const { action: _type, id, renewedFrom, ...fields } = action;
      const quote = priceForPlan(plan, action.start);
      const event = { at: now, actor: user.name };
      if (existing) {
        if (existing.planId !== fields.planId)
          Object.assign(existing, { agreedCents: quote.cents, discount: quote.discount });
        Object.assign(existing, fields, { history: [{ ...event, action: "edited", note: plan.name }, ...(existing.history ?? [])] });
      } else {
        current.subscriptions.push({
          ...fields, id: randomUUID(), createdAt: now, renewedFrom, agreedCents: quote.cents, discount: quote.discount,
          history: [{ ...event, action: previous ? "renewed" : "assigned", note: plan.name }],
        });
      }
      detail = chosen.name + (previous ? " · Renovación" : "") + " · " + plan.name;
    } else if (action.action === "set-subscription-status") {
      const row = current.subscriptions.find(({ id }) => id === action.id);
      const suspend = action.status === "suspended";
      if (!row || row.cancelledAt || row.end < today || Boolean(row.suspendedAt) === suspend)
        throw Error("La suscripción no admite ese cambio de estado.");
      row.suspendedAt = suspend ? now : undefined;
      row.history = [{ action: suspend ? "suspended" : "resumed", at: now, actor: user.name, note: action.note }, ...(row.history ?? [])];
      detail = row.professionalId + " · " + action.note;
    } else if (action.action === "end-subscription") {
      const previous = current.subscriptions.find(
        (item) => item.id === action.id,
      );
      if (!previous || previous.cancelledAt || previous.end < today)
        throw Error("Suscripción no disponible.");
      previous.cancelledAt = now;
      previous.history = [{ action: "cancelled", at: now, actor: user.name }, ...(previous.history ?? [])];
      detail = person(previous.professionalId).name;
    } else if (
      action.action === "saas-policy" || action.action === "saas-issue" ||
      action.action === "saas-issue-subscriptions" || action.action === "saas-credit"
    ) {
      if (action.action === "saas-issue") person(action.professionalId);
      detail = updateSaasBilling(current, action, today, user.name);
    } else if (action.action === "payment") {
      detail = person(action.professionalId).name + " · " + action.reference;
      if (
        action.date > today ||
        current.payments.some(
          (item) => normalize(item.reference) === normalize(action.reference),
        )
      )
        throw Error("Indica una fecha válida y una referencia de pago nueva.");
      if (action.invoiceId) {
        const invoice = current.saasBilling?.invoices.find(({ id }) => id === action.invoiceId);
        if (!invoice || invoice.professionalId !== action.professionalId || invoice.kind !== action.kind ||
          action.date < invoice.issuedOn || action.cents > invoiceAmounts(invoice, current.payments, current.saasBilling?.credits ?? []).balance)
          throw Error("Revisa la factura, la fecha del cobro y el saldo disponible.");
      }
      const { action: _type, ...fields } = action;
      current.payments.push({ ...fields, id: randomUUID() });
    } else if (action.action === "ad") {
      const chosen = person(action.professionalId);
      if (action.start > action.end)
        throw Error("Revisa las fechas de la campaña.");
      if (
        action.active &&
        (chosen.publication !== "published" || !isUsProfessional(chosen))
      )
        throw Error("Publica primero la ficha del contratista.");
      const existing = current.ads.find((item) => item.id === action.id);
      if (action.id && (!existing || existing.archivedAt))
        throw Error("Campaña no disponible.");
      if (existing?.measurements?.some((row) => row.date < action.start || row.date > action.end))
        throw Error("Las nuevas fechas deben abarcar las mediciones registradas.");
      if (existing?.measurements?.length && existing.professionalId !== action.professionalId)
        throw Error("Una campaña con mediciones conserva el contratista de origen.");
      const { action: _type, ...fields } = action;
      const row = { ...existing, ...fields, id: action.id ?? randomUUID(), updatedAt: now };
      const territory = operationTerritory(current);
      if (row.zone && !territory.zones.some((zone) => zone.id === row.zone && zone.status === "active"))
        throw Error("Selecciona una zona activa del ecosistema.");
      const zip = row.zip && territory.zips.find((entry) => entry.zip === row.zip);
      if (row.zip && (!zip || !zipIsActive(zip, territory) ||
        (row.zone && territory.cities.find(({ id }) => id === zip.cityId)?.zoneId !== row.zone)))
        throw Error("Selecciona un ZIP activo de la zona indicada.");
      current.ads = [...current.ads.filter((item) => item.id !== row.id), row];
      detail = row.title;
    } else if (action.action === "ad-status" || action.action === "ad-measurement") {
      const ad = current.ads.find(({ id }) => id === action.id);
      if (!ad || ad.archivedAt) throw Error("Campaña no disponible.");
      if (action.action === "ad-status") {
        if (action.status === "active") {
          const chosen = person(ad.professionalId);
          if (chosen.publication !== "published" || !isUsProfessional(chosen) || ad.end < today)
            throw Error("Revisa la vigencia de la campaña y la publicación de la ficha.");
        }
        ad.active = action.status === "active";
        if (action.status === "archived") ad.archivedAt = now;
        detail = ad.title + " · " + action.status;
      } else {
        const { measurement } = action;
        if (measurement.date < ad.start || measurement.date > ad.end || measurement.date > today)
          throw Error("Indica un día transcurrido dentro de la vigencia de la campaña.");
        ad.measurements = [...(ad.measurements ?? []).filter(({ date }) => date !== measurement.date), measurement];
        detail = ad.title + " · Medición del " + measurement.date;
      }
      ad.updatedAt = now;
    } else if (
      action.action === "zip" ||
      action.action === "zip-import" ||
      action.action === "coverage-zone" ||
      action.action === "coverage-zone-delete" ||
      action.action === "coverage-city" ||
      action.action === "coverage-assign"
    ) {
      const changed = updateTerritory(action, current, state, now);
      next = { ...state, territory: changed.territory };
      detail = changed.detail;
    } else if (action.action === "platform-settings") {
      current.vipMinutes = action.vipMinutes;
      detail = "Anticipación VIP: " + action.vipMinutes + " min";
    } else if (action.action === "configure-platform") {
      const history = current.configurationHistory ?? [];
      const latest = history.find((item) => !item.sample)?.id ?? null;
      if (latest !== action.revision) throw Error("La configuración cambió mientras editabas. Actualiza los valores y vuelve a guardar.");
      const changes = configurationChanges(current.configuration ?? defaultPlatformConfiguration, action.configuration);
      if (!changes.length) {
        send(200, { ok: true });
        return;
      }
      current.configuration = action.configuration;
      current.configurationHistory = [{ id: randomUUID(), at: now, actor: user.name, changes }, ...history].slice(0, 100);
      detail = changes.join(" · ");
    } else if (
      action.action === "create-report" ||
      action.action === "triage-report" ||
      action.action === "resolve-report"
    ) {
      const reports = await readSetting<Report[]>(
        db,
        namespace,
        reportsKey,
        [],
      );
      let updated: Report;
      if (action.action === "create-report") {
        if (!state.professionals.some(({ id }) => id === action.professionalId))
          throw Error("El contratista no está disponible.");
        if (action.reviewId) {
          const review = await db.sql.query(
            "SELECT id FROM rating_rating WHERE namespace=$1 AND id=$2 AND data->>'professionalId'=$3",
            [namespace, action.reviewId, action.professionalId],
          );
          if (!review.rows.length) throw Error("La reseña no corresponde al contratista.");
        }
        detail = action.reason;
        updated = {
          id: randomUUID(), professionalId: action.professionalId, reviewId: action.reviewId ?? "",
          reason: action.reason, kind: action.kind, severity: action.severity, evidenceUrl: action.evidenceUrl,
          reporter: user.id, createdAt: now, status: "open", origin: "admin",
          history: [{ at: now, actor: user.name, status: "open", note: detail, evidenceUrl: action.evidenceUrl }],
        };
      } else {
        const report = reports.find((item) => item.id === action.id);
        if (!report || report.status === "resolved") throw Error("Denuncia no disponible para revisión.");
        const status = action.action === "resolve-report" ? "resolved" : action.status;
        detail = action.action === "resolve-report" ? action.resolution : action.note;
        updated = {
          ...report,
          ...(action.action === "triage-report"
            ? { kind: action.kind, severity: action.severity, evidenceUrl: action.evidenceUrl }
            : {}),
          status,
          resolution: status === "resolved" ? detail : undefined,
          history: [{
            at: now, actor: user.name, status, note: detail,
            evidenceUrl: action.action === "triage-report" ? action.evidenceUrl : report.evidenceUrl,
          }, ...(report.history ?? [])],
        };
      }
      await commit((tx) => saveConfig(tx, namespace, reportsKey, [
        updated,
        ...reports.filter(({ id }) => id !== updated.id),
      ]), updated.id);
    }
    if (["plan", "subscription", "end-subscription", "set-subscription-status"].includes(action.action)) {
      next = {
        ...state,
        professionals: state.professionals.map((item) => ({
          ...item,
          vipWindows: current.subscriptions
            .filter(
              (entry) =>
                entry.professionalId === item.id &&
                !entry.cancelledAt &&
                !entry.suspendedAt &&
                current.plans.some(
                  (plan) => plan.id === entry.planId && plan.vip,
                ),
            )
            .map(({ start, end }) => ({ start, end })),
        })),
      };
    }
    if (!persisted) await commit();
    send(200, { ok: true, ...result });
  } catch (error) {
    send(409, { error: (error as Error).message });
  }
}

export async function publicCampaigns(
  db: Database,
  namespace: string,
  state: DemoState,
  location = "",
  placement = "marketplace",
) {
  const operations = await readSetting(
    db,
    namespace,
    key,
    emptyAdminOperations,
  );
  const today = adminToday();
  const territory = operationTerritory(operations);
  const area = resolveTerritory(location.slice(0, 160), territory);
  const zip = location.match(/\b\d{5}\b/)?.[0];
  const zone = territory.cities.find(({ id }) => id === area.area?.city)?.zoneId ?? area.area?.county;
  const channels = placement === "home" ? ["marketplace", "directory"] : [placement];
  const eligibleAds = operations.ads
    .filter(
      (ad) =>
        adStatus(ad, today) === "active" &&
        channels.includes(ad.channel ?? "marketplace") &&
        (!ad.zone || (!area.blocked && ad.zone === zone)) &&
        (!ad.zip || (!area.blocked && ad.zip === zip)) &&
        state.professionals.some(
          (person) =>
            person.id === ad.professionalId &&
            person.publication === "published" &&
            isUsProfessional(person),
        ),
    );
  const homeCompanies = new Set<string>();
  const ads = (placement === "home"
    ? eligibleAds.sort((a, b) => channels.indexOf(a.channel ?? "marketplace") - channels.indexOf(b.channel ?? "marketplace"))
      .filter(({ professionalId }) => {
        if (homeCompanies.has(professionalId)) return false;
        homeCompanies.add(professionalId);
        return true;
      })
    : eligibleAds)
    .slice(0, 8)
    .map(({ id, title, professionalId, offer }) => ({ id, title, professionalId, offer }));
  const serviceRequests = new Map<string, number>();
  let reviewCounts: Record<string, number> = {};
  if (placement === "directory" || placement === "home") {
    const showSamples = process.env.NODE_ENV !== "production" && namespace === "default";
    const reviews = await db.sql.query<{ professional_id: string; total: number }>(
      `SELECT data->>'professionalId' AS professional_id, COUNT(*)::int AS total
       FROM rating_rating WHERE namespace=$1 AND data->>'status'='published'
       AND ($2::boolean OR (COALESCE(data->>'sample', 'false') <> 'true' AND data->>'id' <> $3))
       GROUP BY data->>'professionalId'`, [namespace, showSamples, sampleId(93)],
    );
    const published = new Set(state.professionals.filter((person) =>
      person.publication === "published" && isMarketplaceProfessional(person)).map(({ id }) => id));
    reviewCounts = Object.fromEntries(reviews.rows.filter(({ professional_id }) =>
      published.has(professional_id)).map(({ professional_id, total }) => [professional_id, total]));
  }
  if (placement === "directory") {
    for (const request of state.requests) {
      if (request.status !== "cancelled") {
        serviceRequests.set(
          request.serviceId,
          (serviceRequests.get(request.serviceId) ?? 0) + 1,
        );
      }
    }
  }
  return {
    ads,
    reviewCounts,
    zips: operations.zips.filter((item) => zipIsActive(item, territory)),
    popularServiceIds: [...serviceRequests]
      .sort(([a, first], [b, second]) => second - first || a.localeCompare(b))
      .map(([id]) => id),
  };
}

export async function submitReviewReport(
  db: Database,
  namespace: string,
  user: AuthUser | null,
  body: unknown,
  send: Send,
) {
  if (!user?.emailVerified || !["owner", "contractor"].includes(user.role)) {
    send(user ? 403 : 401, {
      error: "Inicia sesión con correo confirmado para denunciar una reseña.",
    });
    return;
  }
  const parsed = z
    .object({ id: z.uuid(), reason: reportNote, evidenceUrl: safeUrl.optional() })
    .safeParse(body);
  if (!parsed.success) {
    send(400, { error: parsed.error.issues[0]?.path[0] === "evidenceUrl"
      ? "La evidencia debe ser un enlace HTTPS válido."
      : "Indica el motivo de la denuncia." });
    return;
  }
  const { id, reason, evidenceUrl } = parsed.data;
  const rows = await db.sql.query<{
    data: { professionalId: string; status: string };
  }>(
    "SELECT data FROM rating_rating WHERE namespace=$1 AND id=$2 AND data->>'status'='published'",
    [namespace, id],
  );
  const review = rows.rows[0]?.data;
  if (!review) {
    send(404, { error: "Reseña no disponible." });
    return;
  }
  const reports = await readSetting<Report[]>(db, namespace, reportsKey, []);
  if (
    reports.some(
      (row) =>
        row.reporter === user.id &&
        row.reviewId === id &&
        row.status !== "resolved",
    )
  ) {
    send(409, {
      error: "Ya enviaste una denuncia pendiente para esta reseña.",
    });
    return;
  }
  await saveConfig(db.sql, namespace, reportsKey, [
    {
      id: randomUUID(),
      reviewId: id,
      reason,
      status: "open",
      kind: "review",
      origin: "community",
      evidenceUrl,
      history: [{ at: new Date().toISOString(), actor: user.name, status: "open", note: reason, evidenceUrl }],
      reporter: user.id,
      professionalId: review.professionalId,
      createdAt: new Date().toISOString(),
    },
    ...reports,
  ]);
  send(201, { ok: true });
}
