import {
  categoryAvailable,
  publicCategories as categories,
  publicSubcategories as subcategories,
  subcategoryAvailable,
} from "@/data/catalog";
import {
  cityIsActive,
  defaultTerritory,
  territoryAllowsCategory,
} from "@/domain/coverage-network";
import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { countyById } from "@/domain/us-area";
import { registrationCounties } from "@/data/us-areas";
import { navigate, type Route } from "@/lib/navigation";
import { copy } from "./primitives";
import { UsAreaMap } from "./us-area-map";
import "@/styles/services-catalog.css";

export function CategorySubcategoryLinks({
  category,
  language,
}: {
  category: string;
  language: Language;
}) {
  return (
    <ul className="services-subcategories">
      {subcategories
        .filter(({ categoryId }) => categoryId === category)
        .map((area) => (
          <li key={area.id}>
            <a href={`#/categories/${category}/${area.id}`}>
              {area.name[language]}
            </a>
          </li>
        ))}
    </ul>
  );
}

export function CatalogCoverage({
  route,
  language,
  category,
  subcategory,
}: {
  route: Route;
  language: Language;
  category?: string;
  subcategory?: string;
}) {
  const { state } = useStore();
  const territory = state.territory ?? defaultTerritory();
  const t = copy(language);
  const requested = route.params.get("coverageCategory");
  const selected =
    category ?? categories.find(({ id }) => id === requested)?.id ?? "";
  const county =
    registrationCounties.find(
      (id) => id === route.params.get("coverageCounty"),
    ) ?? "";
  const scopes = new Map(
    registrationCounties.map((id) => {
      const area = { state: "GA", county: id, city: "" };
      const active = territory.cities.some(
        (city) => city.county === id && cityIsActive(city, territory),
      );
      const matching = active
        ? categories.filter(
            (item) =>
              (!selected || item.id === selected) &&
              categoryAvailable(item.id, id) &&
              territoryAllowsCategory(area, item.id, territory) &&
              (!subcategory || subcategoryAvailable(subcategory, id)),
          )
        : [];
      return [id, matching] as const;
    }),
  );
  const counts = new Map([...scopes].map(([id, items]) => [id, items.length]));
  const scopedCategories = county ? (scopes.get(county) ?? []) : [];
  const scopedSubcategories =
    county && scopedCategories.length && selected
      ? subcategories.filter(
          (item) =>
            item.categoryId === selected &&
            (!subcategory || subcategory === item.id) &&
            subcategoryAvailable(item.id, county),
        )
      : [];
  function paramsFor(key: string, value: string) {
    const params = new URLSearchParams(route.params);
    if (value) params.set(key, value);
    else params.delete(key);
    return params;
  }
  return (
    <section
      className="services-coverage"
      aria-label={t(
        "Mapa de cobertura por categoría",
        "Coverage map by category",
      )}
    >
      <h2>
        {t("Mapa de cobertura por categoría", "Coverage map by category")}
      </h2>
      <p>
        {t(
          "Consulta qué especialidades están habilitadas en los condados de la zona piloto de Atlanta.",
          "See which service categories are enabled in the Atlanta pilot counties.",
        )}
      </p>
      <div className="services-coverage-controls">
        {!category && (
          <label>
            {t("Categoría en el mapa", "Map category")}
            <select
              value={selected}
              onChange={(event) =>
                navigate(
                  route.path,
                  paramsFor("coverageCategory", event.currentTarget.value),
                )
              }
            >
              <option value="">
                {t("Todas las categorías", "All categories")}
              </option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name[language]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t("Condado en el mapa", "Map county")}
          <select
            value={county}
            onChange={(event) =>
              navigate(
                route.path,
                paramsFor("coverageCounty", event.currentTarget.value),
              )
            }
          >
            <option value="">{t("Todos los condados", "All counties")}</option>
            {registrationCounties.map((id) => (
              <option key={id} value={id}>
                {countyById.get(id)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="services-coverage-layout">
        <UsAreaMap
          language={language}
          area={{ state: "GA", county, city: "" }}
          countyCounts={counts}
          showCityMarkers={false}
          getHref={(area) =>
            `#${route.path}?${paramsFor("coverageCounty", area.county)}`
          }
        />
        <div className="services-coverage-summary">
          <h3>
            {county
              ? countyById.get(county)
              : t("Cobertura por condado", "Coverage by county")}
          </h3>
          {county ? (
            scopedCategories.length ? (
              <ul>
                {(selected && scopedSubcategories.length
                  ? scopedSubcategories
                  : scopedCategories
                ).map((item) => (
                  <li key={item.id}>
                    <a
                      href={
                        "categoryId" in item
                          ? `#/categories/${item.categoryId}/${item.id}`
                          : `#/categories/${item.id}`
                      }
                    >
                      {item.name[language]}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                {t(
                  "Esta zona no tiene cobertura para la selección actual.",
                  "This area has no coverage for the current selection.",
                )}
              </p>
            )
          ) : (
            <ul>
              {registrationCounties.map((id) => (
                <li key={id}>
                  <a href={`#${route.path}?${paramsFor("coverageCounty", id)}`}>
                    {countyById.get(id)}
                  </a>
                  <span>
                    {counts.get(id)}{" "}
                    {counts.get(id) === 1
                      ? t("categoría", "category")
                      : t("categorías", "categories")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
