import { useEffect, useState, type ReactNode } from "react";
import type { IconType } from "react-icons";
import { PiArrowUpRight, PiList, PiX, PiSignOut } from "react-icons/pi";
import { Brand } from "@/components/brand";
import { GoogleNotice } from "./google-notice";
import { VerificationNotice } from "@/auth/email-pages";
import { useAuth } from "@/auth/auth-provider";
import { useStore } from "@/domain/store";
import { SessionPortalLink } from "@/auth/session-portal-link";
import { navigate } from "@/lib/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import type { Language } from "@/domain/types";
export type SidebarItem = {
  key: string;
  label: string;
  icon: IconType;
  badge?: number;
};
export function DashboardFrame({
  application,
  title,
  icon: Icon,
  language,
  onLanguage,
  items,
  active,
  path,
  sidebarIdentity,
  dashboardTheme,
  notices,
  toolbar,
  children,
}: {
  application: "contractor" | "admin";
  title: string;
  icon: IconType;
  language: Language;
  onLanguage: (language: Language) => void;
  items: SidebarItem[];
  active: string;
  path: string;
  sidebarIdentity?: ReactNode;
  dashboardTheme?: "light" | "dark";
  notices?: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  const { user, logout } = useAuth(),
    { syncError, storageError } = useStore();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [active, path]);
  return (
    <div
      className={`portal-application portal-${application}${open ? " sidebar-open" : ""}`}
      data-application={application}
      data-theme={dashboardTheme}
    >
      <header className="portal-header">
        <div className="site-container portal-header-inner">
          <button
            className="portal-menu-toggle"
            aria-label={language === "en" ? (open ? "Close menu" : "Open menu") : (open ? "Cerrar menú" : "Abrir menú")}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <PiX /> : <PiList />}
          </button>
          <Brand language={language} onClick={() => navigate(path)} />
          <span className="portal-product">
            <Icon />
            {title}
          </span>
          {toolbar}
          <div className="portal-header-actions">
            {application === "contractor" && user && user.contractorPreferences?.inApp !== false && (
              <GoogleNotice key={user.id} language={language} />
            )}
            {notices}
            <label>
              <span className="sr-only">Idioma / Language</span>
              <select
                value={language}
                onChange={(event) => onLanguage(event.target.value as Language)}
              >
                <option value="es">ES</option>
                <option value="en">EN</option>
              </select>
            </label>
            <SessionPortalLink
              target="web"
              route="/"
              language={language}
              aria-label={
                language === "es"
                  ? "Volver al marketplace"
                  : "Back to marketplace"
              }
            >
              <span className="portal-return-label">
                {language === "es"
                  ? "Volver al marketplace"
                  : "Back to marketplace"}
              </span>
              <PiArrowUpRight />
            </SessionPortalLink>
            <button
              className="portal-logout"
              onClick={() =>
                void logout().finally(() => {
                  window.location.hash = "/login";
                })
              }
              aria-label={language === "en" ? "Sign out" : "Cerrar sesión"}
            >
              <PiSignOut />
              <span>{language === "en" ? "Sign out" : "Cerrar sesión"}</span>
            </button>
          </div>
        </div>
      </header>
      {open && (
        <button
          className="portal-sidebar-backdrop"
          aria-label={language === "en" ? "Close sidebar" : "Cerrar menú lateral"}
          onClick={() => setOpen(false)}
        />
      )}
      <main className="site-container portal-main" id="main-content">
        <nav
          className="workspace-tabs dashboard-sidebar"
          aria-label={
            language === "es" ? "Secciones del espacio" : "Workspace sections"
          }
        >
          {sidebarIdentity ?? (
            <div className="sidebar-account">
              <span>{user?.name.slice(0, 2).toUpperCase()}</span>
              <div>
                <strong>{user?.name}</strong>
                <small>{user?.email}</small>
              </div>
            </div>
          )}
          {!sidebarIdentity && <Separator className="my-3" />}
          {!sidebarIdentity && (
            <p className="mb-3 px-3 text-[10px] font-semibold tracking-[.14em] text-neutral-400 uppercase">
              {language === "es" ? "Tu espacio de trabajo" : "Your workspace"}
            </p>
          )}
          <ScrollArea className="min-h-0 flex-1">
            <div
              className={
                sidebarIdentity ? "contractor-menu-items" : "space-y-1 pr-2"
              }
            >
              {items.map((item) => (
                <Button
                  variant="ghost"
                  key={item.key}
                  onClick={() => {
                    setOpen(false);
                    navigate(`${path}/${item.key}`);
                  }}
                  aria-label={item.label}
                  aria-current={item.key === active ? "page" : undefined}
                  className={`h-auto w-full justify-start gap-3 rounded-lg px-3 py-3 text-left text-[13px] font-medium ${item.key === active ? "selected bg-accent text-accent-foreground hover:bg-accent" : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"}`}
                >
                  <item.icon />
                  {item.label}
                  {!!item.badge && (
                    <Badge
                      variant="secondary"
                      className="ml-auto rounded-md px-1.5 py-0 text-[10px]"
                    >
                      {item.badge}
                    </Badge>
                  )}
                </Button>
              ))}
            </div>
          </ScrollArea>
        </nav>
        {syncError && (
          <p role="alert" className="eco-error">
            {language === "en" ? "The data service is unavailable." : "No hay conexión con el servicio local de datos."}
          </p>
        )}
        {storageError && (
          <p role="alert" className="eco-error">
            {language === "en" ? "This browser cannot save changes." : "Este navegador no permite guardar cambios."}
          </p>
        )}
        <div className={`workspace-content workspace-${application}`}>
          <VerificationNotice language={language} />
          {children}
        </div>
      </main>
      <footer className="portal-footer site-container">
        <span>HOME CONNECT · {title}</span>
        {import.meta.env.DEV && user?.demo && (
          <span>{language === "en" ? "Local prototype · Sample data" : "Prototipo local · Datos de prueba"}</span>
        )}
      </footer>
    </div>
  );
}
