import { isMarketplaceProfessional } from "@/domain/us-area";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  PiArrowLeft,
  PiArrowUpRight,
  PiGlobeHemisphereWest,
  PiBookOpen,
} from "react-icons/pi";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { StoreProvider, useStore } from "@/domain/store";
import { roleNames, type Language, type Role } from "@/domain/types";
import { rolePortal, workspaceHref } from "@/lib/portals";
import {
  publicCategories as categories,
  serviceName,
  publicSubcategories as subcategories,
  publicServices as services,
} from "@/data/catalog";
import { navigate, useRoute } from "@/lib/navigation";
import {
  DirectoryPage,
  ProfilePage,
  Missing,
} from "@/components/ecosystem/public-pages";
import { RequestPage } from "@/components/ecosystem/request-page";
import { ContactAccountDialog } from "@/components/ecosystem/contact-account-dialog";
import { copy } from "@/components/ecosystem/primitives";
import { EnvironmentAccess } from "@/components/ecosystem/environment-access";
import { MapSurface } from "@/components/ecosystem/map-surface";
import { LoadBoundary } from "@/components/load-boundary";
import { AuthProvider, useAuth } from "@/auth/auth-provider";
import { RequireAccount } from "@/auth/require-account";
import { AccountPage } from "@/modules/auth/account-page";
import { EmailPage, VerificationNotice } from "@/auth/email-pages";
import "@/styles/ecosystem.css";
import "@/styles/yelp-theme.css";
import "@/styles/portals.css";
import "@/styles/discovery.css";
import "@/styles/us-area.css";
import "@/styles/search.css";
import { queryCategory, searchParams } from "@/domain/search";
import { cityLabel, countyById, stateLabel } from "@/domain/us-area";
import { territoryCityName } from "@/domain/coverage-network";
import { mostRequestedProfessionals } from "@/domain/queries";
import { CartProvider } from "@/domain/cart";
import {
  CartPage,
  NotificationsPage,
} from "@/components/ecosystem/customer-pages";
const HomePage = lazy(() =>
  import("@/components/home-page").then((module) => ({
    default: module.HomePage,
  })),
);
const CatalogPage = lazy(() =>
  import("@/components/ecosystem/catalog-page").then((module) => ({
    default: module.CatalogPage,
  })),
);
const CategoryPages = lazy(() =>
  import("@/components/ecosystem/category-pages").then((module) => ({
    default: module.CategoryPages,
  })),
);
const ServicePage = lazy(() =>
  import("@/components/ecosystem/service-page").then((module) => ({
    default: module.ServicePage,
  })),
);
const AreaExplorer = lazy(() =>
  import("@/components/ecosystem/area-explorer").then((module) => ({
    default: module.AreaExplorer,
  })),
);
const Workspace = lazy(() =>
  import("@/components/ecosystem/workspace").then((module) => ({
    default: module.Workspace,
  })),
);
const Resources = lazy(() =>
  import("@/components/ecosystem/resources").then((module) => ({
    default: module.Resources,
  })),
);
function Loading() {
  return (
    <div
      className="site-container loading-home"
      role="status"
      aria-label="Cargando / Loading"
    >
      <div />
      <div />
    </div>
  );
}
export default function App() {
  return (
    <AuthProvider application="web">
      <MarketplaceSession />
    </AuthProvider>
  );
}
function MarketplaceSession() {
  const { user } = useAuth();
  return (
    <StoreProvider key={user?.id ?? "visitor"}>
      <CartProvider>
        <Ecosystem />
      </CartProvider>
    </StoreProvider>
  );
}
function Ecosystem() {
  const route = useRoute();
  const { user, checking } = useAuth();
  const { state, role, setRole, storageError, syncError } = useStore();
  const [selectedLanguage, setSelectedLanguage] = useState<Language | undefined>(() => {
    try {
      const saved = sessionStorage.getItem("homeconnect.marketplace.language");
      if (saved === "es" || saved === "en") return saved;
    } catch {
      return undefined;
    }
  });
  const language = selectedLanguage ?? user?.settings?.language ?? "es";
  const setLanguage = (value: Language) => {
    setSelectedLanguage(value);
    try {
      sessionStorage.setItem("homeconnect.marketplace.language", value);
    } catch {
      // The language still applies for the current page.
    }
  };
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const isDirectory = route.path === "/professionals";
  const isServicesCatalog = /^\/(?:categories|catalog|services)(?:\/|$)/.test(route.path);
  const compactHeader = route.path === "/" || isDirectory || isServicesCatalog;
  const searchKey = route.params.toString();
  const areaCity = route.params.get("areaCity");
  const areaState = route.params.get("state");
  const areaCounty = route.params.get("county");
  const directoryLocation = route.params.get("city") || (areaCity
    ? (territoryCityName(state.territory, areaCity) ?? cityLabel(areaCity, language))
    : areaCounty ? (countyById.get(areaCounty) ?? areaCounty)
    : areaState ? stateLabel(areaState, language) : "");
  useEffect(() => {
    if (!isDirectory) return;
    setQuery(new URLSearchParams(searchKey).get("q") || "");
    setCity(directoryLocation);
    setCountry(new URLSearchParams(searchKey).get("country") || "");
  }, [isDirectory, searchKey, directoryLocation]);
  const t = copy(language);
  const parts = route.path.split("/").filter(Boolean);
  const workspaceRole =
    parts[0] === "workspace" && Object.hasOwn(roleNames, parts[1])
      ? (parts[1] as Role)
      : undefined;
  useEffect(() => {
    if (workspaceRole && rolePortal(workspaceRole) !== "web") {
      window.location.replace(
        workspaceHref(
          workspaceRole,
          `${route.path}${route.params.size ? `?${route.params}` : ""}`,
        ),
      );
      return;
    }
    if (workspaceRole === "owner" && role !== "owner") setRole("owner");
    else if (route.path === "/quote" && role !== "owner") setRole("owner");
  }, [workspaceRole, route.path, role, setRole]);
  useEffect(() => {
    document.documentElement.lang = language;
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      robots.content = "noindex,follow";
      document.head.append(robots);
    }
    robots.dataset.publicRobots ||= robots.content;
    robots.content =
      [
        "/login",
        "/register",
        "/quote",
        "/verify-email",
        "/forgot-password",
        "/reset-password",
      ].includes(route.path) || route.path.startsWith("/workspace/")
        ? "noindex,nofollow"
        : robots.dataset.publicRobots;
    document.title =
      route.path === "/"
        ? "HOME CONNECT — Grandes ideas. Las manos correctas."
        : `HOME CONNECT · ${route.path.startsWith("/workspace") ? t("Mi espacio", "My workspace") : route.path.startsWith("/catalog") ? t("Catálogo", "Catalog") : t("Conecta con profesionales", "Connect with professionals")}`;
    if (parts[0] === "categories") {
      const category = categories.find((category) => category.id === parts[1]);
      const area = subcategories.find(
        (area) => area.id === parts[2] && area.categoryId === category?.id,
      );
      document.title = `${area?.name[language] || category?.name[language] || t("Categorías y subcategorías", "Categories and subcategories")} · HOME CONNECT`;
    }
    if (parts[0] === "services" && parts.length === 2) {
      const title = serviceName(parts[1], language);
      if (title !== parts[1]) document.title = `${title} · HOME CONNECT`;
    }
  }, [language, route.path, categories, subcategories, services]);
  const search = {
    language,
    query,
    city,
    country,
    onQuery: setQuery,
    onCity: setCity,
    onCountry: setCountry,
    onSearch: () => {
      const next = searchParams(query, city, country);
      const trade = queryCategory(next.get("q") || "");
      if (!isDirectory) {
        if (trade) next.set("category", trade);
        navigate("/professionals", next);
        return;
      }
      const params = new URLSearchParams(route.params);
      if (query !== (params.get("q") || "")) {
        for (const key of ["category", "subcategory", "service"]) params.delete(key);
        if (trade) next.set("category", trade);
      }
      if (city !== directoryLocation || country !== (route.params.get("country") || "")) {
        for (const key of ["city", "country", "us", "state", "county", "areaCity", "region", "bounds", "radius"]) params.delete(key);
      }
      params.delete("q");
      for (const [key, value] of next) params.set(key, value);
      navigate("/professionals", params);
    },
  };
  const people = mostRequestedProfessionals(state);
  const content = () => {
    if (route.path === "/cart") return <CartPage language={language} />;
    if (route.path === "/notifications")
      return <NotificationsPage language={language} />;
    if (route.path === "/")
      return (
        <HomePage
          search={search}
          professionals={people}
          onCategory={(id) => navigate(`/categories/${id}`)}
          onProfile={(id) => navigate(`/professionals/${id}`)}
          onExplore={() => navigate("/professionals")}
          onQuote={() => navigate("/quote")}
        />
      );
    if (route.path === "/catalog")
      return <CatalogPage route={route} language={language} />;
    if (parts[0] === "categories")
      return (
        <CategoryPages key={route.path} route={route} language={language} />
      );
    if (route.path === "/professionals")
      return <DirectoryPage route={route} language={language} />;
    if (parts[0] === "professionals" && parts.length === 2)
      return (
        <ProfilePage
          id={parts[1]}
          language={language}
          resumeReview={route.params.get("review") === "1"}
        />
      );
    if (parts[0] === "services" && parts.length === 2)
      return <ServicePage id={parts[1]} language={language} route={route} />;
    const quote = route.path === "/quote";
    const message = route.path === "/workspace/owner/messages";
    if ((quote || message) && checking) return <Loading />;
    if ((quote || message) && !user) {
      const params = new URLSearchParams(route.params);
      params.delete("guest");
      const professional = state.professionals.find(
        (person) =>
          person.id === params.get("professional") &&
          person.publication === "published" &&
          isMarketplaceProfessional(person),
      );
      const next = route.path + (params.size ? "?" + params : "");
      return (
        <ContactAccountDialog
          key={next}
          next={next}
          message={message}
          person={professional}
          language={language}
        />
      );
    }
    if (quote)
      return (
        <RequestPage
          key={route.params.toString()}
          route={route}
          language={language}
        />
      );
    if (parts[0] === "workspace")
      return workspaceRole &&
        (rolePortal(workspaceRole) !== "web" || role !== workspaceRole) ? (
        <Loading />
      ) : (
        <RequireAccount role="owner">
          <Workspace route={route} language={language} />
        </RequireAccount>
      );
    if (parts[0] === "resources" && parts.length <= 2)
      return <Resources id={parts[1]} language={language} />;
    if (route.path === "/coverage") return <CoveragePage language={language} />;
    if (route.path === "/areas")
      return <AreaExplorer route={route} language={language} />;
    return <Missing language={language} />;
  };
  if (route.path === "/login" || route.path === "/register")
    return <AccountPage mode={route.path === "/register" ? "register" : "login"} />;
  if (
    ["/verify-email", "/forgot-password", "/reset-password"].includes(
      route.path,
    )
  )
    return (
      <EmailPage
        mode={route.path.slice(1) as "verify-email"}
        application={route.path === "/forgot-password" ? "public" : "web"}
      />
    );
  return (
    <>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
          document.getElementById("main-content")?.scrollIntoView();
        }}
      >
        {t("Saltar al contenido", "Skip to content")}
      </a>
      <SiteHeader
        search={compactHeader ? search : undefined}
        language={language}
        onLanguage={setLanguage}
        path={route.path}
        onNavigate={navigate}
      />
      {!compactHeader && <>
        <EnvironmentAccess language={language} path={route.path} />
        <EcosystemLinks language={language} />
      </>}
      {storageError && (
        <p role="alert" className="site-container eco-error">
          {t(
            "Este navegador no permite guardar los cambios. Permanecerán disponibles mientras la pestaña esté abierta.",
            "This browser cannot save changes. They remain available while this tab is open.",
          )}
        </p>
      )}
      {syncError && (
        <p className="site-container eco-error">
          {t(
            "Sin conexión al servicio de datos. Los cambios quedan en este navegador hasta recuperar la conexión.",
            "The shared data service is unavailable. Changes remain in this browser until reconnection.",
          )}
        </p>
      )}
      <main id="main-content" tabIndex={-1} data-application="marketplace">
        <div className="site-container">
          <VerificationNotice />
        </div>
        <LoadBoundary key={route.path} language={language} scope="page">
          <Suspense fallback={<Loading />}>
            {route.path === "/" ? (
              content()
            ) : (
              <div className="inner-page site-container">
                <div
                  className={
                    parts[0] === "categories" ? "hidden" : "page-breadcrumb"
                  }
                >
                  <button onClick={() => navigate("/")}>
                    <PiArrowLeft />
                    {t("Inicio", "Home")}
                  </button>
                  <span>
                    /{" "}
                    {parts[0] === "workspace"
                      ? t("Mi espacio", "My workspace")
                      : parts[0] === "quote"
                        ? t("Publicar proyecto", "Post a project")
                        : parts[0] === "catalog"
                          ? t("Catálogo", "Catalog")
                          : parts[0] === "resources"
                            ? t("Guías", "Guides")
                            : t("Explorar", "Explore")}
                  </span>
                </div>
                {content()}
              </div>
            )}
          </Suspense>
        </LoadBoundary>
      </main>
      {compactHeader && <>
        <EnvironmentAccess language={language} path={route.path} />
        <EcosystemLinks language={language} />
      </>}
      <SiteFooter
        language={language}
        onLanguage={setLanguage}
        onNavigate={navigate}
      />
    </>
  );
}
function EcosystemLinks({ language }: { language: Language }) {
  const es = language === "es";
  return (
    <div className="ecosystem-strip site-container">
      <button onClick={() => navigate("/catalog")}>
        {es ? "Catálogo de servicios" : "Service catalog"}
        <PiArrowUpRight />
      </button>
      <button onClick={() => navigate("/coverage")}>
        <PiGlobeHemisphereWest />
        {es ? "Cobertura" : "Coverage"}
      </button>
      <button onClick={() => navigate("/areas")}>
        <PiGlobeHemisphereWest />
        {es ? "Mapa de zonas" : "Area map"}
      </button>
      <button onClick={() => navigate("/resources")}>
        <PiBookOpen />
        {es ? "Guías y recursos" : "Guides and resources"}
      </button>
      <span>{es ? "Ecosistema de demostración" : "Demonstration ecosystem"}</span>
    </div>
  );
}
function CoveragePage({ language }: { language: Language }) {
  return <MapSurface language={language} />;
}
