import { useState, type FormEvent } from "react";
import { PiPencilSimple, PiPlus, PiTrash } from "react-icons/pi";
import { copy } from "@/components/ecosystem/primitives";
import {
  apuCosts,
  defaultApuTerms,
  resourceKinds,
  workUnits,
  type ApuCatalogEntry,
  type WorkItem,
  type WorkResource,
} from "@/domain/contractor-estimates";
import { money, type Language } from "@/domain/types";

type Draft = Omit<WorkItem, "id"> & { id?: string };
const blankResource: WorkResource = {
  kind: "material",
  description: "",
  unit: "",
  quantity: 1000,
  rateCents: 0,
};

export function WorkCatalogEditor({
  item,
  duplicate,
  category,
  subcategory,
  categories,
  items,
  resources,
  language,
  busy,
  onCancel,
  onSave,
}: {
  item?: WorkItem;
  duplicate?: boolean;
  category?: string;
  subcategory?: string;
  categories: string[];
  items: WorkItem[];
  resources: ApuCatalogEntry[];
  language: Language;
  busy: boolean;
  onCancel: () => void;
  onSave: (draft: Draft) => void;
}) {
  const t = copy(language);
  const [terms, setTerms] = useState(
    item?.apu ?? { ...defaultApuTerms, category: item ? "" : (category ?? "") },
  );
  const [lines, setLines] = useState(item?.resources ?? []);
  const [resourceId, setResourceId] = useState("");
  const [error, setError] = useState("");
  const existingSubcategories = [
    ...new Set(
      items
        .filter((row) => row.apu?.category === terms.category)
        .map((row) => row.catalog?.subcategory)
        .filter(Boolean),
    ),
  ];
  const kindNames = {
    material: t("Material", "Material"),
    labor: t("Mano de obra", "Labor"),
    equipment: t("Equipo", "Equipment"),
  };
  const costs =
    lines.length && terms.yieldPerShift > 0
      ? apuCosts(lines, terms)
      : undefined;

  function updateLine(index: number, patch: Partial<WorkResource>) {
    setLines((current) =>
      current.map((line, row) =>
        row === index ? { ...line, ...patch } : line,
      ),
    );
  }
  function addResource() {
    const selected = resources.find((row) => row.id === resourceId);
    if (!selected || lines.length >= 100) return;
    const { kind, description, unit, rateCents } = selected;
    setLines((current) => [
      ...current,
      {
        kind,
        description,
        unit,
        rateCents,
        quantity: 1000,
        perShift: Boolean(selected.crew?.length),
      },
    ]);
    setResourceId("");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    const code = field("code");
    const description = field("description");
    const status = field("status");
    const unitPriceCents = lines.length
      ? (costs?.total ?? 0)
      : Math.round(Number(field("price")) * 100);
    if (
      !code ||
      !description ||
      lines.some((line) => !line.description.trim() || !line.unit.trim())
    ) {
      setError(
        t(
          "Completa el código y las descripciones y unidades requeridas.",
          "Complete the code and the required descriptions and units.",
        ),
      );
      return;
    }
    if (unitPriceCents < 1 || unitPriceCents > 100_000_000) {
      setError(
        t(
          "El precio unitario debe estar entre USD 0,01 y USD 1.000.000.",
          "The unit price must be between USD 0.01 and USD 1,000,000.",
        ),
      );
      return;
    }
    onSave({
      id: duplicate ? undefined : item?.id,
      code,
      description,
      unit: field("unit") as WorkItem["unit"],
      unitPriceCents,
      priceSource: field("source"),
      active: status === "active",
      apu: terms,
      catalog: {
        subcategory: field("subcategory"),
        notes: field("notes"),
        custom: data.has("custom"),
        review: status === "review",
      },
      resources: lines,
    });
  }

  return (
    <section className="apu-panel wc-editor">
      <h2>
        <PiPencilSimple aria-hidden="true" />{" "}
        {duplicate
          ? t(
              "Duplicar y personalizar partida",
              "Duplicate and customize work item",
            )
          : item
            ? t("Editar partida", "Edit work item")
            : t("Nueva partida", "New work item")}
      </h2>
      <form className="apu-pad apu-flow" onSubmit={submit}>
        <fieldset disabled={busy} className="wc-editor-grid">
          <label>
            {t("Código", "Code")}
            <input
              name="code"
              required
              maxLength={40}
              defaultValue={
                duplicate ? item?.code.slice(0, 34) + "-COPIA" : item?.code
              }
            />
          </label>
          <label className="wc-wide">
            {t("Nombre de la partida", "Work item name")}
            <input
              name="description"
              required
              maxLength={160}
              defaultValue={item?.description}
            />
          </label>
          <label>
            {t("Unidad", "Unit")}
            <select name="unit" defaultValue={item?.unit ?? "m²"}>
              {workUnits.map((unit) => (
                <option key={unit}>{unit}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Categoría", "Category")}
            <input
              list="wc-category-values"
              maxLength={80}
              value={terms.category}
              onChange={(event) =>
                setTerms({ ...terms, category: event.target.value })
              }
            />
          </label>
          <datalist id="wc-category-values">
            {categories.filter(Boolean).map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
          <label>
            {t("Subcategoría", "Subcategory")}
            <input
              name="subcategory"
              list="wc-subcategory-values"
              maxLength={80}
              defaultValue={item ? item.catalog?.subcategory : subcategory}
            />
          </label>
          <datalist id="wc-subcategory-values">
            {existingSubcategories.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
          <label>
            {t("Rendimiento por jornada", "Productivity per shift")}
            <input
              type="number"
              min=".001"
              max="1000000"
              step=".001"
              required
              value={terms.yieldPerShift / 1000 || ""}
              onChange={(event) =>
                setTerms({
                  ...terms,
                  yieldPerShift: Math.round(Number(event.target.value) * 1000),
                })
              }
            />
          </label>
          <label>
            {t("Estado", "Status")}
            <select
              name="status"
              defaultValue={
                !item || item.active
                  ? "active"
                  : item.catalog?.review
                    ? "review"
                    : "inactive"
              }
            >
              <option value="active">{t("Activa", "Active")}</option>
              <option value="review">{t("En revisión", "In review")}</option>
              <option value="inactive">{t("Archivada", "Archived")}</option>
            </select>
          </label>
          <label className="wc-wide">
            {t("Descripción y alcance", "Description and scope")}
            <textarea
              name="notes"
              maxLength={600}
              rows={2}
              defaultValue={item?.catalog?.notes}
            />
          </label>
          <label>
            {t("Fuente del precio", "Price source")}
            <input
              name="source"
              maxLength={160}
              defaultValue={item?.priceSource}
            />
          </label>
          <label className="wc-checkbox">
            <input
              name="custom"
              type="checkbox"
              defaultChecked={duplicate || item?.catalog?.custom}
            />
            {t("Partida personalizada", "Customized work item")}
          </label>
        </fieldset>
        <fieldset disabled={busy} className="apu-flow">
          <legend>{t("Recursos de la partida", "Work item resources")}</legend>
          <div className="apu-actions">
            <label className="wc-resource-picker">
              {t("Recurso del catálogo", "Resource from catalog")}
              <select
                value={resourceId}
                onChange={(event) => setResourceId(event.target.value)}
                disabled={!resources.length}
              >
                <option value="">
                  {resources.length
                    ? t("Seleccionar recurso", "Select resource")
                    : t(
                        "Catálogo de recursos vacío",
                        "Resource catalog is empty",
                      )}
                </option>
                {resourceKinds.map(
                  (kind) =>
                    resources.some((row) => row.kind === kind) && (
                      <optgroup key={kind} label={kindNames[kind]}>
                        {resources
                          .filter((row) => row.kind === kind)
                          .map((row) => (
                            <option key={row.id} value={row.id}>
                              {row.description} ·{" "}
                              {money(row.rateCents / 100, language, 2)} /{" "}
                              {row.unit}
                            </option>
                          ))}
                      </optgroup>
                    ),
                )}
              </select>
            </label>
            <button
              type="button"
              onClick={addResource}
              disabled={!resourceId || lines.length >= 100}
            >
              <PiPlus /> {t("Vincular recurso", "Add catalog resource")}
            </button>
            <button
              type="button"
              onClick={() => setLines([...lines, { ...blankResource }])}
              disabled={lines.length >= 100}
            >
              <PiPlus /> {t("Añadir recurso manual", "Add manual resource")}
            </button>
          </div>
          {lines.map((line, index) => (
            <fieldset className="wc-editor-grid wc-resource-fields" key={index}>
              <legend>
                {t("Recurso", "Resource")} {index + 1}
              </legend>
              <label>
                {t("Tipo", "Type")}
                <select
                  value={line.kind}
                  onChange={(event) =>
                    updateLine(index, {
                      kind: event.target.value as WorkResource["kind"],
                    })
                  }
                >
                  {resourceKinds.map((kind) => (
                    <option key={kind} value={kind}>
                      {kindNames[kind]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="wc-wide">
                {t("Descripción", "Description")}
                <input
                  required
                  maxLength={160}
                  value={line.description}
                  onChange={(event) =>
                    updateLine(index, { description: event.target.value })
                  }
                />
              </label>
              <label>
                {t("Unidad del recurso", "Resource unit")}
                <input
                  required
                  maxLength={20}
                  value={line.unit}
                  onChange={(event) =>
                    updateLine(index, { unit: event.target.value })
                  }
                />
              </label>
              <label>
                {t("Cantidad", "Quantity")}
                <input
                  type="number"
                  required
                  min=".001"
                  max="1000000"
                  step=".001"
                  value={line.quantity / 1000 || ""}
                  onChange={(event) =>
                    updateLine(index, {
                      quantity: Math.round(Number(event.target.value) * 1000),
                    })
                  }
                />
              </label>
              <label>
                {t("Tarifa (USD)", "Rate (USD)")}
                <input
                  type="number"
                  required
                  min=".01"
                  max="1000000"
                  step=".01"
                  value={line.rateCents / 100 || ""}
                  onChange={(event) =>
                    updateLine(index, {
                      rateCents: Math.round(Number(event.target.value) * 100),
                    })
                  }
                />
              </label>
              <label className="wc-checkbox">
                <input
                  type="checkbox"
                  checked={line.perShift ?? false}
                  onChange={(event) =>
                    updateLine(index, { perShift: event.target.checked })
                  }
                />
                {t("Cantidad por jornada", "Quantity per shift")}
              </label>
              <button
                type="button"
                aria-label={
                  t("Quitar recurso ", "Remove resource ") + (index + 1)
                }
                onClick={() =>
                  setLines(lines.filter((_, row) => row !== index))
                }
              >
                <PiTrash />
              </button>
            </fieldset>
          ))}
        </fieldset>
        <fieldset disabled={busy} className="wc-editor-grid">
          {lines.length ? (
            <>
              <label>
                {t("Indirectos (%)", "Overhead (%)")}
                <input
                  type="number"
                  required
                  min="0"
                  max="100"
                  step=".01"
                  value={terms.overheadBps / 100}
                  onChange={(event) =>
                    setTerms({
                      ...terms,
                      overheadBps: Math.round(Number(event.target.value) * 100),
                    })
                  }
                />
              </label>
              <label>
                {t("Utilidad (%)", "Profit (%)")}
                <input
                  type="number"
                  required
                  min="0"
                  max="100"
                  step=".01"
                  value={terms.profitBps / 100}
                  onChange={(event) =>
                    setTerms({
                      ...terms,
                      profitBps: Math.round(Number(event.target.value) * 100),
                    })
                  }
                />
              </label>
              <div className="wc-cost wc-wide">
                <b>{t("Precio base calculado", "Calculated base price")}</b>
                <output>
                  {costs ? money(costs.total / 100, language, 2) : "—"}
                </output>
              </div>
            </>
          ) : (
            <label>
              {t("Precio base manual (USD)", "Manual base price (USD)")}
              <input
                name="price"
                type="number"
                required
                min=".01"
                max="1000000"
                step=".01"
                defaultValue={item ? item.unitPriceCents / 100 : undefined}
              />
            </label>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="apu-actions">
          <button type="submit" className="apu-primary" disabled={busy}>
            {t("Guardar partida", "Save work item")}
          </button>
          <button type="button" disabled={busy} onClick={onCancel}>
            {t("Cancelar", "Cancel")}
          </button>
        </div>
      </form>
    </section>
  );
}
