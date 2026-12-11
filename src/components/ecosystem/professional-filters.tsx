import { initialRanges } from "@/domain/queries";
import type { Language } from "@/domain/types";
import { Field, copy } from "./primitives";

export function ProfessionalFilters({
  language,
  params,
  update,
  field,
  defaultSort = "name",
}: {
  language: Language;
  params: URLSearchParams;
  update: (key: string, value: string) => void;
  field?: "initials" | "sort";
  defaultSort?: "name" | "recommended";
}) {
  const t = copy(language);
  const sort = params.get("sort");
  return (
    <>
      {field !== "sort" && (
        <Field label={t("Inicial del nombre", "Name initial")}>
          <select
            value={params.get("initials") || ""}
            onChange={(event) => update("initials", event.target.value)}
          >
            <option value="">{t("Todas las letras", "All letters")}</option>
            {initialRanges.map((range) => (
              <option key={range} value={range}>
                {range.replace("-", "–")}
              </option>
            ))}
          </select>
        </Field>
      )}
      {field !== "initials" && (
        <Field label={t("Ordenar resultados", "Sort results")}>
          <select
            value={sort === "best" || sort === "name" || sort === "experience" || sort === "recommended" ? sort : defaultSort}
            onChange={(event) => update("sort", event.target.value)}
          >
            <option value="recommended">{t("Recomendados", "Recommended")}</option>
            <option value="name">{t("Nombre A–Z", "Name A–Z")}</option>
            <option value="best">
              {t("Mejor calificados", "Highest rated")}
            </option>
            <option value="experience">{t("Más experiencia", "Most experienced")}</option>
          </select>
        </Field>
      )}
    </>
  );
}
