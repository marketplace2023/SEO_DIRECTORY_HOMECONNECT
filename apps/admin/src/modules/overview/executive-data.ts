import { roleNames, type DemoState, type Language } from "@/domain/types";
import { matchesUsArea, parseAreaQuery } from "@/domain/us-area";
import {
  credentialAlerts,
  contractorVerification,
  credentialValidity,
} from "@/domain/credentials";
import { suspendedNow, type AdminSnapshot } from "@/domain/admin-operations";

export const dayMs = 86_400_000;
const calendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/New_York",
});
const dayOf = (value?: string) => {
  if (!value) return NaN;
  const date = new Date(value);
  return value.length === 10
    ? date.getTime()
    : Number.isFinite(+date)
      ? Date.parse(calendar.format(date))
      : NaN;
};
const monthKey = (value: Date) => value.toISOString().slice(0, 7);

type ExecutiveOptions = {
  state: DemoState;
  data?: AdminSnapshot;
  period: number;
  county: string;
  category: string;
  language: Language;
  now: number;
};
export type ActivityEntry = {
  id: string;
  at: string;
  actor: string;
  label: string;
  detail: string;
  module: string;
};
const operationLabels: Record<string, [string, string, string]> = {
  invite: ["Invitación enviada", "Invitation sent", "users"],
  "edit-account": ["Cuenta actualizada", "Account updated", "users"],
  "edit-contractor-profile": [
    "Empresa actualizada",
    "Business updated",
    "directory",
  ],
  suspend: ["Cuenta suspendida", "Account suspended", "users"],
  resume: ["Cuenta reactivada", "Account reactivated", "users"],
  "assign-lead": ["Solicitud distribuida", "Request assigned", "leads"],
  "auto-assign-lead": ["Asignación automática", "Automatic assignment", "leads"],
  "qualify-lead": ["Seguimiento de lead", "Lead follow-up", "leads"],
  "lead-rules": ["Reglas de distribución", "Distribution rules", "leads"],
  plan: ["Plan SaaS actualizado", "SaaS plan updated", "saas"],
  "delete-plan": ["Plan eliminado", "Plan removed", "saas"],
  subscription: ["Suscripción asignada", "Subscription assigned", "saas"],
  "end-subscription": ["Suscripción finalizada", "Subscription ended", "saas"],
  "set-subscription-status": ["Estado de suscripción actualizado", "Subscription status updated", "saas"],
  payment: ["Ingreso SaaS registrado", "SaaS revenue recorded", "saas"],
  "saas-issue": ["Factura SaaS emitida", "SaaS invoice issued", "saas"],
  "saas-issue-subscriptions": ["Facturación de suscripciones", "Subscription billing", "saas"],
  "saas-credit": ["Nota de crédito SaaS", "SaaS credit note", "saas"],
  "saas-policy": ["Configuración de cobro", "Billing settings", "saas"],
  ad: ["Campaña actualizada", "Campaign updated", "directory"],
  "ad-status": ["Estado de campaña actualizado", "Campaign status updated", "directory"],
  "ad-measurement": ["Resultados de campaña registrados", "Campaign results recorded", "directory"],
  zip: ["Zona ZIP actualizada", "ZIP area updated", "directory"],
  "zip-import": ["Códigos ZIP importados", "ZIP codes imported", "directory"],
  "coverage-zone": ["Zona actualizada", "Area updated", "directory"],
  "coverage-zone-delete": ["Zona eliminada", "Area deleted", "directory"],
  "coverage-city": ["Ciudad actualizada", "City updated", "directory"],
  "coverage-assign": ["Cobertura asignada", "Coverage assigned", "directory"],
  "resolve-report": ["Denuncia resuelta", "Report resolved", "support"],
  "platform-settings": ["Política actualizada", "Policy updated", "security"],
  "configure-platform": ["Configuración actualizada", "Configuration updated", "security"],
  request: ["Solicitud creada", "Request created", "leads"],
  proposal: ["Propuesta enviada", "Proposal sent", "leads"],
  budget: ["Presupuesto generado", "Estimate created", "leads"],
  cancel: ["Solicitud cancelada", "Request cancelled", "leads"],
  accept: ["Proyecto adjudicado", "Project awarded", "projects"],
  milestone: ["Hito actualizado", "Milestone updated", "projects"],
  projectPlan: [
    "Plan de proyecto actualizado",
    "Project plan updated",
    "projects",
  ],
  projectUpdate: ["Avance registrado", "Progress recorded", "projects"],
  projectDeliverable: [
    "Entregable registrado",
    "Deliverable recorded",
    "projects",
  ],
  publication: ["Publicación modificada", "Publication changed", "directory"],
  profile: ["Ficha actualizada", "Listing updated", "directory"],
  credential: ["Documento enviado", "Document submitted", "verification"],
  credentialAlerts: [
    "Plazo de alertas actualizado",
    "Expiry alert window updated",
    "verification",
  ],
  review: ["Documento revisado", "Document reviewed", "verification"],
  credentialDelete: ["Documento eliminado", "Document removed", "verification"],
  report: ["Denuncia recibida", "Report received", "support"],
  ticket: ["Ticket abierto", "Ticket opened", "support"],
};

