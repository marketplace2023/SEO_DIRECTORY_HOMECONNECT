import { useEffect, useState, type FormEvent } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiClock,
  PiDownload,
  PiHardHat,
  PiMagnifyingGlass,
  PiPlus,
  PiSquaresFour,
  PiStack,
  PiUsers,
} from "react-icons/pi";
import { copy } from "@/components/ecosystem/primitives";
import {
  apuCosts,
  defaultApuTerms as defaults,
  resourceKinds,
  workUnits,
  type ApuTerms,
  type EstimateWorkspace,
  type WorkItem,
  type WorkResource,
} from "@/domain/contractor-estimates";
import { useStore } from "@/domain/store";
import { money, normalize, type Language } from "@/domain/types";
import { downloadPdf } from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";
import { ApuResourceCatalog } from "./apu-resource-catalog";
import { ApuTransfer } from "./apu-transfer";
import "./apu-page.css";

const endpoint = "/api/contractor/estimates";
const path = "#/workspace/contractor";
const sample: WorkItem = {
  id: "sample",
  code: "APU-001",
  description: "Piso cerámico",
  unit: "m²",
  unitPriceCents: 1,
  priceSource: "",
  active: true,
  apu: {
    ...defaults,
    category: "Acabados",
    yieldPerShift: 8000,
    overheadBps: 500,
    profitBps: 500,
  },
  resources: [
    {
      kind: "material",
      description: "Cerámica",
      unit: "m²",
      quantity: 1050,
      rateCents: 18000,
    },
    {
      kind: "labor",
      description: "Cuadrilla de instalación",
      unit: "jornada",
      quantity: 1000,
      rateCents: 62400,
      perShift: true,
    },
    {
      kind: "equipment",
      description: "Cortadora",
      unit: "día",
      quantity: 20,
      rateCents: 62500,
    },
  ],
};
type Section =
  "items" | "material" | "labor" | "equipment" | "yield" | "transfer";
type Draft = {
  id?: string;
  code: string;
  description: string;
  unit: WorkItem["unit"];
  priceSource: string;
  active: boolean;
  resources: WorkResource[];
  apu: ApuTerms;
  catalog?: WorkItem["catalog"];
};
const createDraft = (item?: WorkItem): Draft => ({
  id: item?.id,
  code: item?.code ?? "",
  description: item?.description ?? "",
  unit: item?.unit ?? "m²",
  priceSource: item?.priceSource ?? "",
  active: item?.active ?? true,
  resources: item?.resources ?? [],
  apu: item?.apu ?? defaults,
  catalog: item?.catalog,
});

