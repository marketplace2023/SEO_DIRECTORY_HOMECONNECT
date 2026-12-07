import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  PiArrowRight,
  PiArrowsClockwise,
  PiChartBar,
  PiChatsCircle,
  PiClock,
  PiDownload,
  PiGear,
  PiKey,
  PiLink,
  PiListChecks,
  PiPlug,
  PiPlus,
  PiPuzzlePiece,
  PiShieldCheck,
  PiStorefront,
  PiWarning,
} from "react-icons/pi";
import { FaSlack } from "react-icons/fa6";
import {
  SiGoogleads,
  SiMailchimp,
  SiMeta,
  SiStripe,
  SiZapier,
} from "react-icons/si";
import { useAuth } from "@/auth/auth-provider";
import { platformAllows } from "@/domain/platform-roles";
import {
  integrationCategories,
  integrationState,
  providerCatalog,
  runtimeFor,
  type Integration,
  type IntegrationEvent,
  type IntegrationWorkspace,
  type Provider,
} from "@/domain/integrations";
import { normalize } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { ActivityChart, Donut } from "../overview/executive-charts";
import "../overview/executive-page.css";
import "./integrations.css";

const endpoint = "/api/integrations/registry";
const featured = {
  google: [PiStorefront, "#1768d8"],
  googleAds: [SiGoogleads, "#1768d8"],
  meta: [SiMeta, "#0866ff"],
  stripe: [SiStripe, "#635bff"],
  mailchimp: [SiMailchimp, "#775800"],
  twilio: [PiChatsCircle, "#d61943"],
  slack: [FaSlack, "#651e67"],
  zapier: [SiZapier, "#b43b00"],
} as const;
const colors = [
  "#0075de",
  "#39a33b",
  "#e8a303",
  "#dd6044",
  "#8847cb",
  "#87949f",
];
const day = 86_400_000;
const stamp = (value?: string) =>
  value
    ? new Date(value).toLocaleString("es-US", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "—";
const frequencies = {
  0: "Manual",
  1: "Cada hora",
  24: "Cada día",
  168: "Cada semana",
};
const states = [
  "Activa",
  "Con error",
  "Inactiva",
  "Configurada",
  "Pendiente",
  "Inventariada",
];
const choices = (labels: Record<string, string>) =>
  Object.entries(labels).map(([key, label]) => (
    <option key={key} value={key}>
      {label}
    </option>
  ));

function IntegrationEditor({
  workspace,
  row,
  provider,
  save,
  close,
  busy,
}: {
  workspace: IntegrationWorkspace;
  row?: Integration;
  provider: Provider;
  save: (body: unknown) => Promise<boolean>;
  close: () => void;
  busy: boolean;
}) {
  const [selected, setSelected] = useState(row?.provider ?? provider);
  const [name, setName] = useState(
    row?.name ?? (provider === "custom" ? "" : providerCatalog[provider][0]),
  );
  const [category, setCategory] = useState(
    row?.category ?? providerCatalog[provider][1],
  );
  const [demo, setDemo] = useState(Boolean(row?.demo));
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (
      await save({
        action: "save",
        id: row?.id,
        name,
        provider: selected,
        category,
        notes: form.get("notes"),
        enabled: form.has("enabled"),
        interval: demo ? Number(form.get("interval")) : 0,
        demo,
        sampleError: demo && form.has("sampleError"),
      })
    )
      close();
  }
  return (
    <AdminPanel
      title={row ? "Editar integración" : "Agregar integración"}
      icon={<PiGear />}
      action={
        <button className="adm-button" onClick={close}>
          Cerrar
        </button>
      }
    >
      <form className="int-form" onSubmit={submit}>
        <label>
          Proveedor
          <select
            value={selected}
            onChange={(e) => {
              const provider = e.target.value as Provider;
              setSelected(provider);
              setCategory(providerCatalog[provider][1]);
              if (!row)
                setName(
                  provider === "custom" ? "" : providerCatalog[provider][0],
                );
            }}
          >
            {choices(
              Object.fromEntries(
                Object.entries(providerCatalog).map(([key, value]) => [
                  key,
                  value[0],
                ]),
              ),
            )}
          </select>
        </label>
        <label>
          Nombre
          <input
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Categoría
          <select
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as Integration["category"])
            }
          >
            {choices(integrationCategories)}
          </select>
        </label>
        <label className="int-wide">
          Notas operativas
          <textarea
            name="notes"
            maxLength={500}
            rows={2}
            defaultValue={row?.notes}
            placeholder="Finalidad o responsable de la conexión"
          />
        </label>
        <label className="int-check">
          <input
            type="checkbox"
            name="enabled"
            defaultChecked={row?.enabled ?? true}
          />{" "}
          Activar registro
        </label>
        {workspace.allowDemo && (
          <label className="int-check">
            <input
              type="checkbox"
              checked={demo}
              disabled={!!row}
              onChange={(e) => setDemo(e.target.checked)}
            />{" "}
            Simulación local
          </label>
        )}
        {demo && (
          <>
            <label>
              Frecuencia de simulación
              <select name="interval" defaultValue={row?.interval ?? 0}>
                {choices(frequencies)}
              </select>
            </label>
            <label className="int-check">
              <input
                type="checkbox"
                name="sampleError"
                defaultChecked={row?.sampleError}
              />{" "}
              Simular fallo al sincronizar
            </label>
          </>
        )}
        <div className="int-wide int-notice">
          <PiShieldCheck /> Las claves y tokens se configuran en el servidor.
          Usa este formulario para metadatos operativos.
        </div>
        <button className="adm-button primary" disabled={busy}>
          Guardar integración
        </button>
      </form>
    </AdminPanel>
  );
}

