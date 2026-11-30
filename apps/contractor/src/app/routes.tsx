import { ReviewsPage } from "../modules/reviews/reviews-page";
import { SupportPanel } from "@/components/ecosystem/pilot-panels";
import { GooglePage } from "../modules/google/google-page";
import { lazy, Suspense } from "react";
import {
  PiHouse,
  PiUsers,
  PiCalendarBlank,
  PiFunnel,
  PiCalculator,
  PiListBullets,
  PiChartBar,
  PiMegaphone,
  PiStar,
  PiInvoice,
  PiShieldCheck,
  PiUserGear,
  PiAddressBook,
  PiClipboardText,
  PiFolderOpen,
  PiIdentificationCard,
  PiGear,
} from "react-icons/pi";
import type { Language } from "@/domain/types";
import type { Route } from "@/lib/navigation";
import { Missing } from "@/components/ecosystem/public-pages";
import { useAuth } from "@/auth/auth-provider";
import { Empty, copy } from "@/components/ecosystem/primitives";
import {
  ContractorRecords,
  ContractorAccess,
} from "../modules/operations/contractor-records";
const Overview = lazy(() =>
  import("../modules/overview/overview-page").then((m) => ({
    default: m.OverviewPage,
  })),
);
const LocalSeoPage = lazy(() =>
  import("@/modules/local-seo/local-seo-page").then((module) => ({
    default: module.LocalSeoPage,
  })),
);
const Opportunities = lazy(() =>
  import("../modules/opportunities/opportunities-page").then((m) => ({
    default: m.OpportunitiesPage,
  })),
);
const Proposals = lazy(() =>
  import("../modules/proposals/proposals-page").then((m) => ({
    default: m.ProposalsPage,
  })),
);
const Projects = lazy(() =>
  import("../modules/projects/projects-page").then((m) => ({
    default: m.ProjectsPage,
  })),
);
const Profile = lazy(() =>
  import("../modules/profile/profile-page").then((m) => ({
    default: m.ProfileEditor,
  })),
);
const Messages = lazy(() =>
  import("../modules/messages/messages-page").then((m) => ({
    default: m.MessagesPage,
  })),
);
const Coverage = lazy(() =>
  import("../modules/coverage/coverage-page").then((m) => ({
    default: m.CoveragePage,
  })),
);
const Leads = lazy(() =>
  import("../modules/operations/leads-page").then((m) => ({
    default: m.LeadsPage,
  })),
);
const Crm = lazy(() =>
  import("../modules/operations/crm-page").then((m) => ({
    default: m.CrmPage,
  })),
);
const Agenda = lazy(() =>
  import("../modules/operations/contractor-agenda").then((m) => ({
    default: m.ContractorAgenda,
  })),
);
const Account = lazy(() =>
  import("../modules/account/account-page").then((m) => ({
    default: m.AccountPage,
  })),
);
export const contractorModules = [
  { key: "overview", es: "Inicio", en: "Home", icon: PiHouse },
  { key: "leads", es: "Leads", en: "Leads", icon: PiFunnel },
  { key: "crm", es: "CRM", en: "CRM", icon: PiAddressBook },
  { key: "agenda", es: "Agenda", en: "Schedule", icon: PiCalendarBlank },
  {
    key: "requests",
    es: "Solicitudes recibidas",
    en: "Incoming requests",
    icon: PiClipboardText,
  },
  {
    key: "proposals",
    es: "Cotizaciones",
    en: "Estimates",
    icon: PiClipboardText,
  },
  {
    key: "apu",
    es: "Motor APU",
    en: "Unit price analysis",
    icon: PiCalculator,
  },
  {
    key: "catalog",
    es: "Catálogo de partidas",
    en: "Work item catalog",
    icon: PiListBullets,
  },
  { key: "projects", es: "Proyectos", en: "Projects", icon: PiFolderOpen },
  { key: "clients", es: "Clientes", en: "Clients", icon: PiUsers },
  {
    key: "valuations",
    es: "Avances y valuaciones",
    en: "Progress and valuations",
    icon: PiChartBar,
  },
  {
    key: "local-seo",
    es: "Marketing / SEO local",
    en: "Marketing / local SEO",
    icon: PiMegaphone,
  },
  {
    key: "profile",
    es: "Perfil público",
    en: "Public profile",
    icon: PiIdentificationCard,
  },
  { key: "reviews", es: "Reseñas", en: "Reviews", icon: PiStar },
  { key: "billing", es: "Facturación", en: "Billing", icon: PiInvoice },
  {
    key: "credentials",
    es: "Licencias y seguros",
    en: "Licenses and insurance",
    icon: PiShieldCheck,
  },
  {
    key: "permissions",
    es: "Usuarios y permisos",
    en: "Users and permissions",
    icon: PiUserGear,
  },
  { key: "account", es: "Configuración", en: "Settings", icon: PiGear },
];
const secondaryTabs: Record<string, string> = {
  messages: "crm",
  google: "local-seo",
  coverage: "profile",
  support: "account",
};

