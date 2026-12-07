import { useState, type FormEvent } from "react";
import {
  PiChartBar,
  PiFolder,
  PiFunnel,
  PiMapPin,
  PiPlus,
  PiStack,
  PiUsers,
  PiWrench,
} from "react-icons/pi";
import {
  catalogCounties,
  categoryAvailable,
  currentCatalog,
  installCatalog,
  serviceAvailable,
  subcategoryAvailable,
  type Catalog,
} from "@/data/catalog";
import { usCounties } from "@/data/us-areas";
import { useAuth } from "@/auth/auth-provider";
import { platformAllows } from "@/domain/platform-roles";
import { useStore } from "@/domain/store";
import {
  normalize,
  type Category,
  type Language,
  type Service,
  type Subcategory,
} from "@/domain/types";
import { isUsProfessional, matchesUsArea } from "@/domain/us-area";
import { apiRequest } from "@/lib/http";
import { portalHref } from "@/lib/portals";
import { AdminPanel, AdminTable } from "../operations/admin-components";
import { RegistrationChart } from "../operations/directory-tools";
import { Donut, executiveColors } from "../overview/executive-charts";
import { CatalogEditor, type EditCatalogItem } from "./catalog-editor";
import {
  exportCatalog,
  readCatalog,
  type CatalogKind,
} from "./catalog-transfer";
import "../operations/owner-directory.css";
import "./catalog-dashboard.css";

type Entry = Category | Subcategory | Service;
type Picked = { kind: CatalogKind; id: string };
const names = {
  category: {
    label: "Categorías",
    single: "Categoría",
    create: "Nueva categoría",
  },
  subcategory: {
    label: "Subcategorías",
    single: "Subcategoría",
    create: "Nueva subcategoría",
  },
  service: { label: "Oficios", single: "Oficio", create: "Nuevo oficio" },
} as const;
const levels = Object.keys(names) as CatalogKind[];
const statusNames = {
  active: "Activo",
  inactive: "Inactivo",
  hidden: "Oculto",
} as const;
const number = new Intl.NumberFormat("es-US");
const percent = new Intl.NumberFormat("es-US", {
  style: "percent",
  maximumFractionDigits: 1,
});
const palette = [
  executiveColors.green,
  executiveColors.blue,
  executiveColors.amber,
  "#8151ad",
  "#c45122",
  executiveColors.muted,
];
const formatPercent = (part: number, total: number) =>
  total ? percent.format(part / total) : "—";
const pageSize = 12;
function live(kind: CatalogKind, id: string, county?: string) {
  return (
    kind === "category"
      ? categoryAvailable
      : kind === "subcategory"
        ? subcategoryAvailable
        : serviceAvailable
  )(id, county);
}
function entryStatus(kind: CatalogKind, entry: Entry) {
  return entry.status && entry.status !== "active"
    ? statusNames[entry.status]
    : live(kind, entry.id)
      ? "Activo"
      : "Sin publicación";
}
function Status({ kind, entry }: { kind: CatalogKind; entry: Entry }) {
  const label = entryStatus(kind, entry);
  return (
    <span
      className="adm-badge"
      data-status={
        label === "Activo"
          ? "ok"
          : label === "Sin publicación"
            ? "wait"
            : "warn"
      }
    >
      {label}
    </span>
  );
}

