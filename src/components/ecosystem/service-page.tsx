import { MapSurface } from "./map-surface";
import type { CatalogMapScope } from "./coverage-map";
import { CatalogProjectCta } from "./catalog-project-cta";
import { CategoryScope } from "./category-scope";
import { Panel } from "./primitives";
import { PiCheck } from "react-icons/pi";
import { publicCategories as categories, publicServices as services, publicSubcategories as subcategories } from "@/data/catalog";
import type { Language } from "@/domain/types";
import { copy } from "./primitives";
import { Missing } from "./public-pages";
import { ServiceGuide } from "./service-guide";

export function ServicePage({
  id,
  language,
}: {
  id: string;
  language: Language;
}) {
  const service = services.find((s) => s.id === id);
  if (!service) return <Missing language={language} />;
  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
        {service.name[language]}
      </h1>
      <ServicesDiscovery
        language={language}
        serviceId={id}
        scope={{ categoryId: service.categoryId, serviceId: id }}
      />
    </div>
  );
}

export function ServicesDiscovery({
  language,
  serviceId,
  scope,
}: {
  language: Language;
  serviceId?: string | null;
  scope?: CatalogMapScope;
}) {
  return (
    <div className="space-y-8" data-services-discovery>
      <MapSurface language={language} scope={scope} servicesPage />
      {serviceId && <ServiceDetails id={serviceId} language={language} />}
    </div>
  );
}

function ServiceDetails({ id, language }: { id: string; language: Language }) {
  const t = copy(language);
  const service = services.find((s) => s.id === id);
  if (!service) return null;
  const category = categories.find((item) => item.id === service.categoryId);
  const area = subcategories.find((item) => item.id === service.subcategoryId);
  if (!category || !area) return null;
  const siblings = services.filter(
    (item) => item.categoryId === category.id && item.id !== id,
  );
  const related = [
    ...siblings.filter((item) => item.subcategoryId === area.id),
    ...siblings.filter((item) => item.subcategoryId !== area.id),
  ].slice(0, 3);
  return (
    <ServiceGuide
      service={service}
      category={category}
      area={area}
      language={language}
      related={related}
    >
      <CatalogProjectCta
        language={language}
        categoryId={service.categoryId}
        serviceId={id}
      />
      <div className="mt-6">
        <Panel title={t("Antes de empezar", "Before you start")}>
          <ul className="eco-checklist">
            {[
              t(
                "Describe el estado actual y el resultado que buscas.",
                "Describe the current condition and the result you want.",
              ),
              t(
                "Indica la ubicación, dimensiones y fecha orientativa.",
                "Include the location, dimensions and preferred date.",
              ),
              t(
                "Confirma materiales, alcance y condiciones en la propuesta.",
                "Confirm materials, scope and terms in the proposal.",
              ),
            ].map((item) => (
              <li key={item}>
                <PiCheck />
                {item}
              </li>
            ))}
          </ul>
          <p className="eco-note">
            {t(
              "Revisa el alcance y las condiciones de pago de la propuesta antes de aceptarla.",
              "Review the scope and payment terms of your quote before accepting it.",
            )}
          </p>
        </Panel>
      </div>
      <CategoryScope category={category} language={language} />
    </ServiceGuide>
  );
}
