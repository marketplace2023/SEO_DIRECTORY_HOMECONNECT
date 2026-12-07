export const priorities = {
  high: "Alta",
  medium: "Media",
  low: "Baja",
} as const;
export const supportAreas = {
  technical: "Soporte técnico",
  account: "Cuentas y accesos",
  billing: "Planes / Facturación",
  seo: "SEO Local / GBP",
  marketplace: "Marketplace / Leads",
  directory: "Directorio / Contenidos",
  general: "Soporte general",
} as const;
export const supportTypes = {
  incident: "Incidencia técnica",
  question: "Consulta",
  request: "Solicitud",
} as const;
export const ticketStates = {
  open: "Abierto",
  reviewing: "En proceso",
  resolved: "Resuelto",
} as const;

export type Priority = keyof typeof priorities;
export type SupportArea = keyof typeof supportAreas;
export type SupportType = keyof typeof supportTypes;
export type TicketStatus = keyof typeof ticketStates;
export type SlaTarget = { response: number; resolution: number };
export type SupportPolicy = {
  automatic: boolean;
  targets: Record<Priority, SlaTarget>;
};
export type SupportLog = { at: string; actor: string; text: string };
export type SupportEntry = {
  at: string;
  author: "agent" | "customer" | "automatic";
  text: string;
};

export type SupportTicket = {
  id: string;
  number: string;
  userId: string;
  customer: string;
  subject: string;
  message: string;
  status: TicketStatus;
  topicId?: string;
  createdAt: string;
  updatedAt?: string;
  openedAt?: string;
  firstResponseAt?: string;
  resolvedAt?: string;
  priority?: Priority;
  area?: SupportArea;
  type?: SupportType;
  queue?: SupportArea;
  escalated?: boolean;
  targets?: SlaTarget;
  response?: string;
  history?: SupportEntry[];
  log?: SupportLog[];
  sample?: boolean;
};

export const defaultSupportPolicy: SupportPolicy = {
  automatic: true,
  targets: {
    high: { response: 2, resolution: 8 },
    medium: { response: 8, resolution: 24 },
    low: { response: 24, resolution: 72 },
  },
};

export const hourMs = 3_600_000;

export function ticketStart(ticket: SupportTicket) {
  return (
    ticket.openedAt ??
    ticket.history?.find(
      ({ author, text }) =>
        author === "automatic" && text.startsWith("Tu número de ticket es "),
    )?.at ??
    ticket.createdAt
  );
}

export function ticketSla(ticket: SupportTicket, now: number) {
  const start = Date.parse(ticketStart(ticket));
  const target =
    ticket.targets ?? defaultSupportPolicy.targets[ticket.priority ?? "medium"];
  const replied = Date.parse(
    ticket.firstResponseAt ??
      ticket.history?.find(({ author }) => author === "agent")?.at ??
      "",
  );
  const resolved = Date.parse(ticket.resolvedAt ?? "");
  const responseDue = start + target.response * hourMs;
  const resolutionDue = start + target.resolution * hourMs;
  const recordedResolution = Number.isFinite(resolved);
  const hasReply = Number.isFinite(replied);
  const breached =
    (hasReply
      ? replied > responseDue
      : recordedResolution ||
        (ticket.status !== "resolved" && now > responseDue)) ||
    (recordedResolution
      ? resolved > resolutionDue
      : ticket.status !== "resolved" && now > resolutionDue);
  const state: "late" | "met" | "unknown" | "pending" = breached
    ? "late"
    : recordedResolution && hasReply
      ? "met"
      : ticket.status === "resolved"
        ? "unknown"
        : "pending";
  const nextDue = hasReply
    ? resolutionDue
    : Math.min(responseDue, resolutionDue);
  const dueSoon = state === "pending" && nextDue - now <= 2 * hourMs;
  return {
    state,
    dueSoon,
    responseDue,
    resolutionDue,
    replied,
    resolved,
    start,
  };
}
