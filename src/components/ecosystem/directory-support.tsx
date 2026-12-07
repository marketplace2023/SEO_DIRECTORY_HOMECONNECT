import { lazy, Suspense } from "react";
import { PiArrowUpRight, PiMapPin } from "react-icons/pi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadBoundary } from "@/components/load-boundary";
import { ServiceBox } from "@/components/service-box";
import { serviceIcon } from "@/components/category-icons";
import { cityLocation, displayedLocation } from "@/domain/geography";
import type { Language, Professional, Service } from "@/domain/types";
import { navigate } from "@/lib/navigation";
import { copy, Field, Panel } from "./primitives";

const DirectoryMap = lazy(() => import("./directory-map"));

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
      <Panel title={t("Cotiza tu proyecto", "Get a project quote")}>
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
          <Button type="submit" className="w-full" disabled={!services.length}>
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
