export const platformModules = {
  users: "Usuarios finales",
  profiles: "Contratistas",
  verifications: "Verificación documental",
  catalog: "Categorías y oficios",
  coverage: "Zonas y ZIP",
  seo: "Directorio y contenidos",
  reviews: "Reseñas y denuncias",
  leads: "Leads y distribución",
  plans: "Planes y suscripciones",
  saas: "Facturación SaaS",
  advertising: "Publicidad",
  "local-seo": "SEO local / GBP",
  support: "Tickets y soporte",
  integrations: "Integraciones",
  crm: "CRM",
} as const;

export type PlatformModule = keyof typeof platformModules;
export type PlatformLevel = "read" | "write";
export type PlatformGrants = Partial<Record<PlatformModule, PlatformLevel>>;
export const platformModuleKeys = Object.keys(
  platformModules,
) as PlatformModule[];
export const platformPermissionCount = platformModuleKeys.length * 2 - 1;

export type PlatformRole = {
  id: string;
  name: string;
  description: string;
  active: boolean;
  grants: PlatformGrants;
  updatedAt: string;
};
export type PlatformAccess = {
  roleId: string;
  name: string;
  active: boolean;
  grants: PlatformGrants;
};
export type PlatformRoleEvent = {
  id: string;
  at: string;
  actor: string;
  action:
    | "save"
    | "duplicate"
    | "activate"
    | "deactivate"
    | "delete"
    | "assign"
    | "invite"
    | "resend";
  detail: string;
  roleId: string;
};
export type PlatformRoleState = {
  roles: PlatformRole[];
  assignments: Record<string, string>;
  events: PlatformRoleEvent[];
};
export const emptyPlatformRoles: PlatformRoleState = {
  roles: [],
  assignments: {},
  events: [],
};
export const platformRolesKey = "admin:platform-roles";

export type PlatformStaff = {
  id: string;
  name: string;
  email: string;
  roleId?: string;
  invited: boolean;
  suspended: boolean;
  protected: boolean;
};
export type PlatformRoleWorkspace = PlatformRoleState & {
  staff: PlatformStaff[];
  externalCounts: {
    owner: number;
    contractor: number;
    team: number;
    seo: number;
  };
  localInvites: boolean;
};
export function platformAllows(
  access: PlatformAccess | undefined,
  module: PlatformModule,
  write = false,
) {
  if (!access) return true;
  if (!access.active) return false;
  const granted = access.grants[module];
  return granted === "write" || (!write && granted === "read");
}

export function platformScopeSummary(grants: PlatformGrants) {
  return platformModuleKeys.reduce(
    (total, module) =>
      total +
      (grants[module] === "write" ? 2 : grants[module] === "read" ? 1 : 0),
    0,
  );
}
