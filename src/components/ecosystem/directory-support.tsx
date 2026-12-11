import { lazy, Suspense } from "react";
import {
  PiArrowUpRight,
  PiMapPin,
  PiStarFill,
  PiTag,
  PiArrowRight,
  PiChatCircleText,
} from "react-icons/pi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadBoundary } from "@/components/load-boundary";
import { ServiceBox } from "@/components/service-box";
import { serviceIcon } from "@/components/category-icons";
import { cityLocation, displayedLocation } from "@/domain/geography";
import type { Language, Professional, Service } from "@/domain/types";
import { profileCover } from "@/domain/public-profile";
import { categoryName, publicServices, serviceInCategory } from "@/data/catalog";
import type { AdminAd } from "@/domain/admin-operations";
import { navigate } from "@/lib/navigation";
import { copy, Field, Panel } from "./primitives";
import { ContractorBadges, ContractorFavorite } from "@/components/professional-card";

import { ContractorCarousel } from "@/components/contractor-carousel";

const DirectoryMap = lazy(() => import("./directory-map"));
type DirectoryAd = Pick<AdminAd, "id" | "title" | "professionalId" | "offer">;

export function directoryQuoteHref(
  person: Professional,
  location: string,
  selected: string,
  category = "",
  source: "directory" | "marketplace" = "directory",
) {
  const params = new URLSearchParams({
    professional: person.id,
    location: location || person.city,
  });
  const service =
    publicServices.find(
      (entry) => entry.id === selected && person.serviceIds.includes(entry.id),
    ) ??
    publicServices.find(
      (entry) => category && serviceInCategory(entry, category) && person.serviceIds.includes(entry.id),
    ) ??
    publicServices.find(
      (entry) =>
        entry.categoryId === person.categoryId &&
        person.serviceIds.includes(entry.id),
    ) ??
    publicServices.find((entry) => person.serviceIds.includes(entry.id));
  if (service) params.set("service", service.id);
  params.set("source", source);
  return "#/quote?" + params.toString();
}

export function DirectorySponsored({
  ads,
  results,
  language,
  reviewCounts,
  location,
  serviceId,
  category,
  surface = "directory",
}: {
  ads: DirectoryAd[];
  results: Professional[];
  language: Language;
  reviewCounts?: Record<string, number>;
  location: string;
  serviceId: string;
  category: string;
  surface?: "directory" | "home";
}) {
  const t = copy(language);
  const byId = new Map(results.map((person) => [person.id, person]));
  const matched = [
    ...new Map(
      ads
        .filter((ad) => byId.has(ad.professionalId))
        .map((ad) => [ad.professionalId, ad]),
    ).values(),
  ];
  if (!matched.length) return null;
  return (
    <ContractorCarousel
      title={t("Contratistas patrocinados", "Sponsored contractors")}
      subtitle={surface === "home" ? t("Perfiles destacados en Home Connect", "Featured on Home Connect") :
        t("Perfiles destacados para esta búsqueda", "Featured profiles for this search")}
      icon={PiTag}
      previousLabel={t("Anuncios anteriores", "Previous ads")}
      nextLabel={t("Anuncios siguientes", "Next ads")}
      sequence={matched.map(({ id }) => id).join(",")}
      className={surface === "home" ? "directory-sponsored site-container home-sponsored-carousel" : "directory-sponsored"}
      trackClassName="directory-sponsor-grid"
    >
        {matched.map((ad) => {
          const person = byId.get(ad.professionalId)!;
          const profile = `#/professionals/${encodeURIComponent(person.id)}`;
          const rating = person.rating.toFixed(1);
          return (
            <article key={ad.id} className="directory-sponsor">
              <div className="directory-sponsored-media">
                <a className="directory-sponsor-photo" href={profile}
                  aria-label={t(`Ver perfil de ${person.name}`, `View profile of ${person.name}`)}>
                  <img src={profileCover(person)} alt="" loading="lazy" />
                </a>
                <span className="directory-sponsor-pill">
                  {ad.offer ? <PiChatCircleText aria-hidden="true" /> : <PiTag aria-hidden="true" />}
                  {ad.offer || t("Patrocinado", "Sponsored")}
                </span>
                <ContractorFavorite id={person.id} name={person.name} language={language} />
              </div>
              <div className="directory-sponsor-info">
                <h3><a href={profile}>{person.name}</a></h3>
                <div className="directory-sponsor-rating">
                  <span className="directory-sponsor-stars" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((star) => (
                      <span key={star} style={{
                        background: `linear-gradient(90deg, var(--brand-orange-ink) ${Math.max(0, Math.min(1, person.rating - star)) * 100}%, #778da3 0)`,
                      }}><PiStarFill /></span>
                    ))}
                  </span>
                  <span>
                    <strong aria-label={t(`${rating} de 5`, `${rating} out of 5`)}>{rating}</strong>
                    {reviewCounts && <small> ({reviewCounts[person.id] ?? 0} {t("reseñas", "reviews")})</small>}
                  </span>
                </div>
                <p className="directory-sponsor-description">
                  {ad.offer && <><span>{t("Patrocinado", "Sponsored")}</span>{" · "}</>}{ad.title}
                </p>
                <Button asChild size="sm" className="directory-orange directory-sponsor-quote">
                  <a href={directoryQuoteHref(person, location, serviceId, category, surface === "home" ? "marketplace" : "directory")}>
                    {t("Solicitar cotización", "Get pricing")}
                  </a>
                </Button>
              </div>
            </article>
          );
        })}
    </ContractorCarousel>
  );
}

