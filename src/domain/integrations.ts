export const integrationCategories = {
  seo: "SEO / Visibilidad local",
  marketing: "Marketing / Publicidad",
  operations: "Productividad / Operación",
  communication: "Comunicación / Soporte",
  billing: "Pagos / Facturación",
  other: "Otros / Utilidades",
} as const;
export type IntegrationCategory = keyof typeof integrationCategories;
export const providerCatalog = {
  google: [
    "Google Business Profile",
    "seo",
    "Autoriza fichas desde el Centro SEO local.",
  ],
  serpApi: [
    "SerpApi",
    "seo",
    "Consultas de posición y Local Pack desde el Centro SEO local.",
  ],
  email: [
    "Correo electrónico",
    "communication",
    "Entrega de correos de cuenta desde el servidor.",
  ],
  seo: [
    "Dominio e indexación",
    "seo",
    "Origen público e indexación del directorio.",
  ],
  stripe: [
    "Stripe",
    "billing",
    "Configuración del cobro de proyectos desde el servidor.",
  ],
  googleAds: ["Google Ads", "marketing", "Registro de campañas publicitarias."],
  meta: [
    "Meta Ads",
    "marketing",
    "Registro de campañas de Facebook e Instagram.",
  ],
  mailchimp: [
    "Mailchimp",
    "marketing",
    "Inventario de herramientas de email marketing.",
  ],
  twilio: [
    "Twilio",
    "communication",
    "Inventario de servicios de notificaciones.",
  ],
  slack: ["Slack", "operations", "Inventario de herramientas de colaboración."],
  zapier: [
    "Zapier",
    "operations",
    "Inventario de herramientas de automatización.",
  ],
  custom: [
    "Otro proveedor",
    "other",
    "Registro manual de un servicio externo.",
  ],
} as const;
export type Provider = keyof typeof providerCatalog;
export type LiveProvider = "google" | "serpApi" | "email" | "seo" | "stripe";
export type RuntimeStatus = { ready: boolean; label: string; details: string };
export type Integration = {
  id: string;
  name: string;
  provider: Provider;
  category: IntegrationCategory;
  notes: string;
  enabled: boolean;
  interval: 0 | 1 | 24 | 168;
  demo?: boolean;
  sampleError?: boolean;
  nextAt?: string;
};
export type IntegrationEvent = {
  id: string;
  connectionId: string;
  connection: string;
  at: string;
  actor: string;
  kind: "Configuración" | "Verificación" | "Sincronización";
  result: "Correcto" | "Error" | "Pendiente";
  detail: string;
  demo?: boolean;
};
export type IntegrationRegistry = {
  connections: Integration[];
  events: IntegrationEvent[];
};
export type IntegrationWorkspace = IntegrationRegistry & {
  allowDemo: boolean;
  runtime: Record<LiveProvider, RuntimeStatus>;
};
export const registryKey = "admin:integration-registry";
export const emptyRegistry: IntegrationRegistry = {
  connections: [],
  events: [],
};

export function runtimeFor(workspace: IntegrationWorkspace, row: Integration) {
  return !row.demo && Object.hasOwn(workspace.runtime, row.provider)
    ? workspace.runtime[row.provider as LiveProvider]
    : undefined;
}

export function integrationState(
  workspace: IntegrationWorkspace,
  row: Integration,
  last?: IntegrationEvent,
) {
  if (!row.enabled) return "Inactiva";
  if (row.demo) return last?.result === "Error" ? "Con error" : "Activa";
  const runtime = runtimeFor(workspace, row);
  return runtime?.ready
    ? "Configurada"
    : runtime
      ? "Pendiente"
      : "Inventariada";
}
