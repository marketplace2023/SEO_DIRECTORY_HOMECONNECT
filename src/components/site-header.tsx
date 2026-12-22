import { useState } from "react";
import {
  PiArrowUpRight,
  PiCaretDown,
  PiHeart,
  PiShoppingCart,
  PiUserCircle,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { publicCategories as categories } from "@/data/catalog";
import { useCart } from "@/domain/cart";
import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { NotificationBell } from "./notification-bell";
import { ContractorNotices } from "./dashboard/contractor-notices";
import { credentialDate } from "@/domain/credentials";
import { SessionPortalLink } from "@/auth/session-portal-link";
import "@/styles/customer-actions.css";
import "@/styles/home-entry.css";
import "@/styles/market-home.css";

export function SiteHeader({
  language,
  onLanguage,
  path,
  onNavigate,
}: {
  language: Language;
  onLanguage: (value: Language) => void;
  path: string;
  onNavigate: (path: string) => void;
}) {
  const es = language === "es";
  const servicesActive = /^\/(?:categories|catalog|services)(?:\/|$)/.test(
    path,
  );
  const { user, logout } = useAuth();
  const { state } = useStore();
  const { items } = useCart();
  const showCart =
    user?.role === "owner" &&
    (items.length > 0 ||
      path.startsWith("/workspace/owner") ||
      path === "/cart");
  const [menu, setMenu] = useState<"services" | "resources" | null>(null);
  const actions = [
    {
      href:
        user?.role === "contractor"
          ? "/favorites"
          : "/workspace/owner/favorites",
      label: es ? "Favoritos" : "Favorites",
      Icon: PiHeart,
      count: state.favorites.length,
    },
    {
      href: "/cart",
      label: es ? "Carrito" : "Cart",
      Icon: PiShoppingCart,
      count: items.length,
    },
  ];
  return (
    <header className="site-header market-header">
      <div className="site-container header-inner">
        <Brand
          language={language}
          onClick={() => {
            setMenu(null);
            if (path === "/") window.scrollTo({ top: 0 });
            onNavigate("/");
          }}
        />
        <nav
          className="main-nav"
          aria-label={es ? "Navegación principal" : "Main navigation"}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node))
              setMenu(null);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || !menu) return;
            event.currentTarget
              .querySelector<HTMLButtonElement>(
                `[aria-controls="header-${menu}-menu"]`,
              )
              ?.focus();
            setMenu(null);
          }}
        >
          <div className="header-services">
            <button
              type="button"
              aria-expanded={menu === "services"}
              aria-controls="header-services-menu"
              aria-current={servicesActive ? "page" : undefined}
              className={servicesActive ? "is-active" : undefined}
              onClick={() => setMenu(menu === "services" ? null : "services")}
            >
              {es ? "Servicios" : "Services"} <PiCaretDown aria-hidden="true" />
            </button>
            {menu === "services" && (
              <div className="header-services-menu" id="header-services-menu">
                <a
                  className="header-all-services"
                  href="#/categories"
                  onClick={() => setMenu(null)}
                >
                  {es
                    ? "Categorías y subcategorías"
                    : "Categories and subcategories"}
                  <PiArrowUpRight aria-hidden="true" />
                </a>
                <a href="#/catalog" onClick={() => setMenu(null)}>
                  {es ? "Catálogo de servicios" : "Service catalog"}
                </a>
                <div>
                  {categories.map((category) => (
                    <a
                      key={category.id}
                      href={`#/categories/${category.id}`}
                      onClick={() => setMenu(null)}
                    >
                      {category.name[language]}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
          <a
            href="#/professionals"
            onClick={() => setMenu(null)}
            aria-current={path === "/professionals" ? "page" : undefined}
          >
            {es ? "Buscar profesionales" : "Find a pro"}
          </a>
          <button
            type="button"
            onClick={() => {
              setMenu(null);
              if (path === "/")
                document
                  .getElementById("home-projects")
                  ?.scrollIntoView({ block: "start" });
              else onNavigate("/?section=projects");
            }}
          >
            {es ? "Proyectos" : "Projects"}
          </button>
          <div className="market-header-resources">
            <button
              type="button"
              aria-expanded={menu === "resources"}
              aria-controls="header-resources-menu"
              onClick={() => setMenu(menu === "resources" ? null : "resources")}
            >
              {es ? "Recursos" : "Resources"} <PiCaretDown aria-hidden="true" />
            </button>
            {menu === "resources" && (
              <div id="header-resources-menu">
                <a href="#/resources" onClick={() => setMenu(null)}>
                  {es ? "Guías para propietarios" : "Homeowner guides"}
                </a>
                <a
                  href="#/resources/credenciales"
                  onClick={() => setMenu(null)}
                >
                  {es ? "Verificar credenciales" : "Check credentials"}
                </a>
                <a href="#/areas" onClick={() => setMenu(null)}>
                  {es ? "Explorar por zona" : "Explore by area"}
                </a>
                <a href="#/coverage" onClick={() => setMenu(null)}>
                  {es ? "Mapa de profesionales" : "Professional map"}
                </a>
              </div>
            )}
          </div>
        </nav>
        <div className="header-actions">
          {user && (
            <>
              {user.role === "contractor" ? (
                <ContractorNotices
                  language={language}
                  today={credentialDate()}
                  marketplace
                  onOpen={() => setMenu(null)}
                />
              ) : (
                <NotificationBell
                  key={path}
                  language={language}
                  onOpen={() => setMenu(null)}
                />
              )}
              {actions
                .filter(({ href }) => href !== "/cart" || showCart)
                .map(({ href, label, Icon, count }) => (
                  <button
                    type="button"
                    className="header-icon-action"
                    key={href}
                    title={label}
                    aria-label={label + (count ? ` (${count})` : "")}
                    onClick={() => {
                      setMenu(null);
                      onNavigate(href);
                    }}
                  >
                    <Icon aria-hidden="true" />
                    {count > 0 && (
                      <span className="header-action-count" aria-hidden="true">
                        {count > 99 ? "99+" : count}
                      </span>
                    )}
                  </button>
                ))}
            </>
          )}
          <div
            className="language-switch home-language"
            role="group"
            aria-label="Idioma / Language"
          >
            <button
              type="button"
              lang="en"
              aria-label="English"
              aria-pressed={!es}
              onClick={() => onLanguage("en")}
            >
              EN
            </button>
            <span aria-hidden="true">/</span>
            <button
              type="button"
              lang="es"
              aria-label="Español"
              aria-pressed={es}
              onClick={() => onLanguage("es")}
            >
              ES
            </button>
          </div>
          {user?.role === "contractor" ? (
            <Button asChild variant="ghost" className="account-button">
              <SessionPortalLink
                target="contractor"
                route="/workspace/contractor"
                language={language}
                aria-label={es ? "Mi cuenta" : "My account"}
              >
                <PiUserCircle className="size-6" aria-hidden="true" />
                <span>{user.name.split(" ")[0]}</span>
              </SessionPortalLink>
            </Button>
          ) : (
            <Button
              variant="ghost"
              className="account-button"
              onClick={() => onNavigate(user ? "/workspace/owner" : "/login")}
              aria-label={
                user
                  ? es
                    ? "Mi cuenta"
                    : "My account"
                  : es
                    ? "Iniciar sesión"
                    : "Log in"
              }
            >
              {user && <PiUserCircle className="size-6" aria-hidden="true" />}
              <span>
                {user
                  ? user.name.split(" ")[0]
                  : es
                    ? "Inicia sesión"
                    : "Log in"}
              </span>
            </Button>
          )}
          {user && (
            <button
              className="web-signout"
              aria-label={es ? "Cerrar sesión" : "Sign out"}
              onClick={() => void logout().finally(() => onNavigate("/"))}
            >
              {es ? "Salir" : "Sign out"}
            </button>
          )}
          <a className="header-business-cta" href="#/register?role=contractor">
            {es ? "Registra tu negocio gratis" : "List your business"}
          </a>
        </div>
      </div>
    </header>
  );
}
