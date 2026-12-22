import { resolveTerritory, territoryArea, territoryCityName } from "@/domain/coverage-network";
import { isMarketplaceProfessional } from "@/domain/us-area";
import { socialIcons } from "./contact-account-dialog";
import { ProfessionalFilters } from "./professional-filters";
import { PublicReviews } from "./pilot-panels";
import {
  ProfileCoverage,
  ProfileMap,
  ProfileTrust,
} from "./profile-public-details";
import { ProfileDirectory, ProfileVipAds } from "./profile-directory";
import { DirectoryServices, DirectorySponsored, DirectoryTools, directoryQuoteHref } from "./directory-support";
import { verificationBadgeKinds, verificationBadgeNames, verifiedBadgeKinds } from "@/domain/credentials";
import { useStickyColumns } from "./use-sticky-columns";
import { SearchBar, type SearchBarProps } from "@/components/search-bar";
import "@/styles/directory.css";
import "@/styles/public-profile.css";
import { useEffect, useState, useRef } from "react";
import { trackSeoEvent } from "@/lib/seo-events";
import {
  PiArrowUpRight,
  PiArrowLeft,
  PiHeart,
  PiHeartFill,
  PiMapPin,
  PiStarFill,
  PiPhone,
  PiEnvelope,
  PiTarget,
  PiBinoculars,
  PiChatCircleDots,
  PiShoppingCart,
  PiCheck,
} from "react-icons/pi";
import {
  publicCategories as categories,
  publicSubcategories as subcategories,
  publicServices as services,
  categoryName,
  serviceInCategory,
  serviceInSubcategory,
} from "@/data/catalog";
import { useStore } from "@/domain/store";
import {
  findProfessionals,
  filtersFromParams,
  orderProfessionals,
  searchRadii,
} from "@/domain/queries";
import {
  cityLabel,
  cityById,
  stateByCode,
  countyById,
  readUsArea,
  stateLabel,
} from "@/domain/us-area";
import { normalize, type Language, type Professional } from "@/domain/types";
import { searchCenter } from "@/domain/geography";
import { profileCover, profilePhoto } from "@/domain/public-profile";
import { professionalSubcategories } from "@/domain/professional-specialties";
import { socialContactUrl, socialPlatforms } from "@/domain/social-links";
import { useAuth } from "@/auth/auth-provider";
import { navigate, type Route } from "@/lib/navigation";
import { Button } from "@/components/ui/button";

import { useCart } from "@/domain/cart";
import { ContractorBadges, ProfessionalCard } from "@/components/professional-card";
import { serviceIcon } from "@/components/category-icons";

import {
  Field,
  Empty,
  Panel,
  copy,
} from "./primitives";

export { CatalogPage } from "./catalog-page";

