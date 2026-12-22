import { SupportPanel } from "./pilot-panels";
import { OwnerSearch } from "./owner-search";
import { OwnerOverview } from "./owner-overview";
import { OwnerSettingsPage } from "./owner-settings";
import { useState } from "react";
import { CompareProfessionals } from "./owner-compare";
import { OwnerReviews } from "./owner-reviews";
import "./owner-menu.css";
import {
  PiHouse,
  PiMagnifyingGlass,
  PiUsers,
  PiFiles,
  PiCalendarBlank,
  PiShieldCheck,
  PiCreditCard,
  PiStar,
  PiSealCheckFill,
  PiCaretDown,
  PiGear,
  PiClipboardText,
  PiFolderOpen,
  PiHeart,
  PiChatCircleDots,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { VerificationNotice } from "@/auth/email-pages";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { navigate, type Route } from "@/lib/navigation";
import type { Language } from "@/domain/types";
import { PageTitle, copy } from "./primitives";
import { Missing } from "./public-pages";
import { OwnerBilling } from "./owner-billing";
import { OwnerDocuments } from "./owner-documents";
import { OwnerApprovals } from "./owner-approvals";
import { OwnerAgenda } from "./owner-agenda";
import { OwnerProjects } from "./owner-projects";
import { OwnerQuotes } from "./owner-quotes";
import { OwnerRequests } from "./owner-requests";
import { RequestList, RequestDetail, Projects } from "./workflows";
import { RequestForm } from "./request-page";
import { Messages, CoveragePanel } from "./operations";
const sections = [
  { key: "overview", es: "Inicio", en: "Home", icon: PiHouse },
  {
    key: "search",
    es: "Buscar contratistas",
    en: "Find contractors",
    icon: PiMagnifyingGlass,
  },
  {
    key: "compare",
    es: "Comparar perfiles",
    en: "Compare profiles",
    icon: PiUsers,
  },
  { key: "favorites", es: "Favoritos", en: "Favorites", icon: PiHeart },
  { key: "requests", es: "Solicitudes", en: "Requests", icon: PiClipboardText },
  { key: "quotes", es: "Presupuestos", en: "Estimates", icon: PiClipboardText },
  {
    key: "projects",
    es: "Mis proyectos",
    en: "My projects",
    icon: PiFolderOpen,
  },
  { key: "agenda", es: "Agenda", en: "Schedule", icon: PiCalendarBlank },
  { key: "messages", es: "Mensajes", en: "Messages", icon: PiChatCircleDots },
  {
    key: "approvals",
    es: "Aprobaciones",
    en: "Approvals",
    icon: PiShieldCheck,
  },
  {
    key: "billing",
    es: "Pagos y facturas",
    en: "Payments and invoices",
    icon: PiCreditCard,
  },
  { key: "documents", es: "Documentos", en: "Documents", icon: PiFiles },
  { key: "reviews", es: "Reseñas", en: "Reviews", icon: PiStar },
  {
    key: "settings",
    es: "Perfil y seguridad",
    en: "Profile and security",
    icon: PiGear,
  },
];

function OwnerRequestSection({ route, language }: { route: Route; language: Language }) {
  const { user } = useAuth();
  const t = copy(language);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);
  const open = route.params.get("new") === "1";
  function close() {
    window.location.replace("#/workspace/owner/requests");
  }
  return (
    <>
      {created && !open && (
        <p className="eco-success" role="status">
          {t("Solicitud enviada. Ya aparece en Mis solicitudes.", "Request submitted. You can find it in My requests.")}
        </p>
      )}
      <RequestList language={language} />
      <OwnerRequests language={language} />
      <Dialog open={open} onOpenChange={(next) => { if (!next && !submitting) close(); }}>
        <DialogContent
          className="max-w-2xl gap-4"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            document.getElementById("owner-new-request")?.focus();
          }}
        >
          <div className="pr-10">
            <DialogTitle className="text-xl font-bold">{t("Solicitar nuevo servicio", "Request a new service")}</DialogTitle>
            <DialogDescription className="mt-1 text-sm text-slate-600">
              {t("Elige el servicio y describe el trabajo que necesitas.", "Choose a service and describe the work you need.")}
            </DialogDescription>
          </div>
          {user?.emailVerified ? (
            <RequestForm
              route={route}
              language={language}
              onSubmittingChange={setSubmitting}
              onCreated={() => {
                setCreated(true);
                close();
              }}
            />
          ) : <VerificationNotice language={language} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function Workspace({
  route,
  language,
}: {
  route: Route;
  language: Language;
}) {
  const { user } = useAuth(),
    t = copy(language);
  const [, root, role, tab = "overview", id, ...rest] = route.path.split("/");
  const [menuOpen, setMenuOpen] = useState(false);
  if (
    root !== "workspace" ||
    role !== "owner" ||
    rest.length ||
    !(
      sections.some((s) => s.key === tab) ||
      ["support", "coverage"].includes(tab)
    ) ||
    (id && !["requests", "projects"].includes(tab))
  )
    return <Missing language={language} />;
  return (
    <>
      <PageTitle
        eyebrow={t("MI CUENTA", "MY ACCOUNT")}
        title={t("Panel del consumidor", "Consumer dashboard")}
        description={
          user?.name +
          " · " +
          t(
            "Tus solicitudes, presupuestos y proyectos.",
            "Your requests, quotes and projects.",
          )
        }
      />
      <div className="workspace-shell workspace-owner">
        <nav
          className="workspace-tabs owner-menu"
          data-expanded={menuOpen}
          aria-label={t("Secciones del espacio", "Workspace sections")}
        >
          <div className="owner-identity">
            <span className="owner-avatar" aria-hidden="true">
              {user?.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((part) => part[0])
                .join("")
                .toUpperCase()}
            </span>
            <div>
              <strong>{user?.name}</strong>
              <small>
                {t("Consumidor", "Consumer")}{" "}
                {user?.emailVerified && (
                  <PiSealCheckFill
                    aria-label={t("Correo verificado", "Verified email")}
                    role="img"
                  />
                )}
              </small>
            </div>
          </div>
          <button
            className="owner-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="owner-sections"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {t("Menú del perfil", "Profile menu")} <PiCaretDown />
          </button>
          <div className="owner-sections" id="owner-sections">
            {sections.map((item) => (
              <button
                key={item.key}
                aria-label={item[language]}
                aria-current={item.key === tab ? "page" : undefined}
                className={item.key === tab ? "selected" : ""}
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/workspace/owner/" + item.key);
                }}
              >
                <item.icon />
                {item[language]}
              </button>
            ))}
          </div>
        </nav>
        <div className="workspace-content">
          {tab === "support" && <SupportPanel />}
          {tab === "settings" && user && <OwnerSettingsPage key={user.id} language={language} user={user} />}
          {tab === "search" && (
            <OwnerSearch route={route} language={language} />
          )}
          {tab === "compare" && <CompareProfessionals route={route} language={language} />}
          {tab === "reviews" && <OwnerReviews key={user?.id} language={language} />}
          {tab === "quotes" && <OwnerQuotes route={route} language={language} />}
          {tab === "approvals" && <OwnerApprovals language={language} />}
          {tab === "documents" && <OwnerDocuments key={user?.id} language={language} />}
          {tab === "billing" && <OwnerBilling key={user?.id + ":" + route.params.toString()} language={language}
            projectId={route.params.get("project") ?? undefined} invoiceId={route.params.get("invoice") ?? undefined} />}
          {tab === "agenda" && user && <OwnerAgenda key={user.id} ownerId={user.id} language={language} />}
          {tab === "overview" && <OwnerOverview language={language} />}
          {tab === "requests" &&
            (id ? (
              <RequestDetail key={id} id={id} language={language} selectedProposal={route.params.get("proposal")} />
            ) : (
              <OwnerRequestSection route={route} language={language} />
            ))}
          {tab === "projects" && (id ? <Projects id={id} language={language} /> : <OwnerProjects language={language} />)}
          {tab === "messages" && <Messages route={route} language={language} />}
          {tab === "coverage" && <CoveragePanel language={language} />}
          {tab === "favorites" && <CompareProfessionals favoritesOnly route={route} language={language} />}
        </div>
      </div>
    </>
  );
}
