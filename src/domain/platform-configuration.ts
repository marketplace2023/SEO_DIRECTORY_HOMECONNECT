export const adminTimeZones = {
  "America/New_York": "Este de EE. UU.",
  "America/Chicago": "Centro de EE. UU.",
  "America/Los_Angeles": "Pacífico de EE. UU.",
  "America/Caracas": "Caracas",
  UTC: "UTC",
} as const;

export const adminAccents = {
  // Keep the stored key for the default appearance used by existing accounts.
  red: "Azul y naranja Home Connect",
  navy: "Azul marino",
  slate: "Grafito",
} as const;
export const notificationRules = {
  verification: "Documentos pendientes",
  support: "Tickets en espera",
  google: "Incidencias de Google Business Profile",
} as const;

export type PlatformConfiguration = {
  name: string;
  language: "es" | "en";
  timeZone: keyof typeof adminTimeZones;
  accent: keyof typeof adminAccents;
  notifications: Record<keyof typeof notificationRules, boolean>;
  maintenance: string;
};

export const defaultPlatformConfiguration: PlatformConfiguration = {
  name: "Home Connect",
  language: "es",
  timeZone: "America/New_York",
  accent: "red",
  notifications: { verification: true, support: true, google: true },
  maintenance: "",
};

export type ConfigurationRevision = {
  id: string;
  at: string;
  actor: string;
  changes: string[];
  sample?: boolean;
};

export type ConfigurationSummary = {
  integrations: number;
  environment: "development" | "production";
  origin: string;
  roles: { name: string; accounts: number; scope: string; sample?: boolean }[];
};

export function configurationChanges(
  before: PlatformConfiguration,
  after: PlatformConfiguration,
) {
  const changes: string[] = [];
  if (before.name !== after.name)
    changes.push("Nombre del ecosistema: " + after.name);
  if (before.language !== after.language)
    changes.push(
      "Idioma inicial: " + (after.language === "es" ? "Español" : "English"),
    );
  if (before.timeZone !== after.timeZone)
    changes.push("Zona horaria: " + adminTimeZones[after.timeZone]);
  if (before.accent !== after.accent)
    changes.push("Apariencia: " + adminAccents[after.accent]);
  if (before.maintenance !== after.maintenance)
    changes.push(
      after.maintenance
        ? "Aviso de mantenimiento publicado en el panel"
        : "Aviso de mantenimiento retirado",
    );
  for (const key of Object.keys(
    notificationRules,
  ) as (keyof typeof notificationRules)[]) {
    if (before.notifications[key] !== after.notifications[key]) {
      changes.push(
        notificationRules[key] +
          (after.notifications[key]
            ? ": alerta activada"
            : ": alerta desactivada"),
      );
    }
  }
  return changes;
}
