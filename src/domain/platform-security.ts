export const accessAttempts = 15;
export const accessWindowMinutes = 15;
export const sessionHours = 24;
export const securityRetentionDays = 180;
export const securityEventLabels = {
  accepted: "Acceso válido",
  rejected: "Acceso fallido",
  blocked: "Intento bloqueado",
  challenge: "Segundo factor requerido",
  permissions: "Cambio de permisos",
  unusual: "Acceso desde ubicación inusual",
  review: "Revisión de alerta",
} as const;
export type SecurityEventKind = keyof typeof securityEventLabels;
export type SecurityEvent = {
  id: string;
  at: string;
  kind: SecurityEventKind;
  portal: string;
  origin: string;
  actorId?: string;
  actor?: string;
  count: number;
  sample?: boolean;
  detail?: string;
  reviewed?: { at: string; actorId: string; note: string };
};
export const alertKinds = [
  "blocked",
  "rejected",
  "permissions",
  "unusual",
] as const;
export type SecurityOverview = {
  events: SecurityEvent[];
  maxEvents: number;
  active: number;
  eligibleForMfa: number;
  withMfa: number;
  sampleWorkspace: boolean;
  production: boolean;
  roles: { label: string; users: number; scope: string; sample?: boolean }[];
  backup?: { at: string; frequency: string; retention: number };
};
