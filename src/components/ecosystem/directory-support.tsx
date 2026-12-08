import { lazy, Suspense, useState } from "react";
import {
  PiArrowUpRight,
  PiMapPin,
  PiStarFill,
  PiCaretLeft,
  PiCaretRight,
  PiTag,
} from "react-icons/pi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadBoundary } from "@/components/load-boundary";
import { ServiceBox } from "@/components/service-box";
import { serviceIcon } from "@/components/category-icons";
import { cityLocation, displayedLocation } from "@/domain/geography";
import type { Language, Professional, Service } from "@/domain/types";
import { profileCover } from "@/domain/public-profile";
import { publicServices } from "@/data/catalog";
import type { AdminAd } from "@/domain/admin-operations";
import { navigate } from "@/lib/navigation";
import { copy, Field, Panel } from "./primitives";

const DirectoryMap = lazy(() => import("./directory-map"));

export function directoryQuoteHref(
  person: Professional,
  location: string,
  selected: string,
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
      (entry) =>
        entry.categoryId === person.categoryId &&
        person.serviceIds.includes(entry.id),
    ) ??
    publicServices.find((entry) => person.serviceIds.includes(entry.id));
  if (service) params.set("service", service.id);
  return "#/quote?" + params.toString();
}

export function DirectorySponsored({
  ads,
  results,
  language,
  location,
  selected,
}: {
  ads: Pick<AdminAd, "id" | "title" | "professionalId">[];
  results: Professional[];
  language: Language;
  location: string;
  selected: string;
}) {
  const t = copy(language);
  const [page, setPage] = useState(0);
  const byId = new Map(results.map((person) => [person.id, person]));
  const matched = [
    ...new Map(
      ads
        .filter((ad) => byId.has(ad.professionalId))
        .map((ad) => [ad.professionalId, ad]),
    ).values(),
  ];
  if (!matched.length) return null;
  const last = Math.ceil(matched.length / 4) - 1;
  const current = Math.min(page, last);
  return (
    <section
      className="directory-sponsored"
      aria-labelledby="directory-sponsored-title"
    >
      <div className="directory-sponsored-heading">
        <h2 id="directory-sponsored-title">
          <PiTag aria-hidden="true" />{" "}
          {t("Contratistas patrocinados", "Sponsored contractors")}
        </h2>
        {last > 0 && (
          <div>
            <button
              type="button"
              aria-label={t("Anuncios anteriores", "Previous ads")}
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              <PiCaretLeft />
            </button>
            <button
              type="button"
              aria-label={t("Anuncios siguientes", "Next ads")}
              disabled={current === last}
              onClick={() => setPage(current + 1)}
            >
              <PiCaretRight />
            </button>
          </div>
        )}
      </div>
      <div className="directory-sponsor-grid">
        {matched.slice(current * 4, current * 4 + 4).map((ad) => {
          const person = byId.get(ad.professionalId)!;
          return (
            <article key={ad.id} className="directory-sponsor">
              <a
                className="directory-sponsor-photo"
                href={`#/professionals/${encodeURIComponent(person.id)}`}
                aria-label={person.name}
              >
                <img src={profileCover(person)} alt="" loading="lazy" />
                <span>{t("Patrocinado", "Sponsored")}</span>
              </a>
              <div className="directory-sponsor-info">
                <h3>{person.name}</h3>
                <p>
                  <PiStarFill aria-hidden="true" /> {person.rating.toFixed(1)}
                </p>
                <p>{ad.title}</p>
                <Button asChild size="sm" className="directory-orange">
                  <a href={directoryQuoteHref(person, location, selected)}>
                    {t("Cotizar", "Get a quote")}
                  </a>
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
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
}: {
  language: Language;
  services: Service[];
  serviceId: string;
  location: string;
  results: Professional[];
  params: URLSearchParams;
}) {
  const t = copy(language);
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
        <form
          className="directory-quote"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const service = services.find(
              (option) => option.id === form.get("service"),
            );
            const location = String(form.get("location") ?? "").trim();
            if (!service || !location) return;
            const quote = new URLSearchParams({
              category: service.categoryId,
              service: service.id,
              location,
            });
            const date = String(form.get("date") ?? "");
            if (date) quote.set("date", date);
            navigate("/quote", quote);
          }}
        >
          <Field label={t("Servicio para cotizar", "Service to quote")}>
            <select name="service" defaultValue={serviceId} required>
              <option value="">
                {t("Seleccionar servicio", "Select a service")}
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
          {points.length ? (
            <LoadBoundary language={language} scope="map">
              <Suspense
                fallback={
                  <div className="directory-preview-map" aria-hidden="true" />
                }
              >
                <DirectoryMap points={points} />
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
            onClick={() => navigate("/coverage", new URLSearchParams(params))}
          >
            <PiMapPin aria-hidden="true" /> {t("Ver en el mapa", "View on map")}
          </Button>
        </Panel>
      </section>
    </aside>
  );
}
