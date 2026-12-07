export const crmAccountTypes = {
  owner: "Usuario final",
  contractor: "Contratista",
  partner: "Aliado",
  strategic: "Cuenta estratégica",
} as const;
export const crmStatuses = {
  active: "Activa",
  following: "En seguimiento",
  risk: "En riesgo",
  inactive: "Inactiva",
} as const;
export const crmPriorities = {
  high: "Alta",
  medium: "Media",
  low: "Baja",
} as const;
export const crmOrigins = {
  marketplace: "Marketplace",
  referral: "Referido",
  advertising: "Publicidad",
  direct: "Contacto directo",
  other: "Otro",
} as const;
export const crmStages = {
  new: "Nuevo",
  contacted: "Contactado",
  qualified: "Calificado",
  proposal: "Propuesta",
  negotiation: "Negociación",
  won: "Ganado",
  lost: "Perdido",
} as const;
export const crmChannels = {
  call: "Llamada",
  email: "Correo",
  meeting: "Reunión",
  task: "Tarea",
  note: "Nota",
} as const;
export type CrmType = keyof typeof crmAccountTypes;
export type CrmStatus = keyof typeof crmStatuses;
export type CrmPriority = keyof typeof crmPriorities;
export type CrmOrigin = keyof typeof crmOrigins;
export type CrmStage = keyof typeof crmStages;
export type CrmChannel = keyof typeof crmChannels;

export type CrmProfile = {
  id: string;
  name: string;
  type: CrmType;
  trade: string;
  county: string;
  status: CrmStatus;
  priority: CrmPriority;
  origin: CrmOrigin;
  executive: string;
  sample?: boolean;
};
export type CrmAccount = CrmProfile & {
  linked: boolean;
  professionalId?: string;
  lastAccess?: string;
  plan?: string;
  renewal?: string;
  suspended?: boolean;
};
export type CrmOpportunity = {
  id: string;
  accountId: string;
  title: string;
  leadId?: string;
  stage: CrmStage;
  cents: number;
  at: string;
  closedAt?: string;
  sample?: boolean;
};
export type CrmFollowup = {
  id: string;
  accountId: string;
  title: string;
  kind: CrmChannel;
  executive: string;
  due: string;
  done: boolean;
  sample?: boolean;
};
export type CrmEvent = {
  id: string;
  at: string;
  accountId: string;
  actor: string;
  kind: "account" | "opportunity" | "followup" | "interaction";
  description: string;
  stage?: CrmStage;
  sample?: boolean;
};
export type CrmTicket = {
  accountId: string;
  number: string;
  status: string;
  sla: "late" | "due" | "normal";
};
export type CrmLead = {
  id: string;
  accountId: string;
  title: string;
  professionalId?: string;
};
export type CrmStore = {
  profiles: CrmProfile[];
  opportunities: CrmOpportunity[];
  followups: CrmFollowup[];
  events: CrmEvent[];
};
export type CrmWorkspace = Omit<CrmStore, "profiles"> & {
  accounts: CrmAccount[];
  staff: { id: string; name: string }[];
  leads: CrmLead[];
  tickets: CrmTicket[];
};
export const crmKey = "admin:crm";
export const emptyCrm: CrmStore = {
  profiles: [],
  opportunities: [],
  followups: [],
  events: [],
};
export const isClosedCrmStage = (stage: CrmStage) =>
  stage === "won" || stage === "lost";
