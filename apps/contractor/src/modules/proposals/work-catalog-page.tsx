import { useEffect, useState } from "react";
import {
  PiCheckCircle,
  PiCopy,
  PiDotsThree,
  PiFileText,
  PiFolder,
  PiFunnel,
  PiHardHat,
  PiMagnifyingGlass,
  PiPencilSimple,
  PiPlus,
  PiStack,
  PiSwap,
} from "react-icons/pi";
import { copy } from "@/components/ecosystem/primitives";
import {
  apuCosts,
  defaultApuTerms,
  resourceKinds,
  type EstimateWorkspace,
  type WorkItem,
} from "@/domain/contractor-estimates";
import { money, normalize, type Language } from "@/domain/types";
import { useStore } from "@/domain/store";
import { apiRequest } from "@/lib/http";
import { ApuTransfer } from "./apu-transfer";
import { WorkCatalogEditor } from "./work-catalog-editor";
import "./apu-page.css";
import "./work-catalog-page.css";

const endpoint = "/api/contractor/estimates";
const workspacePath = "#/workspace/contractor";
type Scope = "all" | "category" | "mine" | "custom";
type Status = "active" | "review" | "inactive";
const statusOf = (item: WorkItem): Status =>
  item.active ? "active" : item.catalog?.review ? "review" : "inactive";
const categoryOf = (item: WorkItem) => item.apu?.category?.trim() ?? "";
const subcategoryOf = (item: WorkItem) => item.catalog?.subcategory ?? "";
const sample: WorkItem = {
  id: "example",
  code: "ALB-001",
  description: "Muro de tabique",
  unit: "m²",
  unitPriceCents: 85000,
  priceSource: "",
  active: true,
  apu: { ...defaultApuTerms, category: "Obra civil", yieldPerShift: 8000 },
  catalog: {
    subcategory: "Albañilería",
    notes: "Indica el alcance de la partida.",
    custom: false,
    review: false,
  },
};

function thumbnail(item: WorkItem) {
  const label = normalize(
    [categoryOf(item), subcategoryOf(item), item.description].join(" "),
  );
  if (/ceramic|piso|floor|azulejo/.test(label)) return "flooring";
  if (/pintura|paint/.test(label)) return "painting";
  if (/electric/.test(label)) return "electrical";
  if (/plomer|sanitar|plumbing/.test(label)) return "plumbing";
  if (/muro|tabique|albanil|concret|obra civil/.test(label)) return "concrete";
  if (/carpinter|carpent|madera/.test(label)) return "carpentry";
  return undefined;
}

function ItemThumb({ item }: { item: WorkItem }) {
  const name = thumbnail(item);
  return (
    <span className="wc-thumb" aria-hidden="true">
      {name ? (
        <img src={`/CATEGORY_PICS/${name}.webp`} alt="" loading="lazy" />
      ) : (
        <PiStack />
      )}
    </span>
  );
}