export function executiveData({
  state,
  data,
  period,
  county,
  category,
  language,
  now,
}: ExecutiveOptions) {
  const today = calendar.format(now);
  const end = Date.parse(today) + dayMs;
  const start = end - period * dayMs;
  const within = (from: number, to: number, value?: string) => {
    const day = dayOf(value);
    return day >= from && day < to;
  };
  const current = (value?: string) => within(start, end, value);
  const previous = (value?: string) =>
    within(start - period * dayMs, start, value);
  const counts = <T>(
    items: readonly T[],
    at: (item: T) => string | undefined,
  ) =>
    [
      items.filter((row) => current(at(row))).length,
      items.filter((row) => previous(at(row))).length,
    ] as const;
  const hasFilters = Boolean(county || category);
  const people = state.professionals.filter(
    (person) =>
      (!county || matchesUsArea(person, { state: "GA", county, city: "" })) &&
      (!category || person.categoryId === category),
  );
  const ids = new Set(people.map((row) => row.id));
  const requests = state.requests.filter((row) => {
    if (category && row.categoryId !== category) return false;
    if (!county) return true;
    const zip = row.location.match(/\b\d{5}\b/)?.[0];
    return (
      parseAreaQuery(row.assignedArea ?? row.location).area?.county ===
        county ||
      Boolean(
        zip &&
        data?.zips.some(
          (item) => item.active && item.zip === zip && item.county === county,
        ),
      ) ||
      Boolean(
        row.professionalId &&
        state.professionals.some(
          (person) =>
            person.id === row.professionalId &&
            matchesUsArea(person, { state: "GA", county, city: "" }),
        ),
      )
    );
  });
  const requestsById = new Map(requests.map((row) => [row.id, row]));
  const requesterIds = new Set(requests.map((row) => row.ownerId));
  const accounts = (data?.accounts ?? []).filter(
    (row) =>
      (!county ||
        row.county === county ||
        Boolean(row.professionalId && ids.has(row.professionalId)) ||
        requesterIds.has(row.id)) &&
      (!category ||
        (row.professionalId
          ? ids.has(row.professionalId)
          : requesterIds.has(row.id))),
  );
  const endUsers = accounts.filter((row) => row.role === "owner");
  const contractors = accounts.filter((row) => row.role === "contractor");
  const accountsById = new Map(accounts.map((row) => [row.id, row]));
  const projects = state.projects.filter((row) =>
    requestsById.has(row.requestId),
  );
  const projectsById = new Map(projects.map((row) => [row.id, row]));
  const acceptedAt = new Map(
    state.audit
      .filter((row) => row.action === "accept")
      .map((row) => [row.entityId, row.at]),
  );
  const projectDate = (row: (typeof projects)[number]) =>
    row.createdAt ?? acceptedAt.get(row.id);
  const activeProjects = projects.filter((row) => row.status === "active");
  const validRequests = requests.filter((row) => row.status !== "cancelled");
  const tickets = (data?.tickets ?? []).filter(
    (row) =>
      !hasFilters ||
      accountsById.has(row.userId) ||
      requesterIds.has(row.userId),
  );
  const openTickets = tickets.filter((row) =>
    ["open", "reviewing"].includes(row.status),
  );
  const reportScope = (data?.reports ?? []).filter((row) =>
    ids.has(row.professionalId),
  );
  const openReports = reportScope.filter((row) => row.status !== "resolved");
  const payments = (data?.payments ?? []).filter((row) =>
    ids.has(row.professionalId),
  );
  const revenue = (filter: (date: string) => boolean) =>
    payments.reduce(
      (value, row) => value + (filter(row.date) ? row.cents : 0),
      0,
    );
  const upcomingLicenses = people.flatMap((person) =>
    credentialAlerts(
      person.credentials,
      today,
      state.credentialAlertDays,
    ).filter(
      (row) =>
        row.details?.kind === "license" &&
        credentialValidity(row, today, state.credentialAlertDays).status ===
          "expiring",
    ),
  );
  const contractorIncidents =
    data?.googleAlerts.flatMap((alert) => {
      const person = accountsById.get(alert.accountId)?.professionalId;
      return person && ids.has(person) ? [person] : [];
    }) ?? [];
  const incidentIds = new Set([
    ...contractorIncidents,
    ...people
      .filter((row) => suspendedNow(row.suspension, now))
      .map((row) => row.id),
  ]);
  const verification = { verified: 0, reviewing: 0, pending: 0, suspended: 0 };
  for (const person of people) {
    const status = suspendedNow(person.suspension, now)
      ? "suspended"
      : contractorVerification(person.credentials, today).verification;
    verification[status]++;
  }
  const requestTotals = counts(validRequests, (row) => row.createdAt);
  const projectTotals = counts(projects, projectDate);
  const userTotals = counts(endUsers, (row) => row.registeredAt);
  const contractorTotals = counts(
    contractors.filter((row) => !row.team),
    (row) => row.registeredAt,
  );
  const ticketTotals = counts(tickets, (row) => row.createdAt);

  const series = [
    [endUsers.map((row) => row.registeredAt), userTotals],
    [validRequests.map((row) => row.createdAt), requestTotals],
    [projects.map(projectDate), projectTotals],
  ] as const;
  const intervals = Array.from(
    { length: Math.min(period, 7) },
    (_, index) =>
      start + Math.floor((index * period) / Math.min(period, 7)) * dayMs,
  );
  const timeline = series.map(([items, totals]) => ({
    totals,
    values: intervals.map(
      (at, index) =>
        items.filter((value) => within(at, intervals[index + 1] ?? end, value))
          .length,
    ),
  }));
  const currentMonth = new Date(Date.parse(today));
  const months = Array.from({ length: 4 }, (_, index) => {
    const date = new Date(
      Date.UTC(
        currentMonth.getUTCFullYear(),
        currentMonth.getUTCMonth() - 3 + index,
        1,
      ),
    );
    const key = monthKey(date);
    return { key, date, cents: revenue((day) => day.startsWith(key)) };
  });

  const catalog = new Map(
    people.flatMap((person) =>
      person.credentials.map(
        (doc) => [doc.id, person.name + " · " + doc.name[language]] as const,
      ),
    ),
  );
  const peopleById = new Map(people.map((person) => [person.id, person]));
  const proposals = state.proposals.filter((row) =>
    requestsById.has(row.requestId),
  );
  const proposalNames = new Map(
    proposals.map((row) => [row.id, requestsById.get(row.requestId)!.title]),
  );
  const supportById = new Map(
    reportScope.map((report) => [report.id, report.reviewId]),
  );
  const scopedDetail = (id: string) =>
    requestsById.get(id)?.title ??
    projectsById.get(id)?.title ??
    proposalNames.get(id) ??
    catalog.get(id) ??
    peopleById.get(id)?.name ??
    accountsById.get(id)?.name ??
    supportById.get(id);
  const activity: ActivityEntry[] = [];
  const add = (
    action: string,
    id: string,
    at: string,
    actor: string,
    detail: string,
  ) => {
    const definition = operationLabels[action];
    if (definition && current(at))
      activity.push({
        id,
        at,
        actor,
        label: definition[language === "es" ? 0 : 1],
        module: definition[2],
        detail,
      });
  };
  for (const row of data?.events ?? []) {
    if (!hasFilters || (row.subjectId && scopedDetail(row.subjectId)))
      add(row.action, row.id, row.at, row.actor, row.detail);
  }
  for (const row of state.audit) {
    const detail = scopedDetail(row.entityId);
    if (!hasFilters || detail)
      add(
        row.action,
        row.id,
        row.at,
        accountsById.get(row.actorId ?? "")?.name ??
          roleNames[row.actor][language],
        detail ?? "—",
      );
  }
  for (const ticket of tickets)
    add(
      "ticket",
      ticket.number,
      ticket.createdAt,
      accountsById.get(ticket.userId)?.name ??
        (language === "es" ? "Cuenta registrada" : "Registered account"),
      ticket.number + " · " + ticket.log,
    );
  for (const report of reportScope)
    add(
      "report",
      report.id,
      report.createdAt,
      language === "es" ? "Comunidad" : "Community",
      peopleById.get(report.professionalId)?.name ?? "—",
    );
  // Use confirmed payment records when the historical audit predates entity references.
  const paymentReferences = new Set(
    (data?.events ?? [])
      .filter((row) => row.action === "payment")
      .map((row) => row.detail.split(" · ").at(-1)),
  );
  for (const payment of payments) {
    if (!paymentReferences.has(payment.reference))
      add(
        "payment",
        payment.id,
        payment.date,
        "—",
        (peopleById.get(payment.professionalId)?.name ?? "—") +
          " · " +
          payment.reference,
      );
  }
  activity.sort((a, b) => b.at.localeCompare(a.at));
  const modules = [
    {
      id: "directory",
      title: ["Directorio y contenidos", "Directory and content"],
      href: "seo",
      pending: people.filter((row) => row.publication === "draft").length,
    },
    {
      id: "projects",
      title: ["Marketplace / Proyectos", "Marketplace / Projects"],
      href: "leads",
      pending: activeProjects.length,
    },
    {
      id: "leads",
      title: ["Cotizaciones y Leads", "Quotes and leads"],
      href: "leads",
      pending: validRequests.filter((row) => row.status === "open").length,
    },
    {
      id: "saas",
      title: ["Facturación SaaS", "SaaS billing"],
      href: "saas",
      pending: undefined,
    },
    {
      id: "support",
      title: ["Tickets y soporte", "Tickets and support"],
      href: "support",
      pending: openTickets.length + openReports.length,
    },
  ].map((module) => {
    const events = activity.filter((row) => row.module === module.id);
    return {
      ...module,
      title: module.title[language === "es" ? 0 : 1],
      count: events.length,
      latest: events[0]?.at,
    };
  });
  return {
    endUsers,
    people,
    verification,
    requestTotals,
    projectTotals,
    userTotals,
    contractorTotals,
    ticketTotals,
    intervals,
    timeline,
    months,
    totalRevenue: revenue(current),
    previousRevenue: revenue(previous),
    activeProjects,
    openTickets,
    openReports,
    waitingTickets: tickets.filter((row) => row.status === "open"),
    upcomingLicenses,
    incidentCount: incidentIds.size,
    activity,
    modules,
  };
}