export function CatalogPage({ language }: { language: Language }) {
  const { state } = useStore();
  const { user } = useAuth();
  const writable = platformAllows(user?.platformAccess, "catalog", true);
  const catalog = currentCatalog();
  const groups = {
    category: catalog.categories,
    subcategory: catalog.subcategories,
    service: catalog.services,
  };
  const [tab, setTab] = useState<CatalogKind>("category");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [county, setCounty] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [filters, setFilters] = useState(false);
  const [categoryId, setCategoryId] = useState("");
  const [picked, setPicked] = useState<Picked>();
  const [config, setConfig] = useState<Picked>();
  const [editor, setEditor] = useState<EditCatalogItem>();
  const [importOpen, setImportOpen] = useState(false);
  const [selectedImport, setSelectedImport] = useState<{
    name: string;
    records: Record<string, unknown>[];
  }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);

  const text = normalize(query);
  const categoriesById = new Map(
    catalog.categories.map((entry) => [entry.id, entry]),
  );
  const subcategoriesById = new Map(
    catalog.subcategories.map((entry) => [entry.id, entry]),
  );
  const categoryName = (id: string) =>
    categoriesById.get(id)?.name[language] ?? id;
  const parentCategory = (entry: Entry) =>
    "categoryId" in entry ? entry.categoryId : entry.id;
  const matches = (entry: Entry, kind: CatalogKind) => {
    if (categoryFilter && parentCategory(entry) !== categoryFilter)
      return false;
    if (status && entryStatus(kind, entry) !== status) return false;
    if (county) {
      const scope = catalogCounties(kind, entry.id);
      if (scope !== undefined && !scope.includes(county)) return false;
    }
    const descendants =
      kind === "category"
        ? [...catalog.subcategories, ...catalog.services].filter(
            (row) => row.categoryId === entry.id,
          )
        : kind === "subcategory"
          ? catalog.services.filter((row) => row.subcategoryId === entry.id)
          : [];
    return normalize(
      [
        entry.id,
        entry.name.es,
        entry.name.en,
        categoryName(parentCategory(entry)),
        ...descendants.flatMap((row) => [row.name.es, row.name.en, row.id]),
      ].join(" "),
    ).includes(text);
  };
  const visible = (groups[tab] as Entry[])
    .map((entry, index) => ({
      entry,
      order: entry.sortOrder ?? (index + 1) * 10,
    }))
    .filter(({ entry }) => matches(entry, tab))
    .sort((a, b) => a.order - b.order);
  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const current = Math.min(page, pages - 1);
  const listed = visible.slice(current * pageSize, (current + 1) * pageSize);
  const selectedCategory =
    categoriesById.get(categoryId) ??
    categoriesById.get(listed[0] && parentCategory(listed[0].entry)) ??
    catalog.categories[0];
  const selected =
    picked &&
    (groups[picked.kind] as Entry[]).find((entry) => entry.id === picked.id);
  const selectedConfig =
    config &&
    (groups[config.kind] as Entry[]).find((entry) => entry.id === config.id);
  const selectedServices = catalog.services
    .map((entry, index) => ({
      entry,
      order: entry.sortOrder ?? (index + 1) * 10,
    }))
    .filter(({ entry }) => entry.categoryId === selectedCategory?.id)
    .sort((a, b) => a.order - b.order);

  const byService = new Map<string, number>();
  const byCategory = new Map<string, number>();
  const serviceById = new Map(catalog.services.map((item) => [item.id, item]));
  let associated = 0;
  for (const person of state.professionals) {
    if (!isUsProfessional(person) || person.publication !== "published")
      continue;
    const availableCategories = new Set<string>();
    for (const serviceId of new Set(person.serviceIds)) {
      const item = serviceById.get(serviceId);
      if (!item || !serviceAvailable(serviceId)) continue;
      const counties = catalogCounties("service", serviceId);
      if (
        counties &&
        !counties.some((id) =>
          matchesUsArea(person, { state: "GA", county: id, city: "" }),
        )
      )
        continue;
      byService.set(serviceId, (byService.get(serviceId) ?? 0) + 1);
      availableCategories.add(item.categoryId);
    }
    if (availableCategories.size) associated++;
    for (const id of availableCategories)
      byCategory.set(id, (byCategory.get(id) ?? 0) + 1);
  }
  const publishedCount = catalog.services.filter((item) =>
    serviceAvailable(item.id),
  ).length;
  const distribution = catalog.categories
    .map((item) => ({
      label: item.name[language],
      count: catalog.services.filter(
        (service) => service.categoryId === item.id,
      ).length,
    }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
  const top = distribution
    .slice(0, 5)
    .map((row, index) => ({ ...row, color: palette[index] }));
  if (distribution.length > 5)
    top.push({
      label: "Otras",
      count: distribution.slice(5).reduce((sum, row) => sum + row.count, 0),
      color: palette[5],
    });

  function choose(kind: CatalogKind, entry: Entry) {
    setCategoryId(parentCategory(entry));
    setPicked({ kind, id: entry.id });
  }
  function configure(kind: CatalogKind, entry: Entry) {
    choose(kind, entry);
    setConfig({ kind, id: entry.id });
  }
  function newItem(kind: CatalogKind) {
    setEditor({ kind, parent: selectedCategory?.id });
  }
  async function mutate(body: Record<string, unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<Catalog>("/api/catalog", body);
      installCatalog(result);
      setNotice(message);
      setConfig(undefined);
      if (body.action === "import") {
        setImportOpen(false);
        setSelectedImport(undefined);
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function saveConfiguration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!config) return;
    const fields = new FormData(event.currentTarget);
    void mutate(
      {
        ...config,
        action: "configure",
        status: fields.get("status"),
        sortOrder: Number(fields.get("sortOrder")),
        counties: fields.getAll("counties"),
      },
      "Disponibilidad y orden guardados.",
    );
  }
  function exportFile(format: "xlsx" | "csv") {
    setBusy(true);
    setError("");
    void exportCatalog(catalog, format)
      .catch(() => setError("No se pudo exportar el catálogo."))
      .finally(() => setBusy(false));
  }

  const cards = [
    [PiStack, catalog.categories.length, "Categorías", "blue"],
    [PiFolder, catalog.subcategories.length, "Subcategorías", "gold"],
    [PiWrench, catalog.services.length, "Oficios / servicios", "green"],
    [PiUsers, associated, "Contratistas asociados", "purple"],
    [
      PiMapPin,
      formatPercent(byService.size, publishedCount),
      "Cobertura de oficios publicados",
      "blue",
    ],
  ] as const;
  return (
    <div className="owner-admin catalog-dashboard">
      <h1 className="owner-admin-title">
        <PiStack /> Categorías y oficios
      </h1>
      <p className="owner-intro">
        Organiza la estructura del catálogo y decide qué servicios se ofrecen en
        cada zona.
      </p>
      <div className="adm-metrics exec-metrics owner-metrics">
        {cards.map(([Icon, value, label, color]) => (
          <div className="adm-metric" key={label} data-color={color}>
            <Icon />
            <strong>
              {typeof value === "number" ? number.format(value) : value}
            </strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="owner-toolbar">
        <div
          className="owner-tabs"
          role="group"
          aria-label="Niveles del catálogo"
        >
          {levels.map((kind) => (
            <button
              type="button"
              className="adm-button"
              key={kind}
              aria-pressed={tab === kind}
              onClick={() => {
                setTab(kind);
                setPage(0);
              }}
            >
              {names[kind].label} ({number.format(groups[kind].length)})
            </button>
          ))}
        </div>
        <div className="owner-controls">
          <input
            type="search"
            aria-label="Buscar categoría u oficio"
            placeholder="Categoría, subcategoría u oficio…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
          />
          <button
            className="adm-button"
            aria-expanded={filters}
            aria-controls="catalog-filters"
            onClick={() => setFilters(!filters)}
          >
            <PiFunnel /> Filtros
          </button>
        </div>
      </div>
      <div
        className="adm-filters owner-filters"
        id="catalog-filters"
        hidden={!filters}
      >
        <label>
          Estado
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todos</option>
            <option value="Activo">Activo y disponible</option>
            <option value="Inactivo">Inactivo</option>
            <option value="Oculto">Oculto</option>
            <option value="Sin publicación">
              Sin publicación por jerarquía o cobertura
            </option>
          </select>
        </label>
        <label>
          Categoría
          <select
            value={categoryFilter}
            onChange={(event) => {
              setCategoryFilter(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todas las categorías</option>
            {catalog.categories.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name[language]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Condado
          <select
            value={county}
            onChange={(event) => {
              setCounty(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todos los condados</option>
            {usCounties.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          className="adm-button"
          onClick={() => {
            setStatus("");
            setCategoryFilter("");
            setCounty("");
            setQuery("");
            setPage(0);
          }}
        >
          Limpiar filtros
        </button>
      </div>
      <div className="owner-shortcuts">
        {writable &&
          levels.map((kind) => (
            <button
              className={"adm-button" + (kind === tab ? " primary" : "")}
              type="button"
              key={kind}
              disabled={
                (kind !== "category" && !catalog.categories.length) ||
                (kind === "service" && !catalog.subcategories.length)
              }
              onClick={() => newItem(kind)}
            >
              <PiPlus /> {names[kind].create}
            </button>
          ))}
        {writable && (
          <button
            className="adm-button"
            aria-expanded={importOpen}
            onClick={() => setImportOpen(!importOpen)}
          >
            Importar catálogo
          </button>
        )}
        <button
          className="adm-button"
          type="button"
          disabled={busy}
          onClick={() => exportFile("xlsx")}
        >
          Exportar Excel
        </button>
        <button
          className="adm-button"
          type="button"
          disabled={busy}
          onClick={() => exportFile("csv")}
        >
          Exportar CSV
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {editor && writable && (
        <CatalogEditor
          key={editor.kind + (editor.id ?? "")}
          item={editor}
          language={language}
          onClose={() => setEditor(undefined)}
          onSaved={(id) => {
            setEditor(undefined);
            setCategoryId(id);
            setQuery("");
            setPage(0);
            setNotice("Cambios guardados en el catálogo.");
          }}
        />
      )}
      {importOpen && writable && (
        <AdminPanel
          title="Importar catálogo desde Excel o CSV"
          icon={<PiStack />}
        >
          <p>
            Usa los encabezados de la exportación. El identificador determina
            qué registro se actualiza. Los registros omitidos se conservan.
          </p>
          <label className="catalog-file">
            Archivo del catálogo
            <input
              type="file"
              accept=".xlsx,.csv"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                setSelectedImport(undefined);
                setError("");
                if (!file) return;
                setBusy(true);
                void readCatalog(file)
                  .then((records) =>
                    setSelectedImport({ name: file.name, records }),
                  )
                  .catch((cause: Error) => setError(cause.message))
                  .finally(() => setBusy(false));
              }}
            />
          </label>
          {selectedImport && (
            <div className="adm-actions">
              <span>
                {selectedImport.name} ·{" "}
                {number.format(selectedImport.records.length)} registros
              </span>
              <button
                className="adm-button primary"
                disabled={busy}
                onClick={() =>
                  void mutate(
                    { action: "import", records: selectedImport.records },
                    "Catálogo importado.",
                  )
                }
              >
                Aplicar importación
              </button>
            </div>
          )}
        </AdminPanel>
      )}
      {config && selectedConfig && writable && (
        <AdminPanel
          title={"Disponibilidad y orden · " + selectedConfig.name[language]}
          icon={<PiMapPin />}
        >
          <form
            className="adm-form"
            key={config.kind + config.id}
            onSubmit={saveConfiguration}
          >
            <label>
              Estado de publicación
              <select
                name="status"
                defaultValue={selectedConfig.status ?? "active"}
              >
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
                <option value="hidden">Oculto</option>
              </select>
            </label>
            <label>
              Orden de aparición
              <input
                name="sortOrder"
                type="number"
                min={0}
                max={100000}
                required
                defaultValue={
                  selectedConfig.sortOrder ??
                  ((groups[config.kind] as Entry[]).findIndex(
                    (entry) => entry.id === config.id,
                  ) +
                    1) *
                    10
                }
              />
            </label>
            <fieldset className="catalog-counties">
              <legend>Condados habilitados</legend>
              <div>
                {usCounties.map(([id, label]) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      name="counties"
                      value={id}
                      defaultChecked={selectedConfig.counties?.includes(id)}
                    />
                    {label}
                  </label>
                ))}
              </div>
              <p>
                Una selección vacía hereda la cobertura del nivel superior. Los
                estados inactivo y oculto retiran la oferta del catálogo
                público.
              </p>
            </fieldset>
            <div className="adm-form-actions">
              <button className="adm-button primary" disabled={busy}>
                Guardar disponibilidad
              </button>
              <button
                type="button"
                className="adm-button"
                onClick={() => setConfig(undefined)}
              >
                Cancelar
              </button>
            </div>
          </form>
        </AdminPanel>
      )}
      <div className="catalog-main">
        <AdminPanel
          title={"Listado de " + names[tab].label.toLowerCase()}
          icon={<PiStack />}
        >
          <AdminTable
            headings={
              tab === "category"
                ? [
                    "Categoría",
                    "Subcategorías",
                    "Oficios",
                    "Contratistas",
                    "Estado",
                    "Acciones",
                  ]
                : [
                    names[tab].single,
                    "Categoría",
                    tab === "subcategory" ? "Oficios" : "Subcategoría",
                    "Estado",
                    "Acciones",
                  ]
            }
            empty="No hay registros para estos filtros."
            rows={listed.map(({ entry }) => [
              <button
                className="catalog-row-name"
                aria-pressed={picked?.kind === tab && picked.id === entry.id}
                onClick={() => choose(tab, entry)}
              >
                <strong>{entry.name[language]}</strong>
                <small>{entry.id}</small>
              </button>,
              ...(tab === "category"
                ? [
                    catalog.subcategories.filter(
                      (row) => row.categoryId === entry.id,
                    ).length,
                    catalog.services.filter(
                      (row) => row.categoryId === entry.id,
                    ).length,
                    byCategory.get(entry.id) ?? 0,
                  ]
                : [
                    categoryName(parentCategory(entry)),
                    "subcategoryId" in entry
                      ? (subcategoriesById.get(entry.subcategoryId)?.name[
                          language
                        ] ?? "—")
                      : catalog.services.filter(
                          (row) => row.subcategoryId === entry.id,
                        ).length,
                  ]),
              <Status kind={tab} entry={entry} />,
              <div className="adm-actions">
                <button
                  className="adm-button"
                  aria-label={"Ver " + entry.name[language]}
                  onClick={() => choose(tab, entry)}
                >
                  Ver
                </button>
                {writable && (
                  <>
                    <button
                      className="adm-button"
                      aria-label={"Editar " + entry.name[language]}
                      onClick={() => setEditor({ kind: tab, id: entry.id })}
                    >
                      Editar
                    </button>
                    <button
                      className="adm-button"
                      aria-label={"Configurar " + entry.name[language]}
                      onClick={() => configure(tab, entry)}
                    >
                      Configurar
                    </button>
                  </>
                )}
              </div>,
            ])}
          />
          {visible.length > 0 && (
            <div className="owner-pagination">
              <span>
                {current * pageSize + 1}–
                {Math.min((current + 1) * pageSize, visible.length)} de{" "}
                {visible.length}
              </span>
              <button
                className="adm-button"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                Anterior
              </button>
              <button
                className="adm-button"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                Siguiente
              </button>
            </div>
          )}
        </AdminPanel>
        <div className="owner-admin">
          <AdminPanel title="Oficios de una categoría" icon={<PiWrench />}>
            {selectedCategory && (
              <p className="catalog-selected">
                Categoría seleccionada{" "}
                <strong>{selectedCategory.name[language]}</strong>
              </p>
            )}
            <AdminTable
              headings={["Oficio / servicio", "Estado"]}
              empty="Esta categoría aún no tiene oficios."
              rows={selectedServices.map(({ entry }) => [
                <button
                  className="catalog-row-name"
                  onClick={() => choose("service", entry)}
                >
                  {entry.name[language]}
                </button>,
                <Status kind="service" entry={entry} />,
              ])}
            />
          </AdminPanel>
          {picked && selected && (
            <AdminPanel title="Detalle del catálogo" icon={<PiStack />}>
              <strong>{selected.name[language]}</strong>
              <dl className="owner-detail">
                <dt>Identificador</dt>
                <dd>{selected.id}</dd>
                <dt>Estado</dt>
                <dd>
                  <Status kind={picked.kind} entry={selected} />
                </dd>
                <dt>Cobertura</dt>
                <dd>
                  {(() => {
                    const scope = catalogCounties(picked.kind, selected.id);
                    if (scope === undefined)
                      return "Sin restricción por condado";
                    return (
                      usCounties
                        .filter(([id]) => scope.includes(id))
                        .map(([, name]) => name)
                        .join(", ") ||
                      "Sin cobertura común con el nivel superior"
                    );
                  })()}
                </dd>
                {picked.kind === "service" && (
                  <>
                    <dt>Contratistas</dt>
                    <dd>{number.format(byService.get(selected.id) ?? 0)}</dd>
                  </>
                )}
              </dl>
              <div className="adm-actions">
                {writable && (
                  <button
                    className="adm-button"
                    onClick={() => configure(picked.kind, selected)}
                  >
                    Disponibilidad y orden
                  </button>
                )}
                {live(picked.kind, selected.id) && (
                  <a
                    className="adm-button"
                    target="_blank"
                    rel="noreferrer"
                    href={portalHref(
                      "web",
                      picked.kind === "service"
                        ? "/services/" + selected.id
                        : "/categories/" +
                            (picked.kind === "category"
                              ? selected.id
                              : parentCategory(selected) + "/" + selected.id),
                    )}
                  >
                    Vista pública
                  </a>
                )}
              </div>
            </AdminPanel>
          )}
        </div>
      </div>
      <div className="owner-analytics">
        <AdminPanel title="Distribución del catálogo" icon={<PiStack />}>
          <Donut
            total={catalog.services.length}
            caption="Oficios"
            segments={top}
            language={language}
          />
        </AdminPanel>
        <AdminPanel
          title="Crecimiento del catálogo · últimos 6 meses"
          icon={<PiChartBar />}
        >
          <RegistrationChart
            dates={[
              ...catalog.categories,
              ...catalog.subcategories,
              ...catalog.services,
            ].map((entry) => entry.createdAt)}
          />
          <small>Altas con fecha de creación registrada.</small>
        </AdminPanel>
        <AdminPanel title="Asociación con contratistas" icon={<PiUsers />}>
          <ul className="owner-activity">
            <li>
              <PiWrench />
              <span>Oficios publicados con contratistas</span>
              <b>{number.format(byService.size)}</b>
            </li>
            <li>
              <PiMapPin />
              <span>Oficios publicados sin cobertura</span>
              <b>{number.format(publishedCount - byService.size)}</b>
            </li>
            <li>
              <PiUsers />
              <span>Contratistas asociados</span>
              <b>{number.format(associated)}</b>
            </li>
          </ul>
          <small>
            Cuenta contratistas publicados con servicios disponibles en su zona.
          </small>
        </AdminPanel>
      </div>
    </div>
  );
}
