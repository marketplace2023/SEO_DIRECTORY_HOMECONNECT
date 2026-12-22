import { useEffect, lazy, Suspense, type ReactNode } from "react";
import { PiShieldCheck } from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { useStore } from "@/domain/store";
import { verificationBadgeKinds, verificationBadgeNames } from "@/domain/credentials";
import { DashboardFrame } from "@/components/dashboard/dashboard-frame";
import { PageTitle } from "@/components/ecosystem/primitives";
import { type Route } from "@/lib/navigation";
import {
  platformAllows,
  platformModules,
  type PlatformModule,
} from "@/domain/platform-roles";
import { roleNames, type Language, type Role } from "@/domain/types";
import {
  AdminRoutes,
  adminModules,
  ManagementArea,
  managementSections,
} from "../app/routes";
import { AdminOperationsProvider, useAdminOperations } from "../modules/operations/admin-provider";
import { defaultPlatformConfiguration } from "@/domain/platform-configuration";
import { AdminSearch, linkTo } from "../modules/operations/admin-components";
import { PiBell, PiQuestion } from "react-icons/pi";
import "./admin-layout.css";
const LocalSeoPage = lazy(() =>
  import("@/modules/local-seo/local-seo-page").then((m) => ({
    default: m.LocalSeoPage,
  })),
);
function PlatformAppearance({ children, onLanguage }: { children: ReactNode; onLanguage: (value: Language) => void }) {
  const { data } = useAdminOperations();
  const config = data?.configuration ?? defaultPlatformConfiguration;
  const savedLanguage = data?.configuration?.language;
  useEffect(() => {
    if (savedLanguage) onLanguage(savedLanguage);
  }, [savedLanguage, onLanguage]);
  return <div className="adm-platform-appearance" data-accent={config.accent}>{children}</div>;
}
function PlatformName() {
  const { data } = useAdminOperations();
  const name = data?.configuration?.name;
  return name && name !== defaultPlatformConfiguration.name ? <strong className="adm-platform-name">{name}</strong> : null;
}
function MaintenanceNotice() {
  const { data } = useAdminOperations();
  return data?.configuration?.maintenance ? <aside className="adm-maintenance"><strong>Mantenimiento</strong><span>{data.configuration.maintenance}</span></aside> : null;
}
function AdminNotices({ pending, language }: { pending: number; language: Language }) {
  const { data } = useAdminOperations();
  const { state } = useStore();
  const rules = data?.configuration?.notifications ?? defaultPlatformConfiguration.notifications;
  const notices = [
    { name: "Documentos pendientes", count: pending, enabled: rules.verification, href: linkTo("verifications") },
    { name: "Tickets en espera", count: data?.tickets.filter(({ status }) => status === "open").length ?? 0, enabled: rules.support, href: linkTo("support", { view: "waiting" }) },
    { name: "Incidencias de Google Business Profile", count: data?.googleIssues ?? 0, enabled: rules.google, href: linkTo("local-seo") },
  ].filter(({ enabled }) => enabled);
  const reviews = rules.verification
    ? state.professionals.flatMap((person) =>
        person.credentials.flatMap((document) => {
          const kind = verificationBadgeKinds.find((key) => key === document.details?.kind);
          if (!kind || document.status !== "pending" || !document.details) return [];
          return [{
            person,
            document,
            kind,
            revision: document.details.revision,
            href: linkTo("verifications", { professional: person.id, document: document.id }),
          }];
        }),
      ).sort((a, b) => b.revision.localeCompare(a.revision)).slice(0, 5)
    : [];
  function closeMenu(event: React.MouseEvent<HTMLAnchorElement>) {
    const menu = event.currentTarget.closest("details");
    if (menu) menu.open = false;
  }
  return <div className="adm-header-links">
    {notices.length > 0 && <details className="adm-notice-menu">
      <summary aria-label="Notificaciones administrativas"><PiBell />{notices.some(({ count }) => count > 0) && <i />}</summary>
      <div>
        {notices.map(({ name, count, href }) => <a href={href} key={name} onClick={closeMenu}><span>{name}</span><strong>{count}</strong></a>)}
        {reviews.length > 0 && (
          <section aria-label={language === "es" ? "Insignias pendientes de verificar" : "Badges pending verification"} className="adm-notice-credentials">
            {reviews.map(({ document, person, kind, href }) => (
              <a href={href} key={href} onClick={closeMenu}>
                <span>
                  <strong>{verificationBadgeNames[kind][language]} · {person.name}</strong>
                  <small>{document.name[language]}</small>
                </span>
              </a>
            ))}
          </section>
        )}
      </div>
    </details>}
    <a href={linkTo("support")} aria-label="Ayuda y soporte"><PiQuestion /></a>
  </div>;
}
export function AdminLayout({
  route,
  language,
  onLanguage,
  onDefaultLanguage,
}: {
  route: Route;
  language: Language;
  onLanguage: (language: Language) => void;
  onDefaultLanguage: (language: Language) => void;
}) {
  const { user } = useAuth(),
    { state, role, setRole } = useStore();
  const target = route.path.split("/")[2] as Role,
    tab = route.path.split("/")[3] || "overview";
  const delegated = user?.platformAccess;
  const selected = !delegated && managementSections[target] ? target : "admin";
  const canSee = (key: string) =>
    !delegated ||
    key === "overview" ||
    key === "activity" ||
    (Object.hasOwn(platformModules, key) &&
      platformAllows(delegated, key as PlatformModule));
  useEffect(() => {
    if (role !== selected) setRole(selected);
  }, [selected, role, setRole]);
  const pending = state.professionals.reduce(
    (n, p) => n + p.credentials.filter((c) => c.status === "pending").length,
    0,
  );
  if (user?.role === "seo")
    return (
      <DashboardFrame
        application="admin"
        title="Equipo SEO"
        icon={PiShieldCheck}
        language={language}
        onLanguage={onLanguage}
        items={[{ key: "local-seo", label: "SEO local", icon: PiShieldCheck }]}
        active="local-seo"
        path="/workspace/admin"
      >
        <Suspense fallback={<p role="status">Cargando centro SEO…</p>}>
          <LocalSeoPage admin />
        </Suspense>
      </DashboardFrame>
    );
  return (
    <AdminOperationsProvider key={JSON.stringify(delegated) ?? "master"}>
      <PlatformAppearance onLanguage={onDefaultLanguage}>
      <DashboardFrame
        application="admin"
        title={
          delegated?.name ??
          (language === "es" ? "Superadministrador" : "Super administrator")
        }
        icon={PiShieldCheck}
        language={language}
        onLanguage={onLanguage}
        items={adminModules
          .filter(
            (m) =>
              managementSections[selected]?.includes(m.key) && canSee(m.key),
          )
          .map((m) => ({
            ...m,
            label: m[language],
            badge: m.key === "verifications" ? pending : undefined,
          }))}
        active={tab}
        path={`/workspace/${selected}`}
        toolbar={
          selected === "admin" &&
          !delegated && <><PlatformName /><AdminSearch language={language} /></>
        }
        notices={
          selected === "admin" &&
          !delegated && <AdminNotices pending={pending} language={language} />
        }
        sidebarIdentity={
          selected === "admin" && (
            <div className="sidebar-account adm-identity">
              <span>{user?.name.slice(0, 2).toUpperCase()}</span>
              <div>
                <strong>{user?.name}</strong>
                <small>
                  {delegated?.name ??
                    (language === "es"
                      ? "Superadministrador"
                      : "Super administrator")}
                </small>
              </div>
            </div>
          )
        }
      >
        {selected === "admin" && !delegated && <MaintenanceNotice />}
        {selected !== "admin" && (
          <>
            <PageTitle
              eyebrow=""
              title={roleNames[selected][language]}
              description={`${user?.name} · ${language === "es" ? "Control y operación del directorio" : "Directory management and operations"}`}
            />
            <ManagementArea selected={selected} language={language} />
          </>
        )}
        {delegated && (target !== "admin" || !canSee(tab)) ? (
          <p role="alert">
            Tu rol no tiene acceso a esta sección.{" "}
            <a className="text-link" href={linkTo("overview")}>
              Ir a Inicio
            </a>
          </p>
        ) : role === selected ? (
          <AdminRoutes route={route} language={language} />
        ) : (
          <p role="status">Abriendo área de gestión…</p>
        )}
      </DashboardFrame>
      </PlatformAppearance>
    </AdminOperationsProvider>
  );
}
