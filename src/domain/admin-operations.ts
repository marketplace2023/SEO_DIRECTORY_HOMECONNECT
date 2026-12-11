export type Suspension = { reason: string; at: string; until?: string };
export const suspendedNow = (status?: Suspension, now = Date.now()) =>
  Boolean(status && (!status.until || Date.parse(status.until) > now));
export function hasVipAccess(
  person: { vip?: boolean; vipWindows?: { start: string; end: string }[] },
  now = Date.now(),
) {
  if (person.vip) return true;
  const day = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/New_York",
  }).format(now);
  return Boolean(
    person.vipWindows?.some(({ start, end }) => start <= day && day <= end),
  );
}
export type ManagedAccount = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "contractor";
  professionalId?: string;
  county?: string;
  phone?: string;
  area?: string;
  verified: boolean;
  demo: boolean;
  team: boolean;
  invited: boolean;
  lastAccess?: string;
  registeredAt?: string;
  suspension?: Suspension;
};
export type AdminPlan = {
  id: string;
  name: string;
  description: string;
  cents: number;
  vip: boolean;
  active: boolean;
  benefits?: string[];
  serviceLimit?: number | null;
  billingInterval?: "month" | "year";
  promotion?: { percent: number; from: string; until: string } | null;
};
export type AdminSubscription = {
  id: string;
  professionalId: string;
  planId: string;
  start: string;
  end: string;
  cancelledAt?: string;
  suspendedAt?: string;
  createdAt?: string;
  renewedFrom?: string;
  agreedCents?: number;
  discount?: number;
  history?: { action: "assigned" | "edited" | "renewed" | "suspended" | "resumed" | "cancelled"; at: string; actor: string; note?: string }[];
};
export type SaasPayment = {
  id: string;
  professionalId: string;
  kind: "subscription" | "advertising";
  cents: number;
  reference: string;
  date: string;
  invoiceId?: string;
  method?: keyof typeof import("./saas-billing").saasMethods;
};
export type AdminAd = {
  id: string;
  professionalId: string;
  title: string;
  offer?: string;
  start: string;
  end: string;
  active: boolean;
  channel?: keyof typeof import("./advertising").adChannels;
  objective?: keyof typeof import("./advertising").adObjectives;
  budgetCents?: number;
  zone?: string;
  zip?: string;
  audience?: string;
  keywords?: string;
  archivedAt?: string;
  updatedAt?: string;
  measurements?: import("./advertising").AdMeasurement[];
};
export type CoverageZip = {
  zip: string;
  cityId: string;
  county: (typeof import("../data/us-areas").registrationCounties)[number];
  active: boolean;
  status?: import("./coverage-network").CoverageStatus;
  updatedAt?: string;
};
export type AdminEvent = {
  id: string;
  action: string;
  detail: string;
  at: string;
  actor: string;
  subjectId?: string;
};
export const reportKinds = {
  review: "Reseña denunciada",
  fraud: "Reseña fraudulenta",
  abuse: "Contenido ofensivo",
  spam: "Spam",
  nap: "NAP inconsistente",
  profile: "Incidencia de perfil",
} as const;
export const reportSeverities = { low: "Baja", medium: "Media", high: "Alta" } as const;
export const reportStatuses = { open: "Abierta", in_review: "En revisión", escalated: "Escalada", resolved: "Resuelta" } as const;
export type ReviewReport = {
  id: string;
  reviewId: string;
  professionalId: string;
  reporterId?: string;
  reason: string;
  createdAt: string;
  status: keyof typeof reportStatuses;
  kind?: keyof typeof reportKinds;
  severity?: keyof typeof reportSeverities;
  origin?: "community" | "admin";
  evidenceUrl?: string;
  history?: { status: ReviewReport["status"]; note: string; actor: string; at: string; evidenceUrl?: string }[];
  resolution?: string;
};
export type AdminOperations = {
  plans: AdminPlan[];
  subscriptions: AdminSubscription[];
  payments: SaasPayment[];
  ads: AdminAd[];
  zips: CoverageZip[];
  coverage?: Omit<import("./coverage-network").Territory, "zips">;
  events: AdminEvent[];
  vipMinutes?: number;
  configuration?: import("./platform-configuration").PlatformConfiguration;
  configurationHistory?: import("./platform-configuration").ConfigurationRevision[];
  leadRules?: import("./lead-distribution").LeadRules;
  saasBilling?: import("./saas-billing").SaasBilling;
};
export const emptyAdminOperations: AdminOperations = {
  plans: [],
  subscriptions: [],
  payments: [],
  ads: [],
  zips: [],
  events: [],
};
export type AdminSnapshot = AdminOperations & {
  configurationSummary?: import("./platform-configuration").ConfigurationSummary;
  checkedAt?: string;
  sampleWorkspace?: boolean;
  localInvites: boolean;
  accounts: ManagedAccount[];
  ownerReviews: {
    id: string;
    ownerId: string;
    professionalId: string;
    projectId: string;
    rating: number;
    status: "published" | "pending" | "rejected";
    createdAt: string;
  }[];
  tickets: {
    number: string;
    category: string;
    log: string;
    status: string;
    createdAt: string;
    userId: string;
  }[];
  reports: ReviewReport[];
  googleIssues: number;
  googleAlerts: {
    accountId: string;
    issue: "authorization" | "location" | "maps";
    checkedAt?: string;
  }[];
  closedCount: number;
  leadClients?: Record<string, string>;
  leadRatings?: { requestId: string; rating: number }[];
  subscriptionRevenue?: { professionalId: string; date: string; cents: number }[];
  billingSubscriptions?: { id: string; professionalId: string; planName: string; start: string; end: string; cancelledAt?: string; suspendedAt?: string; renewedFrom?: string; createdAt?: string }[];
  security: {
    mfaEnabled: boolean;
    mfaAvailable: boolean;
    recoveryRemaining: number;
    recent: string[];
    sessions: { current: boolean; expires: number }[];
  };
};