export function WorkCatalogPage({ language }: { language: Language }) {
  const t = copy(language);
  const { state, professionalId } = useStore();
  const [workspace, setWorkspace] = useState<EstimateWorkspace>();
  const [scope, setScope] = useState<Scope>("all");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>();
  const [subcategory, setSubcategory] = useState<string>();
  const [status, setStatus] = useState("");
  const [unit, setUnit] = useState("");
  const [withResources, setWithResources] = useState("");
  const [sort, setSort] = useState("code");
  const [filters, setFilters] = useState(false);
  const [selected, setSelected] = useState("");
  const [detailTab, setDetailTab] = useState<
    "all" | "labor" | "equipment" | "yield"
  >("all");
  const [editor, setEditor] = useState<{
    item?: WorkItem;
    duplicate?: boolean;
  }>();
  const [pendingRemoval, setPendingRemoval] = useState<WorkItem>();
  const [transfer, setTransfer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    apiRequest<EstimateWorkspace>(endpoint)
      .then((data) => {
        if (live) setWorkspace(data);
      })
      .catch((cause: Error) => {
        if (live) setError(cause.message);
      });
    return () => {
      live = false;
    };
  }, [reload]);

  const items = workspace?.items ?? [];
  const categories = [...new Set(items.map(categoryOf))].sort((a, b) =>
    a.localeCompare(b, language),
  );
  const subcategories = new Set(
    items
      .filter(subcategoryOf)
      .map((item) => JSON.stringify([categoryOf(item), subcategoryOf(item)])),
  );
  const active = items.filter((item) => item.active);
  const withInputs = items.filter((item) => item.resources?.length);
  const custom = items.filter((item) => item.catalog?.custom);
  const working = items.filter((item) => statusOf(item) !== "inactive");
  const statusNames = {
    active: t("Activa", "Active"),
    review: t("En revisión", "In review"),
    inactive: t("Archivada", "Archived"),
  };
  const kinds = {
    material: t("Material", "Material"),
    labor: t("Mano de obra", "Labor"),
    equipment: t("Equipo", "Equipment"),
  };
  const groupLabel = (value: string) =>
    value || t("Sin categoría", "Uncategorized");
  const formattedPrice = (value: number) => money(value / 100, language, 2);
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 6 });
  const percent = new Intl.NumberFormat(language, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const byCategory =
    category === undefined
      ? []
      : items.filter((item) => categoryOf(item) === category);
  const found = items
    .filter(
      (item) =>
        (scope !== "custom" || item.catalog?.custom) &&
        (scope !== "mine" || statusOf(item) !== "inactive") &&
        (scope !== "category" ||
          ((category === undefined || categoryOf(item) === category) &&
            (subcategory === undefined ||
              subcategoryOf(item) === subcategory))) &&
        (!status || statusOf(item) === status) &&
        (!unit || item.unit === unit) &&
        (!withResources ||
          Boolean(item.resources?.length) === (withResources === "yes")) &&
        normalize(
          [
            item.code,
            item.description,
            item.catalog?.notes,
            categoryOf(item),
            subcategoryOf(item),
          ].join(" "),
        ).includes(normalize(query.trim())),
    )
    .sort((a, b) =>
      sort === "price"
        ? a.unitPriceCents - b.unitPriceCents
        : sort === "description"
          ? a.description.localeCompare(b.description, language)
          : a.code.localeCompare(b.code, language, { numeric: true }),
    );
  const item = found.find((row) => row.id === selected) ?? found[0];
  const breakdown = item?.resources?.length
    ? apuCosts(item.resources, item.apu)
    : undefined;
  const linked =
    workspace?.estimates.filter(
      (record) =>
        record.measurements.some(
          (measurement) => measurement.itemId === item?.id,
        ) || record.budget?.lines.some((line) => line.id === item?.id),
    ) ?? [];
  const metrics = [
    [PiStack, items.length, t("Partidas totales", "Total work items")],
    [
      PiFolder,
      categories.filter(Boolean).length,
      t("Categorías", "Categories"),
    ],
    [PiFileText, subcategories.size, t("Subcategorías", "Subcategories")],
    [PiHardHat, withInputs.length, t("Con insumos", "With resources")],
    [PiCheckCircle, active.length, t("Activas", "Active")],
    [PiPencilSimple, custom.length, t("Personalizadas", "Customized")],
  ] as const;
  const tabs = [
    ["all", t("Catálogo", "Catalog") + ` (${items.length})`],
    ["category", t("Por categoría", "By category")],
    ["mine", t("Mis partidas", "My work items") + ` (${working.length})`],
    [
      "custom",
      t("Partidas personalizadas", "Customized work items") +
        ` (${custom.length})`,
    ],
  ] as const;

  function resetFilters() {
    setQuery("");
    setStatus("");
    setUnit("");
    setWithResources("");
    setSort("code");
    setCategory(undefined);
    setSubcategory(undefined);
    setScope("all");
  }
  function chooseGroup(parent: string, child?: string) {
    setCategory(parent);
    setSubcategory(child);
    setScope("category");
  }
  function openEditor(value?: WorkItem, duplicate = false) {
    setError("");
    setNotice("");
    setPendingRemoval(undefined);
    setSelected(value?.id ?? selected);
    setTransfer(false);
    setEditor({ item: value, duplicate });
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function refresh(body: Record<string, unknown>) {
    const result = await apiRequest<{ id: string; count?: number }>(
      endpoint,
      body,
    );
    try {
      setWorkspace(await apiRequest<EstimateWorkspace>(endpoint));
    } catch {
      setReload((value) => value + 1);
    }
    return result;
  }
  async function commit(
    body: Record<string, unknown>,
    message: string,
    after?: (id: string) => void,
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await refresh(body);
      after?.(result.id);
      setNotice(message);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function changeStatus(row: WorkItem, value: Status) {
    void commit(
      {
        action: "item",
        ...row,
        active: value === "active",
        catalog: {
          subcategory: "",
          notes: "",
          custom: false,
          ...row.catalog,
          review: value === "review",
        },
      },
      t("Estado actualizado.", "Status updated."),
    );
  }
  function productivity(row: WorkItem) {
    return row.apu
      ? `${number.format(row.apu.yieldPerShift / 1000)} ${row.unit}/${t("jornada", "shift")}`
      : "—";
  }

  return (
    <section className="apu-page work-catalog">
      <header className="apu-title">
        <h1>
          <PiStack aria-hidden="true" />{" "}
          {t("Catálogo de partidas", "Work item catalog")}
        </h1>
        <div className="apu-actions">
          <button
            type="button"
            aria-expanded={transfer}
            onClick={() => {
              setTransfer(!transfer);
              setEditor(undefined);
            }}
          >
            <PiSwap aria-hidden="true" />{" "}
            {t("Importar / Exportar", "Import / Export")}
          </button>
          <button
            type="button"
            disabled={!workspace}
            onClick={() => openEditor()}
          >
            <PiPlus aria-hidden="true" /> {t("Nueva partida", "New work item")}
          </button>
        </div>
      </header>
      <p>
        {t(
          "Organiza tus partidas, vincula recursos y consulta su rendimiento y precio base para usarlos en presupuestos y proyectos.",
          "Organize your work items, add resources, and check productivity and base prices for estimates and projects.",
        )}
      </p>
      {error && (
        <p role="alert" className="wc-feedback">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="wc-feedback">
          {notice}
        </p>
      )}
      {!workspace && !error && (
        <p role="status">{t("Cargando partidas…", "Loading work items…")}</p>
      )}
      {!workspace && error && (
        <button
          type="button"
          onClick={() => {
            setError("");
            setReload(reload + 1);
          }}
        >
          {t("Reintentar", "Retry")}
        </button>
      )}
      {workspace && (
        <>
          {editor && (
            <WorkCatalogEditor
              key={(editor.item?.id ?? "new") + ":" + Boolean(editor.duplicate)}
              item={editor.item}
              duplicate={editor.duplicate}
              category={category}
              subcategory={subcategory}
              categories={categories}
              items={items}
              resources={workspace.apuCatalog ?? []}
              language={language}
              busy={busy}
              onCancel={() => setEditor(undefined)}
              onSave={(value) => {
                void commit(
                  { action: "item", ...value },
                  t("Partida guardada.", "Work item saved."),
                  (id) => {
                    resetFilters();
                    setSelected(id);
                    setEditor(undefined);
                  },
                );
              }}
            />
          )}
          {transfer && (
            <ApuTransfer
              items={items}
              fullCatalog
              example={sample}
              language={language}
              save={async (rows) => {
                const result = await refresh({
                  action: "import-items",
                  items: rows,
                });
                resetFilters();
                setSelected(result.id);
              }}
            />
          )}
          <div className="apu-metrics">
            {metrics.map(([Icon, total, label]) => (
              <div key={label}>
                <Icon aria-hidden="true" />
                <span>
                  <b>{total}</b>
                  {label}
                </span>
              </div>
            ))}
          </div>
          <div className="apu-tools">
            <div
              className="apu-actions"
              aria-label={t("Vistas del catálogo", "Catalog views")}
            >
              {tabs.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={scope === value}
                  title={
                    value === "mine"
                      ? t(
                          "Tus partidas activas y en revisión",
                          "Your active work items and items in review",
                        )
                      : undefined
                  }
                  onClick={() => setScope(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="apu-search">
              <PiMagnifyingGlass aria-hidden="true" />
              <input
                aria-label={t("Buscar partida", "Search work items")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t(
                  "Código, nombre o descripción…",
                  "Code, name, or description…",
                )}
              />
            </label>
            <button
              className="wc-icon-button"
              type="button"
              aria-expanded={filters}
              onClick={() => setFilters(!filters)}
            >
              <PiFunnel /> {t("Filtros", "Filters")}
              {[status, unit, withResources].filter(Boolean).length
                ? ` (${[status, unit, withResources].filter(Boolean).length})`
                : ""}
            </button>
          </div>
          {filters && (
            <div className="wc-filters apu-panel apu-pad">
              <label>
                {t("Estado", "Status")}
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="">{t("Todos", "All")}</option>
                  {Object.entries(statusNames).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Unidad", "Unit")}
                <select
                  value={unit}
                  onChange={(event) => setUnit(event.target.value)}
                >
                  <option value="">{t("Todas", "All")}</option>
                  {[...new Set(items.map((row) => row.unit))]
                    .sort()
                    .map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                </select>
              </label>
              <label>
                {t("Insumos", "Resources")}
                <select
                  value={withResources}
                  onChange={(event) => setWithResources(event.target.value)}
                >
                  <option value="">{t("Todos", "All")}</option>
                  <option value="yes">
                    {t("Con insumos", "With resources")}
                  </option>
                  <option value="no">
                    {t("Sin insumos", "Without resources")}
                  </option>
                </select>
              </label>
              <label>
                {t("Orden", "Sort")}
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value)}
                >
                  <option value="code">{t("Código", "Code")}</option>
                  <option value="description">{t("Nombre", "Name")}</option>
                  <option value="price">
                    {t("Menor precio", "Lowest price")}
                  </option>
                </select>
              </label>
              <button type="button" onClick={resetFilters}>
                {t("Limpiar filtros", "Clear filters")}
              </button>
            </div>
          )}
          <div className="wc-main">
            <section className="apu-panel wc-tree">
              <h2>
                <PiFolder aria-hidden="true" />{" "}
                {t("Categorías del catálogo", "Catalog categories")}
              </h2>
              <div className="apu-pad">
                {!categories.length && (
                  <p>
                    {t(
                      "Las categorías aparecen al clasificar tus partidas.",
                      "Categories appear when you classify your work items.",
                    )}
                  </p>
                )}
                {categories.map((parent) => {
                  const rows = items.filter(
                    (row) => categoryOf(row) === parent,
                  );
                  const children = [
                    ...new Set(rows.map(subcategoryOf).filter(Boolean)),
                  ].sort((a, b) => a.localeCompare(b, language));
                  return (
                    <details
                      key={parent}
                      open={parent === category ? true : undefined}
                    >
                      <summary>
                        <PiFolder aria-hidden="true" /> {groupLabel(parent)}{" "}
                        <small>({rows.length})</small>
                      </summary>
                      <div className="wc-branches">
                        <button
                          type="button"
                          aria-pressed={
                            scope === "category" &&
                            category === parent &&
                            subcategory === undefined
                          }
                          onClick={() => chooseGroup(parent)}
                        >
                          {t("Toda la categoría", "Entire category")}
                        </button>
                        {children.map((child) => (
                          <button
                            type="button"
                            key={child}
                            aria-pressed={
                              scope === "category" &&
                              category === parent &&
                              subcategory === child
                            }
                            onClick={() => chooseGroup(parent, child)}
                          >
                            <PiFolder aria-hidden="true" /> {child}{" "}
                            <small>
                              (
                              {
                                rows.filter(
                                  (row) => subcategoryOf(row) === child,
                                ).length
                              }
                              )
                            </small>
                          </button>
                        ))}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
            <section className="apu-panel wc-results">
              <h2>
                <PiStack aria-hidden="true" /> {t("Partidas", "Work items")}
                {scope === "category" &&
                  category !== undefined &&
                  ` · ${groupLabel(category)}${subcategory ? " / " + subcategory : ""}`}{" "}
                ({found.length})
              </h2>
              <div className="wc-scroll">
                <table className="wc-table">
                  <thead>
                    <tr>
                      {[
                        t("Código", "Code"),
                        t("Partida / Descripción", "Work item / Description"),
                        t("Unidad", "Unit"),
                        t("Rendimiento", "Productivity"),
                        t("Precio base (USD)", "Base price (USD)"),
                        t("Estado", "Status"),
                        t("Acciones", "Actions"),
                      ].map((label) => (
                        <th key={label} scope="col">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {found.map((row) => (
                      <tr key={row.id} data-selected={row.id === item?.id}>
                        <td>{row.code}</td>
                        <td>
                          <button
                            className="wc-row-name"
                            type="button"
                            aria-pressed={row.id === item?.id}
                            onClick={() => {
                              setSelected(row.id);
                              setDetailTab("all");
                            }}
                          >
                            <ItemThumb item={row} />
                            <span>
                              <b>{row.description}</b>
                              {row.catalog?.notes && (
                                <small>{row.catalog.notes}</small>
                              )}
                            </span>
                          </button>
                        </td>
                        <td>{row.unit}</td>
                        <td>{productivity(row)}</td>
                        <td className="wc-price">
                          {formattedPrice(row.unitPriceCents)}
                        </td>
                        <td>
                          <span
                            className="wc-status"
                            data-state={statusOf(row)}
                          >
                            {statusNames[statusOf(row)]}
                          </span>
                        </td>
                        <td>
                          <div className="wc-row-actions">
                            <button
                              type="button"
                              onClick={() => openEditor(row)}
                              title={t("Editar partida", "Edit work item")}
                              aria-label={t("Editar ", "Edit ") + row.code}
                            >
                              <PiPencilSimple />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditor(row, true)}
                              title={t(
                                "Duplicar y personalizar",
                                "Duplicate and customize",
                              )}
                              aria-label={
                                t("Duplicar ", "Duplicate ") + row.code
                              }
                            >
                              <PiCopy />
                            </button>
                            <details
                              className="wc-menu"
                              name="work-item-actions"
                            >
                              <summary
                                aria-label={
                                  t("Más acciones para ", "More actions for ") +
                                  row.code
                                }
                              >
                                <PiDotsThree />
                              </summary>
                              <div>
                                {(["active", "review", "inactive"] as const)
                                  .filter((value) => value !== statusOf(row))
                                  .map((value) => (
                                    <button
                                      key={value}
                                      type="button"
                                      disabled={busy}
                                      onClick={(event) => {
                                        event.currentTarget
                                          .closest("details")
                                          ?.removeAttribute("open");
                                        changeStatus(row, value);
                                      }}
                                    >
                                      {value === "active"
                                        ? t("Activar", "Activate")
                                        : value === "review"
                                          ? t(
                                              "Marcar en revisión",
                                              "Mark in review",
                                            )
                                          : t("Archivar", "Archive")}
                                    </button>
                                  ))}
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.currentTarget
                                      .closest("details")
                                      ?.removeAttribute("open");
                                    setPendingRemoval(row);
                                    window.scrollTo({
                                      top: 0,
                                      behavior: "instant",
                                    });
                                  }}
                                >
                                  {t("Eliminar partida", "Delete work item")}
                                </button>
                              </div>
                            </details>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!found.length && (
                  <p className="apu-pad">
                    {items.length
                      ? t(
                          "No hay partidas con esos filtros.",
                          "No work items match these filters.",
                        )
                      : t(
                          "Crea tu primera partida o importa tu catálogo desde Excel o CSV.",
                          "Create your first work item or import your catalog from Excel or CSV.",
                        )}
                  </p>
                )}
              </div>
            </section>
          </div>
          {item && (
            <section className="apu-panel wc-detail">
              <h2>
                <PiFileText aria-hidden="true" />{" "}
                {t(
                  "Detalle de la partida seleccionada",
                  "Selected work item details",
                )}
              </h2>
              <div className="wc-detail-grid apu-pad">
                <div>
                  <header className="wc-item-header">
                    <ItemThumb item={item} />
                    <div>
                      <h3>
                        {item.code} · {item.description}
                      </h3>
                      <span className="wc-status" data-state={statusOf(item)}>
                        {statusNames[statusOf(item)]}
                      </span>
                    </div>
                  </header>
                  <dl>
                    <div>
                      <dt>{t("Categoría", "Category")}</dt>
                      <dd>
                        {groupLabel(categoryOf(item))}
                        {subcategoryOf(item) && " / " + subcategoryOf(item)}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Unidad", "Unit")}</dt>
                      <dd>{item.unit}</dd>
                    </div>
                    <div>
                      <dt>{t("Rendimiento", "Productivity")}</dt>
                      <dd>{productivity(item)}</dd>
                    </div>
                    <div>
                      <dt>{t("Precio base", "Base price")}</dt>
                      <dd>{formattedPrice(item.unitPriceCents)}</dd>
                    </div>
                    <div>
                      <dt>{t("Actualización", "Updated")}</dt>
                      <dd>
                        {item.updatedAt
                          ? new Date(item.updatedAt).toLocaleDateString(
                              language,
                              { dateStyle: "medium" },
                            )
                          : "—"}
                      </dd>
                    </div>
                  </dl>
                  {item.catalog?.notes && (
                    <p className="wc-notes">{item.catalog.notes}</p>
                  )}
                  <div className="wc-links">
                    <a href={workspacePath + "/apu?item=" + item.id}>
                      {t("Abrir en Motor APU", "Open in unit price analysis")}
                    </a>
                    {linked.map((record) => (
                      <a
                        key={record.id}
                        href={
                          workspacePath + "/proposals?estimate=" + record.id
                        }
                      >
                        {record.title}
                      </a>
                    ))}
                    {state.projects
                      .filter(
                        (project) =>
                          project.professionalId === professionalId &&
                          project.requestId &&
                          linked.some(
                            (record) => record.requestId === project.requestId,
                          ),
                      )
                      .map((project) => (
                        <a
                          key={project.id}
                          href={workspacePath + "/projects/" + project.id}
                        >
                          {t("Ver proyecto", "View project")}
                        </a>
                      ))}
                    {item.active && (
                      <a href={workspacePath + "/proposals?new=1"}>
                        {t("Abrir mediciones", "Open takeoffs")}
                      </a>
                    )}
                  </div>
                </div>
                <div className="wc-resources">
                  <div
                    className="apu-actions"
                    aria-label={t("Detalle de costos", "Cost details")}
                  >
                    {(
                      [
                        [
                          "all",
                          t("Insumos", "Resources") +
                            ` (${item.resources?.length ?? 0})`,
                        ],
                        [
                          "labor",
                          kinds.labor +
                            ` (${item.resources?.filter((row) => row.kind === "labor").length ?? 0})`,
                        ],
                        [
                          "equipment",
                          kinds.equipment +
                            ` (${item.resources?.filter((row) => row.kind === "equipment").length ?? 0})`,
                        ],
                        ["yield", t("Rendimientos", "Productivity")],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={detailTab === key}
                        onClick={() => setDetailTab(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {detailTab === "yield" ? (
                    <div className="apu-pad">
                      <p>{productivity(item)}</p>
                      <p>
                        {t(
                          "Los recursos por jornada se dividen entre el rendimiento para obtener el consumo por unidad.",
                          "Per-shift resources are divided by productivity to obtain consumption per unit.",
                        )}
                      </p>
                      <button type="button" onClick={() => openEditor(item)}>
                        {t("Editar rendimiento", "Edit productivity")}
                      </button>
                    </div>
                  ) : (
                    <div className="wc-scroll">
                      <table className="wc-table wc-resource-table">
                        <thead>
                          <tr>
                            {[
                              t("Tipo", "Type"),
                              t("Descripción", "Description"),
                              t("Unidad", "Unit"),
                              t("Consumo", "Usage"),
                              t("Tarifa", "Rate"),
                              t("Importe", "Amount"),
                            ].map((label) => (
                              <th key={label} scope="col">
                                {label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {breakdown?.lines
                            .filter(
                              (row) =>
                                detailTab === "all" || row.kind === detailTab,
                            )
                            .map((row, index) => (
                              <tr key={index}>
                                <td>{kinds[row.kind]}</td>
                                <td>{row.description}</td>
                                <td>{row.unit}</td>
                                <td>{number.format(row.consumption)}</td>
                                <td>{formattedPrice(row.rateCents)}</td>
                                <td>{formattedPrice(row.amount)}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                      {!breakdown?.lines.some(
                        (row) => detailTab === "all" || row.kind === detailTab,
                      ) && (
                        <p className="apu-pad">
                          {t(
                            "No hay recursos en esta sección.",
                            "No resources in this section.",
                          )}
                        </p>
                      )}
                    </div>
                  )}
                </div>
                <aside className="wc-cost">
                  <h3>{t("Costo total de la partida", "Total unit cost")}</h3>
                  <strong>
                    {formattedPrice(item.unitPriceCents)} / {item.unit}
                  </strong>
                  {breakdown ? (
                    <dl>
                      {(
                        [
                          ...resourceKinds.map(
                            (kind) =>
                              [kinds[kind], breakdown.subtotals[kind]] as const,
                          ),
                          [t("Indirectos", "Overhead"), breakdown.overhead],
                          [t("Utilidad", "Profit"), breakdown.profit],
                        ] as const
                      ).map(([label, value], index) => (
                        <div key={label}>
                          <dt>
                            <i className={"wc-cost-" + index} />
                            {label}
                          </dt>
                          <dd>
                            {formattedPrice(value)}{" "}
                            <small>
                              ({percent.format(value / breakdown.total)})
                            </small>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <p>{t("Precio base manual", "Manual base price")}</p>
                  )}
                </aside>
              </div>
            </section>
          )}
          {pendingRemoval && (
            <dialog
              ref={(element) => {
                if (element && !element.open) element.showModal();
              }}
              onCancel={() => {
                setPendingRemoval(undefined);
                setError("");
              }}
              className="wc-confirm"
              aria-labelledby="wc-remove-title"
            >
              <h2 id="wc-remove-title">
                {t("Eliminar partida", "Delete work item")}
              </h2>
              <p>
                {pendingRemoval.code} · {pendingRemoval.description}
              </p>
              <p>
                {t(
                  "Si la partida tiene mediciones o presupuestos vinculados, el catálogo conservará su historial y solo permitirá archivarla.",
                  "If the item has linked takeoffs or estimates, it can only be archived to preserve its history.",
                )}
              </p>
              {error && <p role="alert">{error}</p>}
              <div className="apu-actions">
                <button
                  type="button"
                  onClick={() => {
                    setPendingRemoval(undefined);
                    setError("");
                  }}
                >
                  {t("Cancelar", "Cancel")}
                </button>
                <button
                  type="button"
                  className="apu-primary"
                  disabled={busy}
                  onClick={() =>
                    void commit(
                      { action: "remove-item", id: pendingRemoval.id },
                      t("Partida eliminada.", "Work item deleted."),
                      () => setPendingRemoval(undefined),
                    )
                  }
                >
                  {t("Confirmar eliminación", "Confirm deletion")}
                </button>
              </div>
            </dialog>
          )}
        </>
      )}
    </section>
  );
}