export function ApuPage({
  language,
  itemId,
}: {
  language: Language;
  itemId?: string;
}) {
  const { state, professionalId } = useStore(),
    t = copy(language);
  const [workspace, setWorkspace] = useState<EstimateWorkspace>(),
    [section, setSection] = useState<Section>("items");
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [selected, setSelected] = useState(itemId ?? "");
  const [draft, setDraft] = useState<Draft>(),
    [remove, setRemove] = useState(false),
    [link, setLink] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    setError("");
    apiRequest<EstimateWorkspace>(endpoint)
      .then((value) => {
        if (live) setWorkspace(value);
      })
      .catch((cause) => {
        if (live) setError(cause.message);
      });
    return () => {
      live = false;
    };
  }, [reload]);
  const items = workspace?.items ?? [],
    catalog = workspace?.apuCatalog ?? [],
    estimates = workspace?.estimates ?? [];
  const apus = items.filter((item) => item.resources?.length);
  const linked = estimates.filter(
    (estimate) =>
      estimate.proposalStatus &&
      (estimate.budget?.lines ?? []).some((line) => line.resources?.length),
  );
  const kindLabels = {
    material: t("Materiales", "Materials"),
    labor: t("Mano de obra", "Labor"),
    equipment: t("Equipo y herramienta", "Equipment and tools"),
  };
  const stageLabels = {
    items: t("Mis APUs", "My unit analyses"),
    material: t("Insumos", "Materials"),
    labor: t("Cuadrillas", "Crews"),
    equipment: t("Equipos", "Equipment"),
    yield: t("Rendimientos", "Productivity"),
    transfer: t("Importar / Exportar", "Import / Export"),
  };
  const tabs = Object.keys(stageLabels) as Section[];
  const allCategories = [
    ...new Set(items.map((i) => i.apu?.category).filter(Boolean)),
  ];
  const categorized = (item: WorkItem) =>
    item.apu?.category || t("Sin categoría", "Uncategorized");
  const found = items.filter(
    (item) =>
      (!category || categorized(item) === category) &&
      normalize(
        [
          item.code,
          item.description,
          ...(item.resources ?? []).map((r) => r.description),
        ].join(" "),
      ).includes(normalize(query.trim())),
  );
  const groups = new Map<string, WorkItem[]>();
  for (const item of found) {
    const group = categorized(item);
    const entries = groups.get(group);
    if (entries) entries.push(item);
    else groups.set(group, [item]);
  }
  const active = found.find((i) => i.id === selected) ?? found[0];
  const terms = active?.apu ?? defaults;
  const metrics = [
    [PiStack, t("APUs creados", "Unit analyses"), apus.length],
    [
      PiSquaresFour,
      t("Insumos en catálogo", "Materials in catalog"),
      catalog.filter((i) => i.kind === "material").length,
    ],
    [
      PiHardHat,
      t("Equipos", "Equipment"),
      catalog.filter((i) => i.kind === "equipment").length,
    ],
    [
      PiUsers,
      t("Cuadrillas", "Crews"),
      catalog.filter((i) => i.kind === "labor").length,
    ],
    [
      PiChartBar,
      t("Cotizaciones vinculadas", "Linked estimates"),
      linked.length,
    ],
    [
      PiCheckCircle,
      t("Precios calculados", "Calculated prices"),
      items.length ? Math.round((100 * apus.length) / items.length) + "%" : "—",
    ],
  ] as const;
  const moneyOf = (cents: number) => money(cents / 100, language, 2);
  const decimal = new Intl.NumberFormat(language, { maximumFractionDigits: 6 });
  const percent = new Intl.NumberFormat(language, {
    style: "percent",
    maximumFractionDigits: 1,
  });
  const formattedDate = (at?: string) =>
    at
      ? new Date(at).toLocaleDateString(language, { dateStyle: "medium" })
      : "—";
  const editable = estimates.filter((e) => !e.budget);
  const inUse = active
    ? estimates.filter(
        (e) =>
          e.measurements.some((row) => row.itemId === active.id) ||
          e.budget?.lines.some((row) => row.id === active.id),
      )
    : [];
  const costs = active?.resources?.length
    ? apuCosts(active.resources, terms)
    : undefined;
  const recent = [...apus]
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, 5);
  function select(id: string) {
    setSelected(id);
    setDraft(undefined);
    setRemove(false);
    setLink(false);
    setNotice("");
    setError("");
  }
  function open(item?: WorkItem, duplicate = false) {
    const values = createDraft(item);
    setDraft(
      duplicate
        ? {
            ...values,
            id: undefined,
            code: (item?.code ?? "").slice(0, 34) + "-COPIA",
            catalog: {
              subcategory: "",
              notes: "",
              review: false,
              ...values.catalog,
              custom: true,
            },
          }
        : values,
    );
    setSection("items");
    setRemove(false);
    setLink(false);
    setError("");
  }
  async function save(body: Record<string, unknown>) {
    const { id } = await apiRequest<{ id: string }>(endpoint, body);
    try {
      setWorkspace(await apiRequest<EstimateWorkspace>(endpoint));
    } catch {
      setReload((n) => n + 1);
    }
    return id;
  }
  async function run(task: () => Promise<void>, success?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
      if (success) setNotice(success);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    void run(
      async () => {
        if (!draft.resources.length)
          throw Error(
            t(
              "Añade al menos un recurso al APU.",
              "Add at least one resource to the analysis.",
            ),
          );
        if (apuCosts(draft.resources, draft.apu).total <= 0)
          throw Error(
            t(
              "El precio unitario debe ser mayor que cero.",
              "Unit price must be greater than zero.",
            ),
          );
        const id = await save({ action: "item", ...draft, unitPriceCents: 1 });
        setCategory("");
        setQuery("");
        select(id);
      },
      t(
        "APU guardado en tu catálogo de partidas.",
        "Analysis saved in your work item catalog.",
      ),
    );
  }
  function applyResource(index: number, change: Partial<WorkResource>) {
    setDraft(
      (old) =>
        old && {
          ...old,
          resources: old.resources.map((r, i) =>
            i === index ? { ...r, ...change } : r,
          ),
        },
    );
  }
  function addResource(resource?: WorkResource) {
    if (!draft || draft.resources.length >= 100) return;
    setDraft({
      ...draft,
      resources: [
        ...draft.resources,
        resource ?? {
          kind: "material",
          description: "",
          unit: "",
          quantity: 1000,
          rateCents: 0,
        },
      ],
    });
  }
  function attach(event: FormEvent<HTMLFormElement>, item: WorkItem) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run(
      async () => {
        await save({
          action: "measurement",
          estimateId: data.get("estimate"),
          itemId: item.id,
          location: data.get("location"),
          factors: [Number(data.get("quantity"))],
        });
        setLink(false);
      },
      t("Partida vinculada al expediente.", "Work item linked to job file."),
    );
  }
  function pdf(item: WorkItem) {
    if (!costs) return;
    void run(() =>
      downloadPdf(
        "apu-" + item.id,
        "APU · " + item.code + " · " + item.description,
        [
          categorized(item) + " · " + item.unit,
          t("Rendimiento", "Productivity") +
            " · " +
            decimal.format(terms.yieldPerShift / 1000) +
            " " +
            item.unit +
            "/" +
            t("jornada", "shift"),
          ...costs.lines.map(
            (r) =>
              kindLabels[r.kind] +
              " · " +
              r.description +
              " · " +
              decimal.format(r.consumption) +
              " " +
              r.unit +
              " × " +
              moneyOf(r.rateCents) +
              " = " +
              moneyOf(r.amount),
          ),
          t("Costo directo", "Direct cost") + " · " + moneyOf(costs.direct),
          t("Indirectos", "Overhead") + " · " + moneyOf(costs.overhead),
          t("Utilidad", "Profit") + " · " + moneyOf(costs.profit),
          t("Precio unitario", "Unit price") +
            " · " +
            moneyOf(item.unitPriceCents) +
            " / " +
            item.unit,
        ],
      ),
    );
  }
  const distribution = costs
    ? ([
        [kindLabels.material, costs.subtotals.material, "#347fd6"],
        [kindLabels.labor, costs.subtotals.labor, "#e7a41a"],
        [kindLabels.equipment, costs.subtotals.equipment, "#914bce"],
        [
          t("Indirectos y utilidad", "Overhead and profit"),
          costs.overhead + costs.profit,
          "#667481",
        ],
      ] as const)
    : [];
  let cursor = 0;
  const slices = distribution.flatMap(([, value, color]) => {
    const begin = cursor;
    cursor += costs?.total ? (value / costs.total) * 100 : 0;
    return value ? [color + " " + begin + "% " + cursor + "%"] : [];
  });
  const preview = draft ? apuCosts(draft.resources, draft.apu) : undefined;

  return (
    <section className="apu-page">
      <header className="apu-title">
        <h1>
          <PiChartBar />
          {t(
            "Motor APU · Análisis de precios unitarios",
            "Unit price analysis",
          )}
        </h1>
        <button disabled={!workspace || busy} onClick={() => open()}>
          <PiPlus />
          {t("Nuevo APU", "New analysis")}
        </button>
      </header>
      <p>
        {t(
          "Calcula el precio unitario de tus partidas con materiales, mano de obra, equipos, rendimiento, indirectos y utilidad.",
          "Calculate work item unit prices from labor, equipment, materials, productivity, overhead and profit.",
        )}
      </p>
      <div className="apu-metrics">
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>
              <b>{workspace ? value : "—"}</b>
              {label}
            </span>
          </div>
        ))}
      </div>
      <div className="apu-tools">
        <div
          className="apu-actions"
          role="group"
          aria-label={t("Secciones del Motor APU", "Unit analysis sections")}
        >
          {tabs.map((key) => (
            <button
              key={key}
              disabled={busy}
              aria-pressed={section === key}
              onClick={() => {
                setSection(key);
                setError("");
                setNotice("");
              }}
            >
              {stageLabels[key]}
              {key === "items" ? " (" + apus.length + ")" : ""}
            </button>
          ))}
        </div>
        <label className="apu-search">
          <PiMagnifyingGlass />
          <input
            type="search"
            aria-label={t(
              "Buscar APU, partida o insumo",
              "Search unit analyses, items or materials",
            )}
            placeholder={t(
              "Buscar APU, partida o insumo…",
              "Search unit analyses, items or materials…",
            )}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {!workspace && !error && (
        <p role="status">
          {t("Cargando tu catálogo…", "Loading your catalog…")}
        </p>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          {!workspace && (
            <button onClick={() => setReload((n) => n + 1)}>
              {t("Reintentar", "Retry")}
            </button>
          )}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {workspace && section === "transfer" && (
        <ApuTransfer
          items={apus}
          language={language}
          example={sample}
          save={async (rows) => {
            await save({ action: "import-items", items: rows });
          }}
        />
      )}
      {workspace &&
        (section === "material" ||
          section === "labor" ||
          section === "equipment") && (
          <ApuResourceCatalog
            key={section}
            kind={section}
            entries={catalog.filter(
              (r) =>
                r.kind === section &&
                normalize(r.description).includes(normalize(query.trim())),
            )}
            language={language}
            save={async (body) => {
              await save(body);
            }}
            onError={setError}
          />
        )}
      {workspace && section === "yield" && (
        <section className="apu-panel">
          <h2>{t("Rendimientos de las partidas", "Work item productivity")}</h2>
          <div className="apu-table">
            <table>
              <thead>
                <tr>
                  <th>{t("Partida", "Work item")}</th>
                  <th>{t("Producción por jornada", "Output per shift")}</th>
                  <th>{t("Acción", "Action")}</th>
                </tr>
              </thead>
              <tbody>
                {found
                  .filter((i) => i.resources?.length)
                  .map((item) => (
                    <tr key={item.id}>
                      <td>
                        {item.code} · {item.description}
                      </td>
                      <td>
                        {decimal.format(
                          (item.apu?.yieldPerShift ?? 1000) / 1000,
                        )}{" "}
                        {item.unit}
                      </td>
                      <td>
                        <button onClick={() => open(item)}>
                          {t("Ajustar rendimiento", "Adjust productivity")}
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {!found.some((i) => i.resources?.length) && (
            <p className="apu-pad">
              {t(
                "Crea un APU para definir su rendimiento.",
                "Create a unit analysis to set its productivity.",
              )}
            </p>
          )}
        </section>
      )}
      {workspace && section === "items" && (
        <>
          <div className="apu-main">
            <aside className="apu-panel apu-catalog">
              <h2>
                {t(
                  "Listado de partidas / APUs",
                  "Work items and unit analyses",
                )}
              </h2>
              <div className="apu-pad">
                <label>
                  {t("Categoría", "Category")}{" "}
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="">{t("Todas", "All")}</option>
                    {[
                      ...(items.some((item) => !item.apu?.category)
                        ? [t("Sin categoría", "Uncategorized")]
                        : []),
                      ...allCategories,
                    ].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                {Array.from(groups, ([group, rows]) => (
                  <details open key={group}>
                    <summary>
                      {group} ({rows.length})
                    </summary>
                    <ul>
                      {rows.map((item) => (
                        <li key={item.id}>
                          <button
                            disabled={busy}
                            aria-pressed={!draft && active?.id === item.id}
                            onClick={() => select(item.id)}
                          >
                            <strong>{item.code}</strong>{" "}
                            <span>{item.description}</span>
                            <small>{item.unit}</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
                {!found.length && (
                  <p>
                    {t(
                      "No hay partidas para estos filtros.",
                      "No work items match these filters.",
                    )}
                  </p>
                )}
              </div>
            </aside>
            <section className="apu-panel">
              <h2>
                {draft
                  ? t(
                      "Editar análisis de precio unitario",
                      "Edit unit price analysis",
                    )
                  : t("Detalle del APU", "Unit price analysis details")}
              </h2>
              {draft ? (
                <form className="apu-pad apu-flow" onSubmit={saveDraft}>
                  <div className="apu-fields">
                    <label>
                      {t("Código", "Code")}
                      <input
                        required
                        maxLength={40}
                        value={draft.code}
                        onChange={(e) =>
                          setDraft({ ...draft, code: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      {t("Partida", "Work item")}
                      <input
                        required
                        maxLength={160}
                        value={draft.description}
                        onChange={(e) =>
                          setDraft({ ...draft, description: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      {t("Categoría", "Category")}
                      <input
                        maxLength={80}
                        value={draft.apu.category}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            apu: { ...draft.apu, category: e.target.value },
                          })
                        }
                      />
                    </label>
                    <label>
                      {t("Unidad", "Unit")}
                      <select
                        value={draft.unit}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            unit: e.target.value as WorkItem["unit"],
                          })
                        }
                      >
                        {workUnits.map((u) => (
                          <option key={u}>{u}</option>
                        ))}
                      </select>
                    </label>
                    {(
                      [
                        [
                          "yieldPerShift",
                          t("Rendimiento por jornada", "Output per shift"),
                          1000,
                          "0.001",
                          "1000000",
                        ],
                        [
                          "overheadBps",
                          t("Indirectos (%)", "Overhead (%)"),
                          100,
                          "0",
                          "100",
                        ],
                        [
                          "profitBps",
                          t("Utilidad (%)", "Profit (%)"),
                          100,
                          "0",
                          "100",
                        ],
                      ] as const
                    ).map(([key, label, scale, min, max]) => (
                      <label key={key}>
                        {label}
                        <input
                          type="number"
                          required
                          min={min}
                          max={max}
                          step={key === "yieldPerShift" ? "0.001" : "0.01"}
                          value={draft.apu[key] / scale}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              apu: {
                                ...draft.apu,
                                [key]: Math.round(
                                  Number(e.target.value) * scale,
                                ),
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                    <label>
                      {t("Referencia de precios", "Price reference")}
                      <input
                        maxLength={160}
                        value={draft.priceSource}
                        onChange={(e) =>
                          setDraft({ ...draft, priceSource: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <label className="apu-check">
                    <input
                      type="checkbox"
                      checked={draft.active}
                      onChange={(e) =>
                        setDraft({ ...draft, active: e.target.checked })
                      }
                    />
                    {t("Activo en el catálogo", "Active in catalog")}
                  </label>
                  {draft.resources.map((r, i) => (
                    <fieldset key={i} className="apu-fields">
                      <legend>
                        {t("Recurso", "Resource")} {i + 1}
                      </legend>
                      <label>
                        {t("Tipo", "Type")}
                        <select
                          value={r.kind}
                          onChange={(e) =>
                            applyResource(i, {
                              kind: e.target.value as WorkResource["kind"],
                            })
                          }
                        >
                          {resourceKinds.map((key) => (
                            <option value={key} key={key}>
                              {kindLabels[key]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {t("Descripción del recurso", "Resource description")}
                        <input
                          required
                          maxLength={160}
                          value={r.description}
                          onChange={(e) =>
                            applyResource(i, { description: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        {t("Unidad del recurso", "Resource unit")}
                        <input
                          required
                          maxLength={20}
                          value={r.unit}
                          onChange={(e) =>
                            applyResource(i, { unit: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        {t("Cantidad", "Quantity")}
                        <input
                          required
                          type="number"
                          min=".001"
                          max="1000000"
                          step=".001"
                          value={r.quantity / 1000 || ""}
                          onChange={(e) =>
                            applyResource(i, {
                              quantity: Math.round(
                                Number(e.target.value) * 1000,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        {t("Tarifa USD", "Rate USD")}
                        <input
                          required
                          type="number"
                          min=".01"
                          max="1000000"
                          step=".01"
                          value={r.rateCents / 100 || ""}
                          onChange={(e) =>
                            applyResource(i, {
                              rateCents: Math.round(
                                Number(e.target.value) * 100,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        {t("Base de la cantidad", "Quantity basis")}
                        <select
                          value={r.perShift ? "shift" : "unit"}
                          onChange={(e) =>
                            applyResource(i, {
                              perShift: e.target.value === "shift",
                            })
                          }
                        >
                          <option value="unit">
                            {t("Por unidad de partida", "Per work item unit")}
                          </option>
                          <option value="shift">
                            {t("Por jornada", "Per shift")}
                          </option>
                        </select>
                      </label>
                      <output>
                        {t("Importe unitario", "Unit amount")} ·{" "}
                        {moneyOf(preview?.lines[i]?.amount ?? 0)}
                      </output>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            resources: draft.resources.filter(
                              (_, row) => row !== i,
                            ),
                          })
                        }
                      >
                        {t("Quitar recurso", "Remove resource")}
                      </button>
                    </fieldset>
                  ))}
                  <div className="apu-actions">
                    <button
                      type="button"
                      disabled={draft.resources.length >= 100}
                      onClick={() => addResource()}
                    >
                      {t("Añadir recurso", "Add resource")}
                    </button>
                    <select
                      aria-label={t(
                        "Agregar desde catálogo",
                        "Add from catalog",
                      )}
                      value=""
                      disabled={
                        draft.resources.length >= 100 || !catalog.length
                      }
                      onChange={(e) => {
                        const found = catalog.find(
                          (r) => r.id === e.target.value,
                        );
                        if (found)
                          addResource({
                            kind: found.kind,
                            description: found.description,
                            unit: found.unit,
                            rateCents: found.rateCents,
                            quantity: 1000,
                            perShift: found.kind === "labor",
                          });
                      }}
                    >
                      <option value="">
                        {t("Agregar desde catálogo", "Add from catalog")}
                      </option>
                      {catalog.map((r) => (
                        <option key={r.id} value={r.id}>
                          {kindLabels[r.kind]} · {r.description}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="apu-total">
                    {t("Precio unitario", "Unit price")} ·{" "}
                    <strong>
                      {moneyOf(preview?.total ?? 0)} / {draft.unit}
                    </strong>
                  </p>
                  <div className="apu-actions">
                    <button className="apu-primary" disabled={busy}>
                      {t("Guardar APU", "Save analysis")}
                    </button>
                    <button
                      disabled={busy}
                      type="button"
                      onClick={() => setDraft(undefined)}
                    >
                      {t("Cancelar", "Cancel")}
                    </button>
                  </div>
                </form>
              ) : active ? (
                <div className="apu-pad apu-flow">
                  <header className="apu-item-title">
                    <div>
                      <h3>
                        {active.code} · {active.description}
                      </h3>
                      <p>
                        {categorized(active)} · {active.unit} ·{" "}
                        {active.active
                          ? t("Activo", "Active")
                          : t("Archivado", "Archived")}
                      </p>
                    </div>
                    <strong>
                      {moneyOf(active.unitPriceCents)} / {active.unit}
                    </strong>
                  </header>
                  <div className="apu-actions">
                    <button disabled={busy} onClick={() => open(active)}>
                      {t("Editar", "Edit")}
                    </button>
                    {costs && (
                      <button
                        disabled={busy}
                        onClick={() => open(active, true)}
                      >
                        {t("Duplicar", "Duplicate")}
                      </button>
                    )}
                    <button disabled={busy} onClick={() => setRemove(!remove)}>
                      {t("Eliminar", "Delete")}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(
                          async () => {
                            await save({
                              action: "item",
                              ...active,
                              active: !active.active,
                            });
                          },
                          t("Estado actualizado.", "Status updated."),
                        )
                      }
                    >
                      {active.active
                        ? t("Archivar", "Archive")
                        : t("Reactivar", "Reactivate")}
                    </button>
                    {costs && (
                      <button disabled={busy} onClick={() => pdf(active)}>
                        <PiDownload />
                        {t("Descargar PDF", "Download PDF")}
                      </button>
                    )}
                  </div>
                  {remove && (
                    <div className="apu-confirm">
                      <p>
                        {t(
                          "¿Eliminar esta partida de tu catálogo? Si ya se utilizó en un expediente, puedes archivarla.",
                          "Delete this item from your catalog? If it has been used in a job file, you can archive it.",
                        )}
                      </p>
                      <div className="apu-actions">
                        <button
                          disabled={busy}
                          onClick={() =>
                            void run(
                              async () => {
                                await save({
                                  action: "remove-item",
                                  id: active.id,
                                });
                                select("");
                              },
                              t("Partida eliminada.", "Work item removed."),
                            )
                          }
                        >
                          {t("Confirmar eliminación", "Confirm removal")}
                        </button>
                        <button onClick={() => setRemove(false)}>
                          {t("Cancelar", "Cancel")}
                        </button>
                      </div>
                    </div>
                  )}
                  {costs ? (
                    <>
                      <p>
                        <b>{t("Rendimiento", "Productivity")}:</b>{" "}
                        {decimal.format(terms.yieldPerShift / 1000)}{" "}
                        {active.unit}/{t("jornada", "shift")}
                      </p>
                      <div className="apu-table">
                        <table>
                          <thead>
                            <tr>
                              {[
                                t("Recurso", "Resource"),
                                t("Unidad", "Unit"),
                                t("Cantidad", "Quantity"),
                                t("Tarifa", "Rate"),
                                t("Importe", "Amount"),
                              ].map((label) => (
                                <th scope="col" key={label}>
                                  {label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          {resourceKinds.map((k) => (
                            <tbody key={k}>
                              <tr className="apu-group" data-kind={k}>
                                <th scope="rowgroup" colSpan={4}>
                                  {kindLabels[k]}
                                </th>
                                <td>{moneyOf(costs.subtotals[k])}</td>
                              </tr>
                              {costs.lines
                                .filter((r) => r.kind === k)
                                .map((r, i) => (
                                  <tr key={i}>
                                    <td>{r.description}</td>
                                    <td>{r.unit}</td>
                                    <td>{decimal.format(r.consumption)}</td>
                                    <td>{moneyOf(r.rateCents)}</td>
                                    <td>{moneyOf(r.amount)}</td>
                                  </tr>
                                ))}
                            </tbody>
                          ))}
                        </table>
                      </div>
                      <dl className="apu-totals">
                        {[
                          [t("Costo directo", "Direct cost"), costs.direct],
                          [
                            t("Indirectos", "Overhead") +
                              " (" +
                              decimal.format(terms.overheadBps / 100) +
                              "%)",
                            costs.overhead,
                          ],
                          [
                            t(
                              "Utilidad sobre costo e indirectos",
                              "Profit on cost and overhead",
                            ) +
                              " (" +
                              decimal.format(terms.profitBps / 100) +
                              "%)",
                            costs.profit,
                          ],
                          [
                            t(
                              "Precio unitario de la partida",
                              "Work item unit price",
                            ),
                            costs.total,
                          ],
                        ].map(([label, value]) => (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd>{moneyOf(Number(value))}</dd>
                          </div>
                        ))}
                      </dl>
                    </>
                  ) : (
                    <p>
                      {t(
                        "Esta partida usa un precio manual. Edítala para añadir su análisis de costos.",
                        "This work item uses a manual price. Edit it to add a cost analysis.",
                      )}
                    </p>
                  )}
                  <p className="apu-dates">
                    {t("Creación", "Created")} ·{" "}
                    {formattedDate(active.createdAt)} ·{" "}
                    {t("Actualización", "Updated")} ·{" "}
                    {formattedDate(active.updatedAt)}
                  </p>
                  {active.active && editable.length > 0 && (
                    <div className="apu-actions">
                      <button onClick={() => setLink(!link)}>
                        {t("Vincular a una cotización", "Link to an estimate")}
                      </button>
                    </div>
                  )}
                  {link && (
                    <form
                      className="apu-fields"
                      onSubmit={(e) => attach(e, active)}
                    >
                      <label>
                        {t("Expediente", "Job file")}
                        <select name="estimate" required>
                          {editable.map((e) => (
                            <option value={e.id} key={e.id}>
                              {e.title}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {t("Cantidad a medir", "Quantity to measure")}
                        <input
                          name="quantity"
                          required
                          type="number"
                          min=".001"
                          max="1000000"
                          step=".001"
                        />
                      </label>
                      <label>
                        {t("Ubicación o elemento", "Location or element")}
                        <input name="location" maxLength={160} required />
                      </label>
                      <button className="apu-primary" disabled={busy}>
                        {t("Agregar medición", "Add takeoff")}
                      </button>
                    </form>
                  )}
                  {active.active && editable.length === 0 && (
                    <p className="apu-links">
                      <a href={path + "/proposals?new=1"}>
                        {t(
                          "Crear expediente para medir esta partida",
                          "Create a job file for this takeoff",
                        )}
                      </a>
                    </p>
                  )}
                  {inUse.length > 0 && (
                    <ul className="apu-links">
                      {inUse.map((e) => (
                        <li key={e.id}>
                          <a
                            href={
                              path +
                              "/proposals?" +
                              new URLSearchParams({ estimate: e.id })
                            }
                          >
                            {e.title}
                          </a>
                          {state.projects
                            .filter(
                              (p) =>
                                p.professionalId === professionalId &&
                                p.requestId &&
                                p.requestId === e.requestId,
                            )
                            .map((p) => (
                              <a key={p.id} href={path + "/projects/" + p.id}>
                                {t("Ver proyecto", "View project")}
                              </a>
                            ))}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : (
                <p className="apu-pad">
                  {t(
                    "Selecciona una partida o crea un APU para consultar su cálculo.",
                    "Choose a work item or create an analysis to see its calculation.",
                  )}
                </p>
              )}
            </section>
          </div>
          <div className="apu-bottom">
            <section className="apu-panel">
              <h2>
                {t("Composición del costo del APU", "Unit price composition")}
              </h2>
              <div className="apu-pad apu-chart">
                {costs ? (
                  <>
                    <div
                      aria-hidden="true"
                      style={{
                        background: slices.length
                          ? "conic-gradient(" + slices.join(",") + ")"
                          : "#e4e6e9",
                      }}
                    >
                      <strong>{moneyOf(costs.total)}</strong>
                    </div>
                    <ul>
                      {distribution.map(([label, value, color]) => (
                        <li key={label}>
                          <i style={{ background: color }} />
                          {label}
                          <b>
                            {moneyOf(value)} ·{" "}
                            {percent.format(
                              costs.total ? value / costs.total : 0,
                            )}
                          </b>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>
                    {t(
                      "Selecciona una partida con recursos.",
                      "Choose a work item with resources.",
                    )}
                  </p>
                )}
              </div>
            </section>
            <section className="apu-panel">
              <h2>
                <PiClock />
                {t("APUs recientes", "Recent unit analyses")}
              </h2>
              <ul className="apu-records apu-pad">
                {recent.map((item) => (
                  <li key={item.id}>
                    <button
                      onClick={() => {
                        setCategory("");
                        setQuery("");
                        select(item.id);
                      }}
                    >
                      {item.code} · {item.description}
                    </button>
                    <span>
                      {moneyOf(item.unitPriceCents)} / {item.unit} ·{" "}
                      {formattedDate(item.updatedAt)}
                    </span>
                  </li>
                ))}
              </ul>
              {!recent.length && (
                <p className="apu-pad">
                  {t("Aún no hay APUs.", "There are no unit analyses yet.")}
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  );
}
