export const teamModules = [
  "overview",
  "leads",
  "crm",
  "agenda",
  "requests",
  "proposals",
  "apu",
  "catalog",
  "projects",
  "clients",
  "valuations",
  "local-seo",
  "profile",
  "reviews",
  "billing",
  "credentials",
  "permissions",
  "account",
] as const;
export type TeamModule = (typeof teamModules)[number];
export const teamRoles = [
  "administrator",
  "manager",
  "estimator",
  "operator",
  "viewer",
] as const;
export type TeamRole = (typeof teamRoles)[number];
export const teamLevels = ["none", "read", "write"] as const;
export type TeamLevel = (typeof teamLevels)[number];
export type TeamPermissions = Record<TeamModule, TeamLevel>;
export type TeamRules = Record<TeamRole, TeamPermissions>;

export const teamRoleNames = {
  administrator: { es: "Administrador", en: "Administrator" },
  manager: { es: "Gestor de proyectos", en: "Project manager" },
  estimator: { es: "Cotizador", en: "Estimator" },
  operator: { es: "Operativo", en: "Operator" },
  viewer: { es: "Solo lectura", en: "Read only" },
};

export function defaultTeamRules(): TeamRules {
  const modes = (writable: TeamModule[], readable: TeamModule[]) =>
    Object.fromEntries(
      teamModules.map((module) => [
        module,
        writable.includes(module)
          ? "write"
          : readable.includes(module)
            ? "read"
            : "none",
      ]),
    ) as TeamPermissions;
  return {
    administrator: modes([...teamModules], []),
    manager: modes(
      [
        "leads",
        "crm",
        "agenda",
        "requests",
        "projects",
        "clients",
        "valuations",
        "account",
      ],
      ["overview", "proposals"],
    ),
    estimator: modes(
      ["proposals", "apu", "catalog", "account"],
      ["overview", "requests"],
    ),
    operator: modes(
      ["agenda", "projects", "valuations", "account"],
      ["overview"],
    ),
    viewer: modes(
      ["account"],
      [
        "overview",
        "crm",
        "requests",
        "proposals",
        "apu",
        "catalog",
        "projects",
        "clients",
        "valuations",
        "billing",
      ],
    ),
  };
}

export type TeamMembership = { role: TeamRole; active: boolean };
export type TeamMemberView = {
  id: string;
  name: string;
  email: string;
  role: TeamRole;
  primary: boolean;
  status: "active" | "inactive" | "invited";
  lastAccess?: string;
};
export type TeamEvent = {
  id: string;
  at: string;
  actor: string;
  target?: string;
  action:
    | "login"
    | "logout"
    | "invite"
    | "resend"
    | "activate"
    | "deactivate"
    | "edit"
    | "permissions"
    | "accept"
    | "close";
};
export type TeamWorkspace = {
  users: TeamMemberView[];
  rules: TeamRules;
  events: TeamEvent[];
  localInvites: boolean;
};

export function allows(
  account: { teamAccess?: TeamPermissions } | null | undefined,
  module: TeamModule,
  write = false,
) {
  if (!account?.teamAccess) return true;
  const level = account.teamAccess[module];
  return level === "write" || (!write && level === "read");
}