export function ServiceTile({
  serviceId,
  language,
  compact = false,
}: {
  serviceId: string;
  language: Language;
  compact?: boolean;
}) {
  const service = services.find((s) => s.id === serviceId);
  if (!service) return null;
  const Icon = serviceIcon(service);
  return (
    <button
      className="service-tile"
      onClick={() => navigate(`/services/${service.id}`)}
    >
      <span className="inline-flex items-center gap-2">
        <Icon aria-hidden="true" />
        {!compact && categoryName(service.categoryId, language)}
      </span>
      <h3>{service.name[language]}</h3>
      <PiArrowUpRight />
    </button>
  );
}
export function PersonCard({
  person,
  language,
  horizontal,
  directory,
}: {
  person: Professional;
  language: Language;
  horizontal?: boolean;
  directory?: { location: string; service: string; category: string; reviewCount?: number };
}) {
  const t = copy(language);
  const open = () => navigate(`/professionals/${person.id}`);
  const chips = directory
    ? services
        .filter((service) => person.serviceIds.includes(service.id))
        .sort((a, b) => Number(b.id === directory.service) - Number(a.id === directory.service) ||
          Number(serviceInCategory(b, directory.category)) - Number(serviceInCategory(a, directory.category)))
        .slice(0, 4)
    : [];
  return (
    <ProfessionalCard
      person={person}
      language={language}
      horizontal={horizontal}
      category={categoryName(person.categoryId, language)}
      experience={t("años de experiencia", "years of experience")}
      details={t("Ver perfil", "View profile")}
      onOpen={open}
      image={directory ? profileCover(person) : undefined}
      reviewCount={directory?.reviewCount}
      actions={
        directory && (
          <>
            <Button asChild size="sm">
              <a
                href={directoryQuoteHref(
                  person,
                  directory.location,
                  directory.service,
                  directory.category,
                )}
              >
                {t("Solicitar cotización", "Request a quote")}
              </a>
            </Button>
            <Button size="sm" variant="outline" onClick={open}>
              {t("Ver perfil", "View profile")}
            </Button>
            {person.publicProfile?.phone && (
              <a
                className="directory-call"
                href={
                  "tel:" + person.publicProfile.phone.replace(/[^+\d]/g, "")
                }
              >
                <PiPhone aria-hidden="true" />
                {person.publicProfile.phone}
              </a>
            )}
          </>
        )
      }
    >
      {chips.length > 0 && (
        <ul className="directory-service-chips">
          {chips.map((service) => (
            <li key={service.id}>{service.name[language]}</li>
          ))}
        </ul>
      )}
      {horizontal && (
        <p className="directory-contractor-bio">{person.bio[language]}</p>
      )}
    </ProfessionalCard>
  );
}
export function DirectoryPage({
  route,
  language,
  search,
}: {
  route: Route;
  language: Language;
  search: SearchBarProps;
}) {
  const { state } = useStore();
  const t = copy(language);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const routeLocation =
    route.params.get("city") ||
    (route.params.get("us") === "1"
      ? route.params.get("areaCity")
        ? (territoryCityName(state.territory, route.params.get("areaCity")!) ??
          cityLabel(route.params.get("areaCity")!, language).split(",")[0])
        : route.params.get("county")
          ? (countyById.get(route.params.get("county")!) ?? "")
          : route.params.get("state")
            ? stateLabel(route.params.get("state")!, language)
            : ""
      : "");
  const category = route.params.get("category") || "";
  const subcategory = route.params.get("subcategory") || "";
  const verified = route.params.get("verified") === "1";
  const min = Number(route.params.get("rating")) || 0;
  const { zips, popularServiceIds, ads, reviewCounts } = useMarketplaceOperations(
    routeLocation,
    "directory",
  );
  const zip = zips.find((item) => item.zip === routeLocation.trim());
  const place = resolveTerritory(routeLocation, state.territory);
  const area =
    route.params.get("us") === "1"
      ? (territoryArea(route.params, state.territory) ??
        readUsArea(route.params))
      : zip
        ? { state: "GA", county: zip.county, city: zip.cityId }
        : place.cityName
          ? place.area
          : undefined;
  const areaLabel = area?.city
    ? (territoryCityName(state.territory, area.city) ??
      cityLabel(area.city, language))
    : area?.county
      ? (countyById.get(area.county) ?? area.county)
      : area?.state
        ? stateLabel(area.state, language)
        : t("Estados Unidos", "United States");
  const areaCity = area?.city && cityById.get(area.city);
  const regionName = area?.state ? stateByCode.get(area.state)?.[1] : route.params.get("region");
  const projectCenter = searchCenter(
    areaCity ? areaCity[1] : (place.cityName ?? routeLocation),
    regionName === "all" ? "" : (regionName ?? ""),
    area?.state ? "US" : route.params.get("country") || "",
  );
  const filters = filtersFromParams(route.params);
  const offersOnly = route.params.get("offers") === "1";
  const offers = new Set(ads.filter(({ offer }) => offer).map(({ professionalId }) => professionalId));
  const update = (key: string, value: string) => {
    const params = new URLSearchParams(route.params);
    value ? params.set(key, value) : params.delete(key);
    if (key === "category") params.delete("subcategory");
    if (key === "category" || key === "subcategory") params.delete("service");
    navigate(route.path, params);
  };
  const matched = place.blocked
    ? []
    : findProfessionals(state, {
        ...filters,
        ...(zip || area?.city ? { city: "" } : {}),
        usArea: area,
        badges: [],
      }).filter((person) => !offersOnly || offers.has(person.id));
  const selectedBadges = filters.badges ?? [];
  const badgesFor = (person: Professional) =>
    person.verifiedBadgeKinds ?? verifiedBadgeKinds(person.credentials);
  const badgeCounts = verificationBadgeKinds.map(
    (kind) =>
      matched.filter((person) => badgesFor(person).includes(kind)).length,
  );
  const toggleBadge = (kind: (typeof verificationBadgeKinds)[number]) => {
    const params = new URLSearchParams(route.params);
    params.delete("badge");
    const next = selectedBadges.includes(kind)
      ? selectedBadges.filter((value) => value !== kind)
      : [...selectedBadges, kind];
    for (const value of next) params.append("badge", value);
    navigate(route.path, params);
  };
  const results = orderProfessionals(
    matched.filter((person) =>
      selectedBadges.every((kind) => badgesFor(person).includes(kind)),
    ),
    route.params.get("sort") || "recommended",
    language,
  );
  const scopedServices = services.filter(
    (service) =>
      (!category || serviceInCategory(service, category)) &&
      (!subcategory || serviceInSubcategory(service, subcategory)),
  );
  const offeredIds = new Set(results.flatMap((person) => person.serviceIds));
  const relevantServices = scopedServices.filter((service) =>
    offeredIds.has(service.id),
  );
  const availableServices = relevantServices.length
    ? relevantServices
    : scopedServices;
  const offered = new Map(
    availableServices.map((service) => [service.id, service]),
  );
  const popular = (popularServiceIds ?? []).flatMap((id) => {
    const service = offered.get(id);
    return service ? [service] : [];
  });
  const featured = (popular.length ? popular : availableServices).slice(0, 4);
  const selectedTrade =
    subcategories.find((item) => item.id === subcategory)?.name[language] ||
    (category ? categoryName(category, language) : "");
  const region = route.params.get("region");
  const postal = routeLocation.match(/\b\d{5}\b/)?.[0];
  const location = area
    ? areaCity ? cityLabel(areaCity[0], language) : areaLabel
    : routeLocation || (region && region !== "all" ? region : "");
  const layout = useRef<HTMLDivElement>(null);
  const toolsKey = `${location}:${postal ?? ""}:${category}:${subcategory}:${route.params.get("service") || ""}`;
  const projectLocation = postal && area ? `${location} ${postal}` : location;
  useStickyColumns(layout, toolsKey);
  const title = selectedTrade
    ? location
      ? t(
          `Contratistas de ${selectedTrade} en ${location}`,
          `${selectedTrade} contractors in ${location}`,
        )
      : t(`Contratistas de ${selectedTrade}`, `${selectedTrade} contractors`)
    : location
      ? t(`Contratistas en ${location}`, `Contractors in ${location}`)
      : t("Encuentra contratistas", "Find contractors");
  return (
    <div className="directory-page">
      <div className="directory-search">
        <SearchBar {...search} compact />
      </div>
      <div className="directory-layout" ref={layout}>
        <aside
          className="directory-filters"
          data-sticky-column
          aria-label={t("Filtros de contratistas", "Contractor filters")}
        >
          <Panel title={t("Filtrar contratistas", "Filter contractors")}>
            <Button
              className="directory-filter-toggle w-full"
              variant="outline"
              aria-expanded={filtersOpen}
              aria-controls="directory-filters-body"
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              {filtersOpen
                ? t("Ocultar filtros", "Hide filters")
                : t("Mostrar filtros", "Show filters")}
            </Button>
            <div id="directory-filters-body" data-expanded={filtersOpen}>
              {area && (
                <div className="us-directory-scope">
                  <PiMapPin aria-hidden="true" />
                  <strong>{areaLabel}</strong>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const params = new URLSearchParams(route.params);
                      for (const name of ["us", "state", "county", "areaCity", "city", "country", "region", "bounds", "radius"])
                        params.delete(name);
                      navigate(route.path, params);
                    }}
                  >
                    {t("Quitar filtro de zona", "Remove area filter")}
                  </Button>
                </div>
              )}
              <Button
                className="directory-reset"
                variant="ghost"
                onClick={() => navigate(route.path)}
              >
                {t("Limpiar filtros", "Clear filters")}
              </Button>
              <fieldset className="directory-badge-filters">
                <legend>{t("Verificación", "Verification")}</legend>
                {verificationBadgeKinds.map((kind, index) => (
                  <label key={kind}>
                    <input
                      type="checkbox"
                      checked={selectedBadges.includes(kind)}
                      onChange={() => toggleBadge(kind)}
                    />
                    <span>{verificationBadgeNames[kind][language]}</span>
                    <small>{badgeCounts[index]}</small>
                  </label>
                ))}
              </fieldset>
              <div className="directory-filter-fields">
                <Field label={t("Categoría", "Category")}>
                  <select
                    value={category}
                    onChange={(e) => update("category", e.target.value)}
                  >
                    <option value="">
                      {t("Todas las categorías", "All categories")}
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name[language]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Subcategoría", "Subcategory")}>
                  <select
                    value={subcategory}
                    onChange={(e) => update("subcategory", e.target.value)}
                  >
                    <option value="">
                      {t("Todos los servicios", "All services")}
                    </option>
                    {subcategories
                      .filter((s) => !category || s.categoryId === category)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {categoryName(s.categoryId, language)} ·{" "}
                          {s.name[language]}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label={t("Servicio", "Service")}>
                  <select
                    value={route.params.get("service") || ""}
                    onChange={(e) => update("service", e.target.value)}
                  >
                    <option value="">
                      {t("Todos los servicios", "All services")}
                    </option>
                    {scopedServices.map((service) => (
                      <option key={service.id} value={service.id}>
                        {service.name[language]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("Área de servicio", "Service area")}>
                  <select disabled={!projectCenter} value={projectCenter ? filters.radius ?? "" : ""}
                    onChange={(e) => update("radius", e.target.value)}>
                    <option value="">{t("Cobertura declarada", "Declared coverage")}</option>
                    {searchRadii.map((miles) => <option key={miles} value={miles}>
                      {t(`Hasta ${miles} millas`, `Within ${miles} miles`)}
                    </option>)}
                  </select>
                  <small>{projectCenter
                    ? t("Incluye zonas cercanas en línea recta.", "Includes nearby areas by straight-line distance.")
                    : t("Busca una ciudad con ubicación en el mapa.", "Search for a city with map coordinates.")}</small>
                </Field>
                <ProfessionalFilters
                  language={language}
                  params={route.params}
                  update={update}
                  field="initials"
                />
                <label className="verified-filter">
                  <input
                    type="checkbox"
                    checked={verified}
                    onChange={(e) =>
                      update("verified", e.target.checked ? "1" : "")
                    }
                  />
                  {t("Con credencial verificada", "With verified credential")}
                </label>
                <Field label={t("Calificación mínima", "Minimum rating")}>
                  <select
                    value={min}
                    onChange={(e) => update("rating", e.target.value)}
                  >
                    <option value="0">{t("Todas", "All")}</option>
                    <option value="4">4.0+</option>
                    <option value="4.5">4.5+</option>
                  </select>
                </Field>
                <Field label={t("Años de experiencia", "Years of experience")}>
                  <select value={filters.minimumYears ?? 0} onChange={(event) => update("years", event.target.value === "0" ? "" : event.target.value)}>
                    <option value="0">{t("Todos", "All")}</option>
                    {[5, 10, 15, 20].map((years) => <option key={years} value={years}>{years}+</option>)}
                  </select>
                </Field>
                <label className="verified-filter">
                  <input type="checkbox" checked={offersOnly}
                    onChange={(event) => update("offers", event.target.checked ? "1" : "")} />
                  {t("Ofertas especiales", "Special offers")}
                </label>
              </div>
            </div>
          </Panel>
        </aside>
        <div className="directory-main">
          <div className="directory-title">
            <nav aria-label={t("Ruta del directorio", "Directory breadcrumb")}>
              <a href="#/">{t("Inicio", "Home")}</a>
              <span>›</span>
              <a href="#/professionals">
                {t("Profesionales", "Professionals")}
              </a>
              {selectedTrade && (
                <>
                  <span>›</span>
                  <span>{selectedTrade}</span>
                </>
              )}
              {location && (
                <>
                  <span>›</span>
                  <span>{location}</span>
                </>
              )}
            </nav>
            <h1>{title}</h1>
            <p>{t("Compara servicios y credenciales antes de solicitar una cotización.", "Compare services and credentials before requesting a quote.")}</p>
          </div>
          <DirectorySponsored
            ads={ads}
            results={results}
            language={language}
            reviewCounts={reviewCounts}
            location={routeLocation || location}
            serviceId={route.params.get("service") || ""}
            category={category}
          />
          <section aria-labelledby="directory-results-title">
            <div className="directory-results-heading">
              <h2 id="directory-results-title">
                {t("Contratistas disponibles", "Available contractors")}
              </h2>
              <p role="status">
                {results.length}{" "}
                {t("perfiles publicados", "published profiles")}
              </p>
              <ProfessionalFilters
                language={language}
                params={route.params}
                update={update}
                field="sort"
                defaultSort="recommended"
              />
            </div>
            {results.length ? (
              <div className="eco-people-grid professional-grid directory-grid">
                {results.map((p) => (
                  <PersonCard
                    key={p.id}
                    person={p}
                    language={language}
                    horizontal
                    directory={{
                      location: routeLocation || location,
                      service: route.params.get("service") || "",
                      category,
                      reviewCount: reviewCounts ? reviewCounts[p.id] ?? 0 : undefined,
                    }}
                  />
                ))}
              </div>
            ) : (
              <Empty
                title={t(
                  "No hay perfiles publicados con estos filtros.",
                  "No published profiles match these filters.",
                )}
                description={t(
                  "Prueba otra especialidad o una ubicación cercana.",
                  "Try another specialty or a nearby location.",
                )}
              />
            )}
          </section>
          <DirectoryServices language={language} featured={featured} popular={popular.length > 0} />
        </div>
        <DirectoryTools
          key={toolsKey}
          language={language}
          services={scopedServices}
          serviceId={route.params.get("service") || ""}
          category={category}
          location={projectLocation}
          results={results}
          params={route.params}
          ads={ads}
          center={projectCenter}
        />
      </div>
    </div>
  );
}
export function ProfilePage({
  id,
  language,
  resumeReview = false,
  showPortfolio = false,
}: {
  id: string;
  language: Language;
  resumeReview?: boolean;
  showPortfolio?: boolean;
}) {
  const { state, send } = useStore();
  const cart = useCart();
  const { checking, user: profileUser } = useAuth();
  const t = copy(language);
  const person = state.professionals.find(
    (p) => p.id === id && p.publication === "published" && isMarketplaceProfessional(p),
  );
  const viewed = useRef("");
  const profileLayout = useRef<HTMLDivElement>(null);
  const portfolioSection = useRef<HTMLDivElement>(null);
  useStickyColumns(profileLayout, person?.id);
  useEffect(() => {
    if (
      !checking &&
      person &&
      profileUser?.role !== "admin" &&
      profileUser?.professionalId !== person.id &&
      viewed.current !== person.id
    ) {
      viewed.current = person.id;
      trackSeoEvent(person.id, "profile_view");
    }
  }, [checking, person?.id, profileUser?.role, profileUser?.professionalId]);
  useEffect(() => {
    if (showPortfolio) portfolioSection.current?.scrollIntoView({ block: "start" });
  }, [showPortfolio, person?.id, person?.portfolio.length]);
  if (!person) return <Missing language={language} />;
  const serviceAreas = new Set(
    [person.city, ...person.coverage].map(normalize),
  );
  const similar = findProfessionals(state, { categoryId: person.categoryId })
    .filter(
      (row) => row.id !== person.id && row.categoryId === person.categoryId,
    )
    .map((row) => ({
      row,
      overlap: new Set(
        [row.city, ...row.coverage]
          .map(normalize)
          .filter((area) => serviceAreas.has(area)),
      ).size,
      region: Number(normalize(row.region) === normalize(person.region)),
    }))
    .sort(
      (a, b) =>
        b.region - a.region ||
        b.overlap - a.overlap ||
        b.row.rating - a.row.rating ||
        a.row.name.localeCompare(b.row.name, language),
    )
    .slice(0, 3);
  const recordContact = () => {
    if (
      profileUser?.role !== "admin" &&
      profileUser?.professionalId !== person.id
    )
      trackSeoEvent(person.id, "contact_click");
  };
  const publicPhone = person.publicProfile?.phone;
  const publicEmail = person.publicProfile?.email;
  const coverImage = profileCover(person);
  const portfolio = showPortfolio
    ? person.portfolio
    : person.portfolio.filter((work) => work.image !== coverImage);
  const favorite = state.favorites.includes(id);
  const socialLinks = socialPlatforms.map(([key, es, en]) => {
    const url = person.socialLinks?.[key];
    return {
      key,
      label: key === "whatsapp" ? "WhatsApp" : t(es, en),
      url: socialContactUrl(key, url),
    };
  });
  return (
    <div className="market-profile-page">
      <button
        className="eco-back profile-back"
        onClick={() =>
          window.history.length > 1
            ? window.history.back()
            : navigate("/professionals")
        }
      >
        <PiArrowLeft />
        {t("Volver a profesionales", "Back to professionals")}
      </button>
      <div className="fur-layout" ref={profileLayout}>
        <ProfileDirectory language={language} />
        <div className="profile-main">
          <header className="fur-hero">
            <img
              src={coverImage}
              alt={categoryName(person.categoryId, language)}
            />
            <div className="profile-identity">
              {person.publicProfile?.photoId && (
                <img
                  className="fur-custom-avatar"
                  src={profilePhoto(person)}
                  alt=""
                />
              )}
              <p className="eyebrow">
                {person.fur} ·{" "}
                {person.id.startsWith("pro-")
                  ? t("PERFIL PROFESIONAL", "BUSINESS PROFILE")
                  : t("PERFIL DE DEMOSTRACIÓN", "DEMO PROFILE")}
              </p>
              <h1>{person.name}</h1>
              <p className="fur-specialty">
                {categoryName(person.categoryId, language)}
              </p>
              {!!person.secondaryCategoryIds?.length && (
                <p>{t("Especialidades secundarias", "Secondary specialties")} ·{" "}
                  {person.secondaryCategoryIds.map((category) => categoryName(category, language)).join(", ")}
                </p>
              )}
              <ContractorBadges person={person} language={language} />
              <ul className="profile-facts">
                <li>
                  <PiMapPin aria-hidden="true" />
                  {person.city}, {person.country}
                </li>
                <li>
                  <PiStarFill aria-hidden="true" />
                  {person.rating.toFixed(1)} · {person.years}{" "}
                  {t("años de experiencia", "years of experience")}
                </li>
              </ul>
              <div className="eco-actions profile-contact-actions">
                <Button
                  className="profile-quote-action"
                  onClick={() => {
                    recordContact();
                    navigate(
                      "/quote",
                      new URLSearchParams({
                        professional: id,
                        service: person.serviceIds[0],
                      }),
                    );
                  }}
                >
                  {t("Solicitar presupuesto", "Request a quote")}
                  <PiArrowUpRight aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    recordContact();
                    navigate(
                      "/workspace/owner/messages",
                      new URLSearchParams({ professional: id }),
                    );
                  }}
                >
                  <PiChatCircleDots aria-hidden="true" />
                  {t("Escribir un mensaje", "Send a message")}
                </Button>
                {(!profileUser || profileUser.role === "owner" || profileUser.role === "contractor") && (
                  <Button
                    variant="outline"
                    disabled={checking}
                    aria-pressed={favorite}
                    onClick={() =>
                      send({ type: "favorite", professionalId: id })
                    }
                  >
                    {favorite ? (
                      <PiHeartFill aria-hidden="true" />
                    ) : (
                      <PiHeart aria-hidden="true" />
                    )}
                    {favorite
                      ? t("En favoritos", "In favorites")
                      : t("Añadir a favoritos", "Add to favorites")}
                  </Button>
                )}
              </div>
            </div>
          </header>
          <Panel title={t("Conoce nuestro trabajo", "Explore our work")}>
            <div className="profile-about">
              {person.bio[language].trim() && <p>{person.bio[language]}</p>}
              <p>
                {t(
                  "El primer paso es conocer qué quieres resolver, cómo usas el espacio y qué presupuesto tienes en mente. Con esa información podemos conversar sobre las opciones de trabajo, el alcance y los plazos antes de iniciar.",
                  "The first step is to understand what you want to address, how you use the space, and what budget you have in mind. From there, we can discuss options, scope, and timing before work begins.",
                )}
              </p>
            </div>
            <div className="profile-purpose">
              <div>
                <h3>
                  <PiTarget aria-hidden="true" />
                  {t("Misión", "Mission")}
                </h3>
                <p>
                  {t(
                    "Ofrecer soluciones que respondan a las necesidades de cada cliente, con un alcance claro y comunicación durante todo el proyecto.",
                    "Provide solutions that meet each client's needs, with a clear scope and communication throughout the project.",
                  )}
                </p>
              </div>
              <div>
                <h3>
                  <PiBinoculars aria-hidden="true" />
                  {t("Visión", "Vision")}
                </h3>
                <p>
                  {t(
                    "Ser un referente local por la calidad del trabajo y por crear espacios que se adapten a quienes los usan todos los días.",
                    "Become a trusted local reference for quality work and spaces that suit the people who use them every day.",
                  )}
                </p>
              </div>
            </div>
            {portfolio.length > 0 && (
              <div
                className="fur-portfolio scroll-mt-48"
                ref={portfolioSection}
              >
                {portfolio.map((work) => (
                  <figure key={work.id}>
                    <img
                      src={work.image}
                      alt={work.title[language]}
                      loading="lazy"
                    />
                    <figcaption>
                      {work.title[language]}
                      {!person.id.startsWith("pro-") &&
                        " · " + t("ilustrativo", "illustrative")}
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </Panel>
          <PublicReviews
            key={id}
            professionalId={id}
            language={language}
            resumeReview={resumeReview}
          />
          <Panel title={t("Nuestros servicios", "Our services")}>
            {!!person.subcategoryIds?.length && (
              <p className="eco-note">
                {t("Subcategorías", "Subcategories")} ·{" "}
                {professionalSubcategories(person).flatMap((id) => {
                  const area = subcategories.find((item) => item.id === id);
                  return area ? [area.name[language]] : [];
                }).join(", ")}
              </p>
            )}
            <div className="service-grid profile-services-grid">
              {person.serviceIds.map((service) => {
                const inCart = cart.items.some(
                  (item) =>
                    item.professionalId === person.id &&
                    item.serviceId === service,
                );
                return (
                  <div key={service} className="profile-service-choice">
                    <ServiceTile
                      serviceId={service}
                      language={language}
                      compact
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={inCart}
                      onClick={() =>
                        cart.add({
                          professionalId: person.id,
                          serviceId: service,
                        })
                      }
                    >
                      {inCart ? (
                        <PiCheck aria-hidden="true" />
                      ) : (
                        <PiShoppingCart aria-hidden="true" />
                      )}
                      {inCart
                        ? t("En el carrito", "In your cart")
                        : t("Añadir al carrito", "Add to cart")}
                    </Button>
                  </div>
                );
              })}
            </div>
          </Panel>
          <Panel
            title={t("Redes sociales y página web", "Social media and website")}
          >
            {(publicPhone || publicEmail || person.publicProfile?.hours) && (
              <div className="space-y-2 pb-3">
                {publicPhone && (
                  <a
                    className="text-link"
                    href={"tel:" + publicPhone.replace(/[^+\d]/g, "")}
                    onClick={recordContact}
                  >
                    <PiPhone /> {publicPhone}
                  </a>
                )}
                {publicEmail && (
                  <a
                    className="text-link"
                    href={"mailto:" + publicEmail}
                    onClick={recordContact}
                  >
                    <PiEnvelope /> {publicEmail}
                  </a>
                )}
                {person.publicProfile?.hours && (
                  <p>
                    {t("Horario", "Hours")} · {person.publicProfile.hours}
                  </p>
                )}
              </div>
            )}
            <div className="profile-social-grid">
              {socialLinks.map(({ key, label, url }) => {
                const Icon = socialIcons[key];
                const content = (
                  <>
                    <span
                      className="social-brand-icon profile-social-icon"
                      data-platform={key}
                    >
                      <Icon aria-hidden="true" />
                    </span>
                    <span>
                      {label}
                      <small>
                        {url
                          ? t("Visitar", "Visit")
                          : t("Por agregar", "Not added yet")}
                      </small>
                    </span>
                    {url && (
                      <PiArrowUpRight
                        className="profile-social-arrow"
                        aria-hidden="true"
                      />
                    )}
                  </>
                );
                return url ? (
                  <a
                    key={key}
                    href={url}
                    onClick={() => {
                      if (key === "website")
                        trackSeoEvent(person.id, "website_click");
                      if (key === "whatsapp") recordContact();
                    }}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="profile-social-item"
                    aria-label={t(
                      `Abrir ${label} de ${person.name} (nueva pestaña)`,
                      `Open ${person.name}'s ${label} (new tab)`,
                    )}
                  >
                    {content}
                  </a>
                ) : (
                  <span
                    key={key}
                    className="profile-social-item is-unlinked"
                    aria-disabled="true"
                    title={t(
                      `${label}: el contratista puede agregar su enlace desde Mi ficha.`,
                      `${label}: the contractor can add a link in My profile.`,
                    )}
                  >
                    {content}
                  </span>
                );
              })}
            </div>
            <p className="eco-note">
              {t(
                "El contratista puede añadir sus enlaces desde Mi ficha.",
                "The contractor can add links in My profile.",
              )}
            </p>
          </Panel>
          <ProfileCoverage person={person} language={language} />
          <ProfileTrust
            key={`trust-${person.id}`}
            professionalId={person.id}
            language={language}
          />
          <section
            className="public-related"
            aria-labelledby="public-related-title"
          >
            <div className="public-related-heading">
              <div>
                <h2 id="public-related-title">
                  {t(
                    "Contratistas del mismo rubro",
                    "Contractors in the same trade",
                  )}
                </h2>
                <p>{categoryName(person.categoryId, language)}</p>
              </div>
              <a
                className="text-link"
                href={
                  "#/professionals?" +
                  new URLSearchParams({
                    category: person.categoryId,
                    region: "all",
                  }).toString()
                }
              >
                {t("Ver todos del rubro", "View all in this trade")}{" "}
                <PiArrowUpRight aria-hidden="true" />
              </a>
            </div>
            {similar.length ? (
              <div className="eco-people-grid professional-grid">
                {similar.map(({ row }) => (
                  <PersonCard key={row.id} person={row} language={language} />
                ))}
              </div>
            ) : (
              <p className="eco-note">
                {t(
                  "Por ahora esta es la única ficha publicada del rubro.",
                  "This is currently the only published profile in this trade.",
                )}
              </p>
            )}
          </section>
        </div>
        <aside
          className="public-profile-sidebar"
          data-sticky-column
          aria-label={t("Ubicación y publicidad", "Location and advertising")}
        >
          <ProfileMap person={person} language={language} />
          <ProfileVipAds person={person} language={language} />
        </aside>
      </div>
    </div>
  );
}
export function Missing({ language }: { language: Language }) {
  const t = copy(language);
  return (
    <Empty
      title={t("Esta página no está disponible", "This page is not available")}
      description={t(
        "El enlace puede haber cambiado o la ficha no está publicada.",
        "The link may have changed or the profile is not published.",
      )}
    >
      <Button onClick={() => navigate("/catalog")}>
        {t("Explorar catálogo", "Explore catalog")}
      </Button>
    </Empty>
  );
}
import { useMarketplaceOperations } from "@/lib/marketplace-operations";