export function IntegrationsPage() {
  const { user } = useAuth();
  const write =
    !user?.platformAccess ||
    platformAllows(user.platformAccess, "integrations", true);
  const [workspace, setWorkspace] = useState<IntegrationWorkspace>();
  const [tab, setTab] = useState("Resumen");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [eventFilter, setEventFilter] = useState("");
  const [selected, setSelected] = useState("");
  const [editor, setEditor] = useState<{ id?: string; provider: Provider }>();
  const [limit, setLimit] = useState(20);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  async function load() {
    const version = ++request.current;
    try {
      const data = await apiRequest<IntegrationWorkspace>(endpoint);
      if (request.current === version) setWorkspace(data);
    } catch (failure) {
      if (request.current === version) setError((failure as Error).message);
    }
  }
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 20_000);
    return () => {
      request.current++;
      clearInterval(timer);
    };
  }, []);
  async function save(body: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(endpoint, body);
      await load();
      setNotice("Operación registrada.");
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  function add(provider: Provider = "custom") {
    setTab("Inventario");
    setEditor({ provider });
    setSelected("");
  }
  function view(row: Integration) {
    setSelected(row.id);
    setEditor(undefined);
    setTab("Inventario");
  }
  function edit(row: Integration) {
    view(row);
    setEditor({ id: row.id, provider: row.provider });
  }
  function openInventory(filter = "") {
    setSearch("");
    setCategory("");
    setStatus(filter);
    setSelected("");
    setEditor(undefined);
    setTab("Inventario");
  }
  function history(id = "") {
    setEventFilter(id);
    setLimit(20);
    setTab("Historial");
  }
  if (!workspace)
    return (
      <AdminPanel title="Integraciones" icon={<PiPuzzlePiece />}>
        {error ? (
          <p role="alert">
            {error}{" "}
            <button
              className="adm-button"
              onClick={() => {
                setError("");
                void load();
              }}
            >
              Reintentar
            </button>
          </p>
        ) : (
          <p role="status">Consultando integraciones…</p>
        )}
      </AdminPanel>
    );
  const { connections, events } = workspace;
  const syncs = events.filter(({ kind }) => kind === "Sincronización");
  const latest = new Map<string, IntegrationEvent>();
  for (const entry of syncs)
    if (!latest.has(entry.connectionId)) latest.set(entry.connectionId, entry);
  const stateOf = (row: Integration) =>
    integrationState(workspace, row, latest.get(row.id));
  const rows = connections.filter(
    (row) =>
      (!category || row.category === category) &&
      (!status || stateOf(row) === status) &&
      normalize(
        [row.name, providerCatalog[row.provider][0], row.notes].join(" "),
      ).includes(normalize(search)),
  );
  const active = connections.find(({ id }) => id === selected);
  const audit = events.filter(
    ({ connectionId }) => !eventFilter || connectionId === eventFilter,
  );
  const today = new Date();
  const startMonth = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1);
  const intervals = Array.from({ length: 6 }, (_, index) =>
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 5 + index, 1),
  );
  const period = Math.round(
    (Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1) -
      intervals[0]) /
      day,
  );
  const series = [undefined, "Correcto", "Error"].map((outcome) => ({
    values: intervals.map(
      (start, index) =>
        syncs.filter((entry) => {
          const at = Date.parse(entry.at);
          return (
            at >= start &&
            at < (intervals[index + 1] ?? Date.now() + 1) &&
            (!outcome || entry.result === outcome)
          );
        }).length,
    ),
  }));
  const metrics = [
    [
      PiLink,
      "Integraciones activas",
      connections.filter((row) =>
        ["Activa", "Configurada"].includes(stateOf(row)),
      ).length,
      "green",
    ],
    [PiPlug, "Conexiones totales", connections.length, "blue"],
    [
      PiArrowsClockwise,
      "Sincronizaciones del mes",
      syncs.filter(({ at }) => Date.parse(at) >= startMonth).length,
      "amber",
    ],
    [
      PiWarning,
      "Conexiones con error",
      connections.filter((row) => stateOf(row) === "Con error").length,
      "red",
    ],
    [PiClock, "Última sincronización", stamp(syncs[0]?.at), "purple"],
  ] as const;
  const segments = Object.entries(integrationCategories).map(
    ([key, label], index) => ({
      label,
      count: connections.filter((row) => row.category === key).length,
      color: colors[index],
    }),
  );
  function table(list: Integration[]) {
    return (
      <AdminTable
        headings={[
          "Servicio / Integración",
          "Categoría",
          "Estado",
          "Última sincronización",
          "Acciones",
        ]}
        rows={list.map((row) => [
          <span>
            <strong>{row.name}</strong>
            {row.demo && <span className="int-badge">Muestra ficticia</span>}
          </span>,
          <span className="int-category" data-category={row.category}>
            {integrationCategories[row.category]}
          </span>,
          <span className="int-badge" data-state={stateOf(row)}>
            {stateOf(row)}
          </span>,
          stamp(latest.get(row.id)?.at),
          <div className="int-row-actions">
            <button
              className="adm-button"
              onClick={() => view(row)}
              aria-label={"Ver " + row.name}
            >
              Ver
            </button>
            {write && (
              <button
                className="adm-button"
                onClick={() => edit(row)}
                aria-label={"Editar " + row.name}
              >
                <PiGear aria-hidden="true" />
              </button>
            )}
          </div>,
        ])}
        empty="No hay integraciones para esta selección."
      />
    );
  }
  function exportEvents() {
    const headings = [
      "Fecha",
      "Integración",
      "Responsable",
      "Evento",
      "Resultado",
      "Detalle",
      "Muestra",
    ];
    const rows = audit.map((item) => [
      item.at,
      item.connection,
      item.actor,
      item.kind,
      item.result,
      item.detail,
      item.demo ? "Sí" : "No",
    ]);
    download(
      "homeconnect-integraciones.csv",
      "\uFEFF" +
        [headings, ...rows]
          .map((row) => row.map(csvCell).join(","))
          .join("\r\n"),
      "text/csv;charset=utf-8",
    );
  }
  const editable = connections.find(({ id }) => id === editor?.id);
  return (
    <div className="int-dashboard">
      <header className="int-heading">
        <div>
          <h1>
            <PiPuzzlePiece /> Integraciones
          </h1>
          <p>
            Administra conexiones, revisa su configuración y monitorea sus
            ejecuciones.
          </p>
        </div>
        {write && (
          <button className="adm-button primary" onClick={() => add()}>
            <PiPlus /> Agregar integración
          </button>
        )}
      </header>
      {error && (
        <div className="int-notice int-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="int-notice" role="status">
          {notice}
        </div>
      )}
      <div className="int-kpis">
        {metrics.map(([Icon, label, value, color]) => (
          <div key={label} data-color={color}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
            <strong>{value.toLocaleString("es-US")}</strong>
          </div>
        ))}
      </div>
      {connections.some((row) => row.demo) && (
        <p className="int-dataset">
          Los indicadores incluyen conexiones y ejecuciones ficticias de la
          demostración local.
        </p>
      )}
      <nav className="int-tabs" aria-label="Secciones de integraciones">
        {["Resumen", "Inventario", "Historial", "Configuración real"].map(
          (name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => (name === "Historial" ? history() : setTab(name))}
            >
              {name}
            </button>
          ),
        )}
      </nav>
      {tab === "Resumen" && (
        <div className="int-summary">
          <div className="int-grid">
            <AdminPanel
              title="Integraciones por categoría"
              icon={<PiChartBar />}
            >
              <Donut
                total={connections.length}
                caption="Integraciones"
                segments={segments}
                language="es"
              />
            </AdminPanel>
            <AdminPanel
              title="Evolución de sincronizaciones"
              icon={<PiArrowsClockwise />}
            >
              <ActivityChart
                intervals={intervals}
                period={period}
                series={series}
                labels={["Ejecuciones", "Correctas", "Errores"]}
                language="es"
              />
            </AdminPanel>
            <div className="int-inventory">
              <AdminPanel
                title="Integraciones del ecosistema"
                icon={<PiPlug />}
                action={
                  <button
                    className="adm-button"
                    onClick={() => openInventory()}
                  >
                    Ver todas
                  </button>
                }
              >
                {table(connections.slice(0, 8))}
              </AdminPanel>
            </div>
            <AdminPanel
              title="Integraciones destacadas"
              icon={<PiPuzzlePiece />}
            >
              <div className="int-featured">
                {(Object.keys(featured) as (keyof typeof featured)[]).map(
                  (provider) => {
                    const [Icon, color] = featured[provider];
                    const row =
                      connections.find(
                        (item) => item.provider === provider && !item.demo,
                      ) ??
                      connections.find((item) => item.provider === provider);
                    return (
                      <button
                        className="adm-button"
                        key={provider}
                        disabled={!row && !write}
                        onClick={() => (row ? view(row) : add(provider))}
                      >
                        <Icon aria-hidden="true" style={{ color }} />
                        <strong>{providerCatalog[provider][0]}</strong>
                        <small>
                          {row?.demo
                            ? "Muestra"
                            : integrationCategories[
                                providerCatalog[provider][1]
                              ]}
                        </small>
                      </button>
                    );
                  },
                )}
                {write && (
                  <button
                    className="adm-button int-add-tile"
                    onClick={() => add()}
                  >
                    <PiPlus aria-hidden="true" />
                    <strong>Añadir servicio</strong>
                  </button>
                )}
              </div>
            </AdminPanel>
          </div>
          <aside className="int-quick">
            <AdminPanel title="Información y control" icon={<PiShieldCheck />}>
              <div className="int-quick-list">
                <button onClick={() => openInventory()}>
                  <PiGear aria-hidden="true" />
                  <span>
                    <strong>Gestión de integraciones</strong>
                    <small>
                      Consulta, edita y activa servicios del inventario.
                    </small>
                  </span>
                  <PiArrowRight aria-hidden="true" />
                </button>
                <button onClick={() => openInventory("Con error")}>
                  <PiWarning aria-hidden="true" />
                  <span>
                    <strong>Conexiones con error</strong>
                    <small>
                      Abre las incidencias y revisa la última ejecución.
                    </small>
                  </span>
                  <PiArrowRight aria-hidden="true" />
                </button>
                <button onClick={() => setTab("Configuración real")}>
                  <PiKey aria-hidden="true" />
                  <span>
                    <strong>Claves y configuración</strong>
                    <small>
                      Consulta el estado de los proveedores configurados en el
                      servidor.
                    </small>
                  </span>
                  <PiArrowRight aria-hidden="true" />
                </button>
                <button onClick={() => history()}>
                  <PiListChecks aria-hidden="true" />
                  <span>
                    <strong>Trazabilidad y registros</strong>
                    <small>
                      Revisa sincronizaciones, resultados y cambios. Exporta el
                      historial en CSV.
                    </small>
                  </span>
                  <PiArrowRight aria-hidden="true" />
                </button>
              </div>
            </AdminPanel>
          </aside>
        </div>
      )}
      {tab === "Inventario" && (
        <>
          <div className="int-filters">
            <label>
              Buscar integración
              <input
                type="search"
                placeholder="Servicio, proveedor o nota"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <label>
              Categoría
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">Todas</option>
                {choices(integrationCategories)}
              </select>
            </label>
            <label>
              Estado
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Todos</option>
                {states.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          </div>
          {editor && write && (
            <IntegrationEditor
              key={editor.id ?? editor.provider}
              workspace={workspace}
              provider={editor.provider}
              row={editable}
              save={save}
              close={() => setEditor(undefined)}
              busy={busy}
            />
          )}
          {active && !editor && (
            <AdminPanel
              title={active.name}
              icon={<PiPlug />}
              action={
                <button className="adm-button" onClick={() => setSelected("")}>
                  Cerrar
                </button>
              }
            >
              <div className="int-detail">
                <span className="int-badge" data-state={stateOf(active)}>
                  {stateOf(active)}
                </span>
                {active.demo && (
                  <span className="int-badge">Simulación local</span>
                )}
                <p>
                  {providerCatalog[active.provider][2]} {active.notes}
                </p>
                {active.demo ? (
                  <p>
                    Frecuencia {frequencies[active.interval]} · Próxima
                    ejecución {stamp(active.nextAt)}
                  </p>
                ) : (
                  <p>
                    {runtimeFor(workspace, active)?.label ??
                      "Proveedor en inventario"}{" "}
                    ·{" "}
                    {runtimeFor(workspace, active)?.details ??
                      "Sin conector operativo desde este panel."}
                  </p>
                )}
                {latest.get(active.id) && (
                  <p>{latest.get(active.id)?.detail}</p>
                )}
                <div className="adm-actions">
                  {write && (
                    <button
                      className="adm-button"
                      onClick={() =>
                        setEditor({ id: active.id, provider: active.provider })
                      }
                    >
                      Editar configuración
                    </button>
                  )}
                  {write && (
                    <button
                      className="adm-button"
                      disabled={busy || !active.enabled}
                      onClick={() =>
                        void save({ action: "check", id: active.id })
                      }
                    >
                      Verificar configuración
                    </button>
                  )}
                  {write && active.demo && (
                    <button
                      className="adm-button primary"
                      disabled={busy || !active.enabled}
                      onClick={() =>
                        void save({ action: "sync", id: active.id })
                      }
                    >
                      Simular sincronización
                    </button>
                  )}
                  <button
                    className="adm-button"
                    onClick={() => history(active.id)}
                  >
                    Ver historial
                  </button>
                </div>
              </div>
            </AdminPanel>
          )}
          <AdminPanel
            title={"Inventario de integraciones (" + rows.length + ")"}
            icon={<PiPlug />}
          >
            {table(rows)}
          </AdminPanel>
        </>
      )}
      {tab === "Historial" && (
        <AdminPanel
          title="Historial de conexiones y eventos"
          icon={<PiListChecks />}
          action={
            <button
              className="adm-button"
              disabled={!audit.length}
              onClick={exportEvents}
            >
              <PiDownload /> Exportar CSV
            </button>
          }
        >
          <div className="int-filters">
            <label>
              Integración
              <select
                value={eventFilter}
                onChange={(e) => {
                  setEventFilter(e.target.value);
                  setLimit(20);
                }}
              >
                <option value="">Todas</option>
                {connections.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                    {row.demo ? " · Muestra" : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <AdminTable
            headings={[
              "Fecha",
              "Integración",
              "Responsable",
              "Evento",
              "Resultado",
              "Detalle",
            ]}
            rows={audit.slice(0, limit).map((entry) => [
              stamp(entry.at),
              entry.connection + (entry.demo ? " · Muestra" : ""),
              entry.actor,
              entry.kind,
              <span className="int-badge" data-state={entry.result}>
                {entry.result}
              </span>,
              entry.detail,
            ])}
            empty="Todavía no hay eventos para esta selección."
          />
          {audit.length > limit && (
            <button className="adm-button" onClick={() => setLimit(limit + 20)}>
              Mostrar más
            </button>
          )}
        </AdminPanel>
      )}
      {tab === "Configuración real" && (
        <AdminPanel
          title="Estado de la configuración del servidor"
          icon={<PiShieldCheck />}
        >
          <p>
            La verificación consulta parámetros del servidor. La autorización y
            las operaciones de cada proveedor se realizan desde su módulo.
          </p>
          <div className="int-runtime">
            {(
              Object.entries(workspace.runtime) as [
                keyof IntegrationWorkspace["runtime"],
                IntegrationWorkspace["runtime"][keyof IntegrationWorkspace["runtime"]],
              ][]
            ).map(([provider, info]) => (
              <article key={provider}>
                <h3>{providerCatalog[provider][0]}</h3>
                <strong>{info.label}</strong>
                <p>{info.details}</p>
                <div className="adm-actions">
                  {(provider === "google" || provider === "serpApi") && (
                    <a className="adm-button" href={linkTo("local-seo")}>
                      Abrir SEO local
                    </a>
                  )}
                  {write && (
                    <button
                      className="adm-button"
                      onClick={() => add(provider)}
                    >
                      Registrar en inventario
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </AdminPanel>
      )}
    </div>
  );
}
