import { Button } from "@/components/ui/button";
import { copy } from "@/components/ecosystem/primitives";
import { useEffect, useState } from "react";
import { PiCrown, PiHardHat, PiSealCheckFill, PiWarningCircle } from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { useStore } from "@/domain/store";
import { DashboardFrame } from "@/components/dashboard/dashboard-frame";
import { PageTitle } from "@/components/ecosystem/primitives";
import { navigate, type Route } from "@/lib/navigation";
import type { Language } from "@/domain/types";
import { categoryName } from "@/data/catalog";
import { profilePhoto } from "@/domain/public-profile";
import { defaultContractorPreferences } from "@/domain/contractor-settings";
import { ContractorNotices } from "@/components/dashboard/contractor-notices";
import { isUnreadMessage } from "@/domain/notifications";
import { allows, teamRoleNames, type TeamModule } from "@/domain/contractor-team";
import { credentialAlerts, credentialDate, credentialIsVerified } from "@/domain/credentials";
import {
  ContractorRoutes,
  contractorModules,
  contractorMenuKey,
} from "../app/routes";
import "./contractor-menu.css";
export function ContractorLayout({
  route,
  language,
  onLanguage,
}: {
  route: Route;
  language: Language;
  onLanguage: (language: Language) => void;
}) {
  const { user } = useAuth(),
    { state, professionalId, setProfessionalId, send, operationError } = useStore();
  const person = state.professionals.find((p) => p.id === professionalId);
  const vip = person ? hasVipAccess(person) : false;
  const t = copy(language);
  const tab = route.path.split("/")[3] || "overview";
  const module = contractorMenuKey(tab) as TeamModule;
  const permitted = allows(user, module) && !(tab === "google" && user?.team);
  const unread = allows(user, "crm")
    ? state.messages.filter((message) => message.professionalId === professionalId && isUnreadMessage(message, "contractor", user?.id)).length
    : 0;
  const readOnly = permitted && user?.team && !allows(user, module, true) && module !== "overview";
  const [today, setToday] = useState(credentialDate);
  const [systemDark, setSystemDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  const preferences = user?.contractorPreferences ?? defaultContractorPreferences;
  const theme = preferences.theme === "dark" || (preferences.theme === "system" && systemDark) ? "dark" : "light";
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const change = () => setSystemDark(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(credentialDate()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const alerts = preferences.inApp && preferences.notices.credentials && user?.professionalId === person?.id && allows(user, "credentials") ? credentialAlerts(person?.credentials ?? [], today, state.credentialAlertDays) : [];
  const compactModule =
    [
      "overview",
      "leads",
      "crm",
      "messages",
      "agenda",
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
    ].includes(tab) ||
    (tab === "requests" && !route.path.split("/")[4]);
  if (!user?.demo && professionalId !== user?.professionalId)
    return <p role="status">Preparando tu espacio profesional…</p>;
  return (
    <DashboardFrame
      application="contractor"
      dashboardTheme={theme}
      notices={<ContractorNotices language={language} today={today} />}
      title={language === "es" ? "Portal de contratistas" : "Contractor portal"}
      icon={PiHardHat}
      language={language}
      onLanguage={onLanguage}
      items={contractorModules
        .filter((m) => allows(user, contractorMenuKey(m.key) as TeamModule))
        .map((m) => ({ ...m, label: m[language], badge: m.key === "messages" ? unread : undefined }))}
      active={tab === "messages" ? tab : module}
      path="/workspace/contractor"
      sidebarIdentity={
        <div className="sidebar-account contractor-identity">
          {person?.img ? (
            <img
              src={
                person.publication === "published"
                  ? profilePhoto(person)
                  : person.img
              }
              alt=""
            />
          ) : (
            <span aria-hidden="true">
              {user?.name.slice(0, 2).toUpperCase()}
            </span>
          )}
          <div>
            <strong>{user?.name}</strong>
            <small>
              {user?.team ? teamRoleNames[user.team.role][language] : person?.name && person.name !== user?.name
                ? person.name
                : person && categoryName(person.categoryId, language)}
            </small>
          </div>
          {person?.credentials.some(
            (credential) => credentialIsVerified(credential, today),
          ) && (
            <PiSealCheckFill
              className="contractor-verified"
              role="img"
              aria-label={t("Credencial verificada", "Verified credential")}
            />
          )}
        </div>
      }
    >
      {(!compactModule || tab === "overview") && (
        <div
          className={
            tab === "overview" ? "contractor-overview-title" : undefined
          }
        >
          <PageTitle
            eyebrow=""
            title={
              language === "es"
                ? "Panel del contratista"
                : "Contractor dashboard"
            }
            description={person?.name || user?.name}
            action={
              <span
                className={`eco-badge ${person?.publication === "published" ? "published" : "pending"}`}
              >
                {person?.publication === "published"
                  ? "Ficha publicada"
                  : "Ficha en borrador"}
              </span>
            }
          />
        </div>
      )}
      {tab !== "credentials" && alerts.length > 0 && (
        <section className="contractor-credential-alert" aria-label={t("Alertas de vencimiento", "Expiry alerts")}>
          <PiWarningCircle aria-hidden="true" />
          <span>{alerts.length === 1 ? t("Tienes un documento vencido o por vencer.", "One document is expired or expiring soon.") :
            t(`Tienes ${alerts.length} documentos vencidos o por vencer.`, `${alerts.length} documents are expired or expiring soon.`)}</span>
          <a href={"#/workspace/contractor/credentials?" + new URLSearchParams({ document: alerts[0].id })}>{t("Revisar vigencias", "Review expiry dates")}</a>
        </section>
      )}
      {!permitted && <section className="eco-panel"><h2>{t("Acceso restringido", "Restricted access")}</h2>
        <p>{tab === "google" ? t("La cuenta titular administra la conexión con Google.", "The primary account manages the Google connection.") :
          t("Tu rol no tiene acceso a esta sección.", "Your role does not have access to this section.")}</p>
      </section>}
      {readOnly && <p className="contractor-credential-alert">{t("Acceso de solo lectura en este módulo.", "This module is read-only for your role.")}</p>}
      {user?.team && operationError && <p className="contractor-credential-alert" role="alert">{operationError}</p>}
      {permitted && compactModule && (person || tab === "permissions") && (
        <ContractorRoutes
          route={route}
          language={language}
          professionalId={professionalId}
          today={today}
        />
      )}
      {import.meta.env.DEV && user?.demo && (
        <div className="workspace-role-bar">
          <div className="portal-account-label">
            <span>Cuenta de demostración</span>
            <strong>{user.name}</strong>
          </div>
          <label>
            <span>Perfil de prueba</span>
            <select
              aria-label="Perfil de prueba"
              value={professionalId}
              onChange={(event) => {
                setProfessionalId(event.target.value);
                navigate("/workspace/contractor/overview");
              }}
            >
              {state.professionals.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {person && !user?.team && (
        <section
          aria-label={t("Membresía VIP", "VIP membership")}
          className="vip-membership"
          data-active={vip}
        >
          <PiCrown className="vip-crown" aria-hidden="true" />
          <div aria-live="polite">
            <h2>
              {vip
                ? t(
                    "Tu membresía VIP está activa",
                    "Your VIP membership is active",
                  )
                : person.vipRequested
                  ? t("Solicitud VIP pendiente", "VIP request pending")
                  : t(
                      "Recibe oportunidades antes de su publicación",
                      "Get opportunities before they go public",
                    )}
            </h2>
            <p>
              {vip
                ? t(
                    "En Solicitudes verás la cuenta regresiva de cada oportunidad con acceso anticipado.",
                    "In Requests you can see the countdown for each early-access opportunity.",
                  )
                : person.vipRequested
                  ? t(
                      "Administración revisará tu solicitud. Aquí verás cuándo se active tu membresía.",
                      "Administration will review your request. Your membership status will appear here.",
                    )
                  : t(
                      "Con VIP, las solicitudes generales de tu especialidad y zona aparecen antes de la apertura a los demás contratistas.",
                      "With VIP, matching requests in your area appear before they open to other contractors.",
                    )}
            </p>
          </div>
          {vip
            ? tab !== "requests" && (
                <Button
                  variant="outline"
                  onClick={() => navigate("/workspace/contractor/requests")}
                >
                  {t("Ver oportunidades", "View opportunities")}
                </Button>
              )
            : !person.vipRequested && (
                <Button onClick={() => send({ type: "requestVip" })}>
                  {t("Solicitar acceso VIP", "Request VIP access")}
                </Button>
              )}
        </section>
      )}
      {permitted && person && !compactModule && (
        <ContractorRoutes
          route={route}
          language={language}
          professionalId={professionalId}
          today={today}
        />
      )}
      {!person && <p role="status">Preparando tu ficha…</p>}
    </DashboardFrame>
  );
}
import { hasVipAccess } from "@/domain/admin-operations";
