import { useState } from "react";
import { ContractorBadges } from "@/components/professional-card";
import { PiFunnel, PiMapPin, PiStarFill } from "react-icons/pi";
import {
  categoryName,
  publicCategories,
  publicServices,
  publicSubcategories,
  serviceInCategory,
  serviceInSubcategory,
} from "@/data/catalog";
import { hasVipAccess } from "@/domain/admin-operations";
import { profilePhoto } from "@/domain/public-profile";
import {
  filtersFromParams,
  findProfessionals,
  orderProfessionals,
} from "@/domain/queries";
import { useStore } from "@/domain/store";
import type { Language, Professional } from "@/domain/types";
import { Button } from "@/components/ui/button";
import { copy, Field, Panel } from "./primitives";

export function ProfileDirectory({ language }: { language: Language }) {
  const { state } = useStore();
  const t = copy(language);
  const [params, setParams] = useState(() => new URLSearchParams());
  const [expanded, setExpanded] = useState(false);
  const category = params.get("category") ?? "";
  const subcategory = params.get("subcategory") ?? "";
  const results = orderProfessionals(
    findProfessionals(state, filtersFromParams(params)),
    "best",
    language,
  );
  const update = (key: string, value: string) => {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(key, value);
      else next.delete(key);
      if (key === "category") next.delete("subcategory");
      if (key === "category" || key === "subcategory") next.delete("service");
      return next;
    });
  };
  return (
    <aside
      className="profile-directory"
      data-sticky-column
      aria-label={t("Directorio de contratistas", "Contractor directory")}
    >
      <Panel title={t("Filtrar contratistas", "Filter contractors")}>
        <Button
          variant="outline"
          className="profile-filter-toggle w-full"
          aria-expanded={expanded}
          aria-controls="profile-directory-filters"
          onClick={() => setExpanded(!expanded)}
        >
          <PiFunnel aria-hidden="true" />
          {expanded
            ? t("Ocultar filtros", "Hide filters")
            : t("Mostrar filtros", "Show filters")}
        </Button>
        <div
          id="profile-directory-filters"
          data-expanded={expanded}
          className="profile-directory-fields"
        >
          <Field label={t("Nombre u oficio", "Name or trade")}>
            <input
              type="search"
              value={params.get("q") ?? ""}
              onChange={(e) => update("q", e.target.value)}
            />
          </Field>
          <Field label={t("Categoría", "Category")}>
            <select
              value={category}
              onChange={(e) => update("category", e.target.value)}
            >
              <option value="">
                {t("Todas las categorías", "All categories")}
              </option>
              {publicCategories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name[language]}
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
                {t("Todas las subcategorías", "All subcategories")}
              </option>
              {publicSubcategories
                .filter((item) => !category || item.categoryId === category)
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {category
                      ? item.name[language]
                      : `${categoryName(item.categoryId, language)} · ${item.name[language]}`}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={t("Servicio", "Service")}>
            <select
              value={params.get("service") ?? ""}
              onChange={(e) => update("service", e.target.value)}
            >
              <option value="">
                {t("Todos los servicios", "All services")}
              </option>
              {publicServices
                .filter(
                  (service) =>
                    (!category || serviceInCategory(service, category)) &&
                    (!subcategory ||
                      serviceInSubcategory(service, subcategory)),
                )
                .map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name[language]}
                  </option>
                ))}
            </select>
          </Field>
          <Field label={t("Ciudad o zona", "City or area")}>
            <input
              type="search"
              value={params.get("city") ?? ""}
              onChange={(e) => update("city", e.target.value)}
            />
          </Field>
          <Field label={t("Calificación mínima", "Minimum rating")}>
            <select
              value={params.get("rating") ?? ""}
              onChange={(e) => update("rating", e.target.value)}
            >
              <option value="">{t("Todas", "All")}</option>
              <option value="4">4.0+</option>
              <option value="4.5">4.5+</option>
            </select>
          </Field>
          <label className="profile-directory-verified">
            <input
              type="checkbox"
              checked={params.has("verified")}
              onChange={(e) => update("verified", e.target.checked ? "1" : "")}
            />
            {t("Con credencial verificada", "With verified credential")}
          </label>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setParams(new URLSearchParams())}
            disabled={!params.size}
          >
            {t("Limpiar filtros", "Clear filters")}
          </Button>
          <p role="status" className="profile-directory-count">
            {t("Perfiles encontrados", "Profiles found")} · {results.length}
          </p>
          {results.length > 0 && (
            <ul className="profile-directory-results">
              {results.slice(0, 4).map((person) => (
                <li key={person.id}>
                  <a href={`#/professionals/${encodeURIComponent(person.id)}`}>
                    <strong>{person.name}</strong>
                    <small>{person.city}</small>
                  </a>
                  <ContractorBadges person={person} language={language} />
                </li>
              ))}
            </ul>
          )}
          <Button asChild size="sm" variant="outline" className="w-full">
            <a
              href={
                params.size ? `#/professionals?${params}` : "#/professionals"
              }
            >
              {t("Ver directorio", "View directory")}
            </a>
          </Button>
        </div>
      </Panel>
    </aside>
  );
}

export function ProfileVipAds({
  person,
  language,
}: {
  person: Professional;
  language: Language;
}) {
  const { state } = useStore();
  const t = copy(language);
  const advertisers = findProfessionals(state)
    .filter((entry) => hasVipAccess(entry))
    .sort(
      (a, b) =>
        Number(a.id === person.id) - Number(b.id === person.id) ||
        Number(b.region === person.region) -
          Number(a.region === person.region) ||
        Number(b.categoryId === person.categoryId) -
          Number(a.categoryId === person.categoryId) ||
        b.rating - a.rating,
    )
    .slice(0, 3);
  if (!advertisers.length) return null;
  return (
    <section
      aria-label={t("Publicidad VIP", "VIP advertising")}
      className="profile-vip-ads"
    >
      <Panel title={t("Publicidad VIP", "VIP advertising")}>
        <ul className="profile-vip-list">
          {advertisers.map((entry) => (
            <li key={entry.id}>
              <a href={`#/professionals/${encodeURIComponent(entry.id)}`}>
                <img src={profilePhoto(entry)} alt="" loading="lazy" />
                <span>
                  <span className="profile-vip-label">
                    <PiStarFill aria-hidden="true" /> VIP
                    {!entry.id.startsWith("pro-") &&
                      t(" · Muestra", " · Sample")}
                  </span>
                  <strong>{entry.name}</strong>
                  <small>{categoryName(entry.categoryId, language)}</small>
                  <small>
                    <PiMapPin aria-hidden="true" /> {entry.city}
                  </small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  );
}