export function contractorMenuKey(tab: string) {
  return Object.hasOwn(secondaryTabs, tab) ? secondaryTabs[tab] : tab;
}

const Credentials = lazy(() =>
  import("../modules/profile/profile-page").then((m) => ({
    default: m.ContractorCredentials,
  })),
);
const EstimateTools = lazy(() =>
  import("../modules/proposals/estimate-workspace").then((m) => ({
    default: m.EstimateWorkspacePanel,
  })),
);
const Apu = lazy(() =>
  import("../modules/proposals/apu-page").then((m) => ({ default: m.ApuPage })),
);
const WorkCatalog = lazy(() =>
  import("../modules/proposals/work-catalog-page").then((m) => ({
    default: m.WorkCatalogPage,
  })),
);
export function ContractorRoutes({
  route,
  language,
  professionalId,
}: {
  route: Route;
  language: Language;
  professionalId: string;
}) {
  const { user } = useAuth();
  const t = copy(language);
  const leadAction = route.params.get("action");
  const [, root, role, tab = "overview", id, ...rest] = route.path.split("/");
  if (
    root !== "workspace" ||
    role !== "contractor" ||
    rest.length ||
    !contractorModules.some((m) => m.key === contractorMenuKey(tab)) ||
    (id && !["requests", "projects"].includes(tab))
  )
    return <Missing language={language} />;
  return (
    <Suspense fallback={<p role="status">Cargando módulo…</p>}>
      {tab === "local-seo" ? (
        <>
          <a className="text-link" href="#/workspace/contractor/google">
            Google Business Profile
          </a>
          <LocalSeoPage />
        </>
      ) : tab === "reviews" ? (
        <ReviewsPage />
      ) : tab === "support" ? (
        <SupportPanel />
      ) : tab === "google" ? (
        <GooglePage />
      ) : tab === "overview" ? (
        <Overview language={language} />
      ) : tab === "requests" ? (
        <Opportunities id={id} language={language} />
      ) : tab === "proposals" ? (
        <Proposals
          key={professionalId}
          language={language}
          requestId={route.params.get("request") ?? undefined}
          estimateId={route.params.get("estimate") ?? undefined}
          createEstimate={route.params.get("new") === "1"}
        />
      ) : tab === "projects" ? (
        <Projects id={id} language={language} />
      ) : tab === "leads" ? (
        <Leads
          key={professionalId + ":" + route.params.toString()}
          language={language}
          initialRequest={route.params.get("request") ?? undefined}
          initialAction={
            leadAction === "visit" || leadAction === "note"
              ? leadAction
              : undefined
          }
        />
      ) : tab === "crm" ? (
        <Crm key={professionalId} language={language} />
      ) : tab === "agenda" ? (
        <Agenda key={professionalId} language={language} />
      ) : tab === "clients" ? (
        <ContractorRecords key={professionalId} language={language} />
      ) : tab === "apu" ||
        tab === "catalog" ||
        tab === "valuations" ||
        tab === "billing" ? (
        user?.professionalId === professionalId ? (
          tab === "apu" ? (
            <Apu
              key={professionalId + ":" + (route.params.get("item") ?? "")}
              language={language}
              itemId={route.params.get("item") ?? undefined}
            />
          ) : tab === "catalog" ? (
            <WorkCatalog key={professionalId} language={language} />
          ) : (
            <EstimateTools
              key={`${professionalId}-${tab}`}
              language={language}
              initialStage={tab === "valuations" ? "valuation" : "billing"}
            />
          )
        ) : (
          <Empty
            title={t(
              "Selecciona el perfil vinculado a tu cuenta para consultar este módulo.",
              "Choose the profile linked to your account to open this module.",
            )}
          />
        )
      ) : tab === "credentials" ? (
        <Credentials key={professionalId} language={language} />
      ) : tab === "permissions" ? (
        <ContractorAccess language={language} />
      ) : tab === "profile" ? (
        <Profile key={`${professionalId}-${language}`} language={language} />
      ) : tab === "messages" ? (
        <Messages route={route} language={language} />
      ) : tab === "coverage" ? (
        <Coverage language={language} />
      ) : (
        <Account language={language} />
      )}
    </Suspense>
  );
}
