import { lazy, Suspense, type ReactNode } from "react";
import {
  PiHouse,
  PiUsers,
  PiHardHat,
  PiShieldCheck,
  PiClipboardText,
  PiSquaresFour,
  PiMapPin,
  PiArticle,
  PiStar,
  PiShareNetwork,
  PiStack,
  PiReceipt,
  PiMegaphone,
  PiHeadphones,
  PiPlugs,
  PiHandshake,
  PiChartBar,
  PiGear,
  PiPackage,
  PiGlobeHemisphereWest,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { Missing } from "@/components/ecosystem/public-pages";
import { SupportDashboard } from "../modules/support/support-dashboard";
import type { Language, Role } from "@/domain/types";
import { navigate, type Route } from "@/lib/navigation";
import { roleNames } from "@/domain/types";
import {
  platformAllows,
  platformModuleKeys,
  platformModules,
  type PlatformModule,
} from "@/domain/platform-roles";
import { AdminPanel, linkTo } from "../modules/operations/admin-components";
import { PlatformRolesPage } from "../modules/roles/platform-roles-page";
import { IntegrationsPage } from "../modules/integrations/integrations-page";
import { CrmDashboard } from "../modules/crm/crm-dashboard";
import { PlatformConfigurationPage } from "../modules/settings/platform-configuration-page";
import { SecurityDashboard } from "../modules/activity/security-dashboard";
import { DirectoryDashboard } from "../modules/seo/directory-dashboard";
import { ExecutivePage } from "../modules/overview/executive-page";
import { ModerationDashboard } from "../modules/reviews/moderation-dashboard";
import { LeadDashboard } from "../modules/leads/lead-dashboard";
import { PlansDashboard } from "../modules/plans/plans-dashboard";
import { SaasDashboard } from "../modules/saas/saas-dashboard";
import { AdvertisingDashboard } from "../modules/advertising/ad-dashboard";
import {
  AdminAccounts,
  AdminActiveProjects,
  AdminAudit,
  AdminGbpAlerts,
  AdminPlatformSettings,
  AdminSecurity,
} from "../modules/operations/admin-modules";
import { useAdminOperations } from "../modules/operations/admin-provider";

const Overview = lazy(() =>
  import("../modules/overview/overview-page").then((m) => ({
    default: m.OverviewPage,
  })),
);
const LocalSeoPage = lazy(() =>
  import("@/modules/local-seo/local-seo-page").then((m) => ({
    default: m.LocalSeoPage,
  })),
);
const Verifications = lazy(() =>
  import("../modules/verifications/verifications-page").then((m) => ({
    default: m.ReviewQueue,
  })),
);
const VerificationDashboard = lazy(() =>
  import("../modules/verifications/verification-dashboard").then((m) => ({
    default: m.VerificationDashboard,
  })),
);
const Catalog = lazy(() =>
  import("../modules/catalog/catalog-page").then((m) => ({
    default: m.CatalogPage,
  })),
);
const Activity = lazy(() =>
  import("../modules/activity/activity-page").then((m) => ({
    default: m.Activity,
  })),
);
const Settings = lazy(() =>
  import("../modules/settings/settings-page").then((m) => ({
    default: m.DemoSettings,
  })),
);
const Seed = lazy(() =>
  import("../modules/seed/seed-page").then((m) => ({ default: m.SeedPage })),
);
const Coverage = lazy(() =>
  import("../modules/coverage/coverage-page").then((m) => ({
    default: m.CoveragePage,
  })),
);
const TerritoryDashboard = lazy(() =>
  import("../modules/coverage/territory-dashboard").then((m) => ({
    default: m.TerritoryDashboard,
  })),
);
const Inventory = lazy(() =>
  import("../modules/inventory/inventory-page").then((m) => ({
    default: m.SupplierPanel,
  })),
);
const Team = lazy(() =>
  import("../modules/team/team-page").then((m) => ({
    default: m.OrganizationPanel,
  })),
);
export const adminModules = [
  { key: "overview", es: "Inicio", en: "Home", icon: PiHouse },
  { key: "users", es: "Usuarios finales", en: "End users", icon: PiUsers },
  { key: "profiles", es: "Contratistas", en: "Contractors", icon: PiHardHat },
  {
    key: "roles",
    es: "Roles y permisos",
    en: "Roles and permissions",
    icon: PiShieldCheck,
  },
  {
    key: "verifications",
    es: "Verificación documental",
    en: "Document verification",
    icon: PiClipboardText,
  },
  {
    key: "catalog",
    es: "Categorías y oficios",
    en: "Categories and trades",
    icon: PiSquaresFour,
  },
  { key: "coverage", es: "Zonas y ZIP", en: "Areas and ZIPs", icon: PiMapPin },
  {
    key: "seo",
    es: "Directorio y contenidos",
    en: "Directory and content",
    icon: PiArticle,
  },
  {
    key: "reviews",
    es: "Reseñas y denuncias",
    en: "Reviews and reports",
    icon: PiStar,
  },
  {
    key: "leads",
    es: "Leads y distribución",
    en: "Leads and distribution",
    icon: PiShareNetwork,
  },
  {
    key: "plans",
    es: "Planes y suscripciones",
    en: "Plans and subscriptions",
    icon: PiStack,
  },
  { key: "saas", es: "Facturación SaaS", en: "SaaS billing", icon: PiReceipt },
  {
    key: "advertising",
    es: "Publicidad",
    en: "Advertising",
    icon: PiMegaphone,
  },
  {
    key: "local-seo",
    es: "SEO local / GBP",
    en: "Local SEO / GBP",
    icon: PiGlobeHemisphereWest,
  },
  {
    key: "support",
    es: "Tickets y soporte",
    en: "Tickets and support",
    icon: PiHeadphones,
  },
  {
    key: "integrations",
    es: "Integraciones",
    en: "Integrations",
    icon: PiPlugs,
  },
  { key: "crm", es: "CRM", en: "CRM", icon: PiHandshake },
  { key: "activity", es: "Seguridad", en: "Security", icon: PiChartBar },
  { key: "settings", es: "Configuración", en: "Settings", icon: PiGear },
  { key: "inventory", es: "Inventario", en: "Inventory", icon: PiPackage },
  { key: "team", es: "Equipo", en: "Team", icon: PiUsers },
];
export const managementSections: Partial<Record<Role, string[]>> = {
  admin: [
    ...adminModules
      .filter((item) => !["inventory", "team"].includes(item.key))
      .map((item) => item.key),
    "seed",
  ],
  supplier: ["overview", "inventory", "coverage"],
  business: ["overview", "team", "coverage"],
  ally: ["overview", "verifications", "coverage"],
};
export function ManagementArea({
  selected,
  language,
}: {
  selected: Role;
  language: Language;
}) {
  return (
    <label className="adm-area-select">
      {language === "es" ? "Área de gestión" : "Management area"}
      <select
        value={selected}
        onChange={(event) => navigate("/workspace/" + event.target.value)}
      >
        {Object.keys(managementSections).map((item) => (
          <option key={item} value={item}>
            {roleNames[item as Role][language]}
          </option>
        ))}
      </select>
    </label>
  );
}
function Operations({ children }: { children: ReactNode }) {
  const { data, error, refresh } = useAdminOperations();
  if (error)
    return (
      <p role="alert">
        {error}{" "}
        <button className="adm-button" onClick={() => void refresh()}>
          Reintentar
        </button>
      </p>
    );
  if (!data) return <p role="status">Cargando operaciones…</p>;
  return children;
}
function ManagementSettings({ language }: { language: Language }) {
  const { user } = useAuth();
  return (
    <PlatformConfigurationPage
      area={<ManagementArea selected="admin" language={language} />}
      vip={<AdminPlatformSettings />}
      tooling={user?.demo && <><a className="adm-button" href={linkTo("seed")}>Abrir datos de prueba</a><Settings language={language} /></>}
      moduleCount={adminModules.filter(({ key }) => managementSections.admin?.includes(key)).length}
    />
  );
}
export function AdminRoutes({
  route,
  language,
}: {
  route: Route;
  language: Language;
}) {
  const [, root, role, tab = "overview", ...extra] = route.path.split("/");
  const { user } = useAuth();
  if (
    root !== "workspace" ||
    extra.length ||
    !managementSections[role as Role]?.includes(tab)
  )
    return <Missing language={language} />;
  const q = route.params.get("q") ?? "";
  const view = route.params.get("view") ?? "";
  const professionalId =
    role === "admin" ? (route.params.get("professional") ?? "") : "";
  const verificationDocument = route.params.get("document") ?? "";
  const startInvitation = route.params.get("action") === "invite";
  const delegated = user?.platformAccess;
  if (delegated && tab === "overview")
    return (
      <AdminPanel title={delegated.name} icon={<PiShieldCheck />}>
        <div className="adm-actions">
          {platformModuleKeys
            .filter((module) => platformAllows(delegated, module))
            .map((module) => (
              <a className="adm-button" key={module} href={linkTo(module)}>
                {platformModules[module]}
              </a>
            ))}
        </div>
        {!delegated.active && (
          <p role="status">
            Sin rol activo. El superadministrador puede habilitar tu acceso.
          </p>
        )}
        {delegated.active && !Object.keys(delegated.grants).length && (
          <p>Este rol aún no tiene módulos asignados.</p>
        )}
      </AdminPanel>
    );
  return (
    <Suspense
      key={route.path + "?" + route.params.toString()}
      fallback={<p role="status">Cargando módulo…</p>}
    >
      {delegated &&
        Object.hasOwn(platformModules, tab) &&
        !platformAllows(delegated, tab as PlatformModule, true) && (
          <p className="adm-empty">Acceso de consulta para este módulo.</p>
        )}
      {tab === "overview" ? (
        role === "admin" ? (
          <ExecutivePage language={language} />
        ) : (
          <Overview language={language} />
        )
      ) : tab === "users" ? (
        <Operations>
          <AdminAccounts
            role="owner"
            initialQuery={q}
            startInvitation={startInvitation}
          />
        </Operations>
      ) : tab === "profiles" ? (
        <div className="adm-stack">
          <Operations>
            <AdminAccounts
              role="contractor"
              initialQuery={q}
              initialStatus={view === "incidents" ? "suspended" : ""}
              startInvitation={startInvitation}
            />
            {view === "incidents" && <AdminGbpAlerts />}
          </Operations>
        </div>
      ) : tab === "roles" ? (
        <PlatformRolesPage />
      ) : tab === "verifications" ? (
        role === "admin" ? (
          <VerificationDashboard
            key={JSON.stringify([view, professionalId, verificationDocument])}
            language={language}
            expiryView={view === "expiring"}
            professionalId={professionalId}
            documentId={verificationDocument}
          />
        ) : (
          <Verifications language={language} />
        )
      ) : tab === "catalog" ? (
        <Catalog language={language} />
      ) : tab === "coverage" ? (
        role === "admin" ? (
          <TerritoryDashboard language={language} />
        ) : (
          <Coverage language={language} />
        )
      ) : tab === "seo" ? (
        <DirectoryDashboard initialQuery={q} />
      ) : tab === "reviews" ? (
        <Operations>
          <ModerationDashboard initialQuery={q} onlyOpen={view === "open"} initialReport={route.params.get("report") ?? ""} professionalId={professionalId} />
        </Operations>
      ) : tab === "leads" ? (
        <Operations>
          {view === "projects" ? (
            <AdminActiveProjects />
          ) : (
            <LeadDashboard initialQuery={q} professionalId={professionalId} />
          )}
        </Operations>
      ) : tab === "plans" ? (
        <Operations>
          <PlansDashboard professionalId={professionalId} initialQuery={q} />
        </Operations>
      ) : tab === "saas" ? (
        <Operations>
          <SaasDashboard initialQuery={q} />
        </Operations>
      ) : tab === "advertising" ? (
        <Operations>
          <AdvertisingDashboard initialQuery={q} />
        </Operations>
      ) : tab === "local-seo" ? (
        <div className="adm-stack">
          <LocalSeoPage
            admin
            focusTeam={route.params.get("section") === "team"}
            initialSection={route.params.get("section") ?? ""}
            initialProfessional={professionalId}
          />
          <Operations>
            <AdminGbpAlerts />
          </Operations>
        </div>
      ) : tab === "support" ? (
        <SupportDashboard initialQuery={q} waiting={view === "waiting"} policy={view === "policy"} />
      ) : tab === "integrations" ? (
        <IntegrationsPage />
      ) : tab === "crm" ? (
        <CrmDashboard initialQuery={q} />
      ) : tab === "activity" ? (
        delegated ? <Operations><AdminSecurity language={language} /></Operations> : (
          <SecurityDashboard
            initialView={view}
            account={<Operations><AdminSecurity language={language} /></Operations>}
            audit={<div className="adm-stack"><Operations><AdminAudit /></Operations><Activity language={language} /></div>}
          />
        )
      ) : tab === "settings" ? (
        <ManagementSettings language={language} />
      ) : tab === "inventory" ? (
        <Inventory language={language} />
      ) : tab === "team" ? (
        <Team language={language} />
      ) : user?.demo ? (
        <Seed language={language} />
      ) : (
        <Missing language={language} />
      )}
    </Suspense>
  );
}