export function DirectoryServices({
  language,
  featured,
  popular,
}: {
  language: Language;
  featured: Service[];
  popular: boolean;
}) {
  if (!featured.length) return null;
  const t = copy(language);
  return (
    <section
      className="directory-services"
      aria-labelledby="directory-services-title"
    >
      <h2 id="directory-services-title">
        {popular
          ? t("Servicios más cotizados", "Most requested services")
          : t("Servicios para cotizar", "Services to request")}
      </h2>
      <div className="directory-service-grid">
        {featured.map((service) => (
          <ServiceBox
            key={service.id}
            href={`#/services/${encodeURIComponent(service.id)}`}
            icon={serviceIcon(service)}
            name={service.name[language]}
          />
        ))}
      </div>
    </section>
  );
}

export function DirectoryTools({
  language,
  services,
  serviceId,
  location,
  results,
  params,
  category,
  ads,
  center,
}: {
  language: Language;
  services: Service[];
  serviceId: string;
  location: string;
  results: Professional[];
  params: URLSearchParams;
  category: string;
  ads: DirectoryAd[];
  center: Professional["location"];
}) {
  const t = copy(language);
  const sideAd = ads.find(({ professionalId }) => results.some(({ id }) => id === professionalId));
  const sponsoredPerson = sideAd && results.find(({ id }) => id === sideAd.professionalId);
  const points = results.flatMap((person) => {
    const location = displayedLocation(person);
    const point =
      location?.precision === "public" && person.serviceAreaBusiness !== false
        ? cityLocation(person.city, person.region, person.country)
        : location;
    return point
      ? [
          {
            id: person.id,
            name: person.name,
            center: [point.latitude, point.longitude] as [number, number],
          },
        ]
      : [];
  });
  return (
    <aside
      className="directory-tools"
      data-sticky-column
      aria-label={t("Cotización y mapa", "Quote and map")}
    >
      <Panel
        title={t(
          "Cotiza con profesionales locales",
          "Get quotes from local contractors",
        )}
      >
        <p className="directory-tools-copy">{t("Cuéntanos sobre tu proyecto para recibir cotizaciones de profesionales locales.", "Tell us about your project to get quotes from local contractors.")}</p>
        <form
          className="directory-quote"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const service = services.find(
              (option) => option.id === form.get("service"),
            );
            const location = String(form.get("location") ?? "").trim();
            if (!location || (!service && !category)) {
              const input = event.currentTarget.elements.namedItem("location");
              if (input instanceof HTMLInputElement && !location) {
                input.setCustomValidity(t("Indica la ciudad o el ZIP del proyecto.", "Enter the project city or ZIP."));
                input.reportValidity();
              }
              return;
            }
            const quote = new URLSearchParams({
              category: service?.categoryId ?? category,
              ...(service ? { service: service.id } : {}),
              location,
            });
            const date = String(form.get("date") ?? "");
            if (date) quote.set("date", date);
            quote.set("source", "directory");
            navigate("/quote", quote);
          }}
        >
          <Field label={t("Servicio para cotizar", "Service to quote")}>
            <select name="service" defaultValue={serviceId} required={!category}>
              <option value="">
                {category ? categoryName(category, language) : t("Seleccionar servicio", "Select a service")}
              </option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name[language]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Ciudad o ZIP del proyecto", "Project city or ZIP")}>
            <Input
              name="location"
              defaultValue={location}
              maxLength={160}
              required
              onInput={(event) => event.currentTarget.setCustomValidity("")}
            />
          </Field>
          <Field
            label={t("Fecha deseada (opcional)", "Preferred date (optional)")}
          >
            <Input name="date" type="date" />
          </Field>
          <Button
            type="submit"
            className="directory-orange w-full"
            disabled={!services.length}
          >
            {t("Comenzar cotización", "Start a quote")}{" "}
            <PiArrowUpRight aria-hidden="true" />
          </Button>
        </form>
      </Panel>
      <section aria-label={t("Mapa de contratistas", "Contractor map")}>
        <Panel title={t("Mapa de contratistas", "Contractor map")}>
          {points.length || center ? (
            <LoadBoundary language={language} scope="map">
              <Suspense
                fallback={
                  <div className="directory-preview-map" aria-hidden="true" />
                }
              >
                <DirectoryMap language={language} points={points} center={center ? {
                  coordinates: [center.latitude, center.longitude],
                  label: location,
                } : undefined} />
              </Suspense>
            </LoadBoundary>
          ) : (
            <p className="eco-note">
              {t(
                "Sin ubicaciones para estos filtros.",
                "No map locations match these filters.",
              )}
            </p>
          )}
          <Button
            className="mt-3 w-full"
            variant="outline"
            onClick={() => {
              const next = new URLSearchParams(params);
              if (!next.has("city") && location) next.set("city", location);
              if (!next.has("sort")) next.set("sort", "recommended");
              navigate("/coverage", next);
            }}
          >
            <PiMapPin aria-hidden="true" /> {t("Ver en el mapa", "View on map")}
          </Button>
        </Panel>
      </section>
      {sideAd && sponsoredPerson && <section className="directory-side-ad" aria-label={t("Anuncio patrocinado", "Sponsored ad")}>
        <Panel title={t("Anuncio patrocinado", "Sponsored ad")}>
          <a href={`#/professionals/${encodeURIComponent(sponsoredPerson.id)}`} className="directory-side-ad-photo"
            aria-label={sponsoredPerson.name}>
            <img src={profileCover(sponsoredPerson)} alt="" loading="lazy" />
          </a>
          <h3>{sponsoredPerson.name}</h3>
          <p>{sideAd.title}</p>
          {sideAd.offer && <p className="directory-ad-offer">{sideAd.offer}</p>}
          <ContractorBadges person={sponsoredPerson} language={language} />
          <Button asChild className="directory-orange w-full">
            <a href={directoryQuoteHref(sponsoredPerson, location, serviceId, category)}>
              {t("Solicitar cotización", "Request a quote")} <PiArrowRight aria-hidden="true" />
            </a>
          </Button>
        </Panel>
      </section>}
    </aside>
  );
}
