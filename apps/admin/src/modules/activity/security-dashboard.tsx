import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  PiBell,
  PiChartBar,
  PiClock,
  PiDatabase,
  PiDownload,
  PiFileText,
  PiGlobe,
  PiKey,
  PiListChecks,
  PiLock,
  PiShieldCheck,
  PiUsers,
  PiWarning,
} from "react-icons/pi";
import { UsAreaMap } from "@/components/ecosystem/us-area-map";
import {
  accessAttempts,
  accessWindowMinutes,
  alertKinds,
  securityEventLabels,
  securityRetentionDays,
  sessionHours,
  type SecurityEvent,
  type SecurityEventKind,
  type SecurityOverview,
} from "@/domain/platform-security";
import { normalize } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { exportDirectory } from "../operations/directory-tools";
import { ActivityChart } from "../overview/executive-charts";
import "../overview/executive-page.css";
import "./security-dashboard.css";

const endpoint = "/api/admin/security-overview";
const dayMs = 86_400_000;
const nf = new Intl.NumberFormat("es-US");
const stamp = (at: string) =>
  new Date(at).toLocaleString("es-US", {
    dateStyle: "short",
    timeStyle: "short",
  });
const regions: Record<string, string> = {
  Georgia: "GA",
  Florida: "FL",
  Texas: "TX",
  "Carolina del Norte": "NC",
  Virginia: "VA",
};
const reportHeaders = [
  "Fecha",
  "Evento",
  "Cuenta",
  "Portal",
  "Origen",
  "Cantidad",
  "Seguimiento",
  "Detalle",
];
const isAlert = (entry: SecurityEvent) =>
  alertKinds.some((kind) => kind === entry.kind);
const canReview = (entry: SecurityEvent) =>
  isAlert(entry) && !entry.reviewed && entry.origin !== "Roles y permisos";
const label = (entry: SecurityEvent) =>
  entry.reviewed ? "Revisada" : canReview(entry) ? "Pendiente" : "Registrado";
const reportRow = (entry: SecurityEvent) => [
  stamp(entry.at),
  securityEventLabels[entry.kind],
  entry.actor ?? "—",
  entry.portal,
  entry.origin + (entry.sample ? " · Muestra" : ""),
  String(entry.count),
  label(entry),
  [entry.detail, entry.reviewed?.note].filter(Boolean).join(" · ") || "—",
];
const sum = (rows: SecurityEvent[]) =>
  rows.reduce((count, row) => count + row.count, 0);

export function SecurityDashboard({
  account,
  audit,
  initialView,
}: {
  account: ReactNode;
  audit: ReactNode;
  initialView?: string;
}) {
  const [data, setData] = useState<SecurityOverview>();
  const [tab, setTab] = useState(
    initialView === "account" ? "Mi cuenta" : "Resumen",
  );
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [source, setSource] = useState("");
  const [pending, setPending] = useState(false);
  const [active, setActive] = useState("");
  const [limit, setLimit] = useState(25);

  async function load() {
    try {
      setData(await apiRequest<SecurityOverview>(endpoint));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  function openTab(next: string, filter = "") {
    setTab(next);
    setKind(filter);
    setPending(false);
    setQuery("");
    setLimit(25);
    setActive("");
  }
  async function review(e: FormEvent<HTMLFormElement>, id: string) {
    e.preventDefault();
    const note = new FormData(e.currentTarget).get("note");
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(endpoint, { id, note });
      await load();
      setNotice("Revisión registrada en la bitácora.");
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <AdminPanel title="Seguridad" icon={<PiShieldCheck />}>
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
          <p role="status">Consultando actividad de seguridad…</p>
        )}
      </AdminPanel>
    );

  const now = Date.now();
  const nowDate = new Date(now);
  const events = data.events.filter(
    (entry) => !source || (source === "sample" ? entry.sample : !entry.sample),
  );
  const recent = events.filter(({ at }) => Date.parse(at) >= now - 30 * dayMs);
  const intervals = Array.from({ length: 6 }, (_, index) =>
    Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() - 5 + index, 1),
  );
  const period = Math.round(
    (Date.UTC(nowDate.getUTCFullYear(), nowDate.getUTCMonth() + 1, 1) -
      intervals[0]) /
      dayMs,
  );
  const series = [
    {
      values: intervals.map((start, i) =>
        sum(
          events.filter(
            ({ kind, at }) =>
              ["accepted", "rejected", "challenge", "blocked"].includes(kind) &&
              Date.parse(at) >= start &&
              Date.parse(at) < (intervals[i + 1] ?? now + 1),
          ),
        ),
      ),
    },
    ...(["accepted", "blocked"] as const).map((kind) => ({
      values: intervals.map((start, i) =>
        sum(
          events.filter(
            (entry) =>
              entry.kind === kind &&
              Date.parse(entry.at) >= start &&
              Date.parse(entry.at) < (intervals[i + 1] ?? now + 1),
          ),
        ),
      ),
    })),
  ];
  const mapCounts = new Map<string, number>();
  for (const entry of events) {
    const region = regions[entry.origin];
    if (entry.sample && region && entry.kind === "accepted")
      mapCounts.set(region, (mapCounts.get(region) ?? 0) + entry.count);
  }
  const mapTotal = [...mapCounts.values()].reduce(
    (total, count) => total + count,
    0,
  );
  const scoped = tab === "Alertas" ? recent.filter(isAlert) : events;
  const results = scoped.filter(
    (entry) =>
      (!kind || entry.kind === kind) &&
      (!pending || canReview(entry)) &&
      normalize(reportRow(entry).join(" ")).includes(normalize(query)),
  );
  const detail = scoped.find(({ id }) => id === active);
  const totals = [
    [PiUsers, "Cuentas activas", nf.format(data.active), "blue"],
    [PiKey, "Roles de acceso", nf.format(data.roles.length), "blue"],
    [
      PiShieldCheck,
      "MFA habilitado",
      data.eligibleForMfa
        ? Math.round((data.withMfa * 100) / data.eligibleForMfa) + "%"
        : "—",
      "green",
    ],
    [
      PiWarning,
      "Intentos bloqueados",
      nf.format(sum(recent.filter(({ kind }) => kind === "blocked"))),
      "red",
    ],
    [PiFileText, "Eventos de seguridad", nf.format(sum(events)), "purple"],
    [PiClock, "Estado del registro", "Disponible", "green"],
  ] as const;
  async function exportReport(format: "csv" | "pdf") {
    const rows = results.map(reportRow);
    if (format === "csv") {
      download(
        "homeconnect-seguridad.csv",
        "\uFEFF" +
          [reportHeaders, ...rows]
            .map((row) => row.map(csvCell).join(","))
            .join("\r\n"),
        "text/csv;charset=utf-8",
      );
      return;
    }
    try {
      await exportDirectory({
        title: "Seguridad y trazabilidad",
        file: "homeconnect-seguridad",
        format: "pdf",
        columns: reportHeaders.map((name, index) => [
          name,
          [18, 28, 25, 20, 27, 10, 18, 42][index],
        ]),
        rows,
      });
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  const showLog = tab === "Alertas" || tab === "Auditoría";
  return (
    <div className="sec-dashboard">
      <header className="sec-heading">
        <div>
          <h1>
            <PiShieldCheck /> Seguridad
          </h1>
          <p>
            Supervisa accesos, permisos y eventos de seguridad del ecosistema.
          </p>
        </div>
        <button
          className="adm-button"
          onClick={() => {
            setError("");
            void load();
          }}
        >
          Actualizar datos
        </button>
      </header>
      {error && (
        <div role="alert" className="sec-note sec-error">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="sec-note">
          {notice}
        </div>
      )}
      <div className="sec-kpis">
        {totals.map(([Icon, name, value, tone]) => (
          <div key={name} data-tone={tone}>
            <Icon aria-hidden="true" />
            <span>{name}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="sec-toolbar">
        <nav className="sec-tabs" aria-label="Secciones de Seguridad">
          {["Resumen", "Alertas", "Auditoría", "Mi cuenta"].map((name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => openTab(name)}
            >
              {name}
            </button>
          ))}
        </nav>
        {data.sampleWorkspace && (
          <label className="sec-source">
            Origen de los eventos
            <select
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setActive("");
              }}
            >
              <option value="">Reales y ficticios</option>
              <option value="real">Solo reales</option>
              <option value="sample">Solo ficticios</option>
            </select>
          </label>
        )}
      </div>
      {tab === "Resumen" && (
        <>
          <div className="sec-grid">
            <AdminPanel
              title="Actividad y accesos del sistema"
              icon={<PiChartBar />}
            >
              <ActivityChart
                intervals={intervals}
                period={period}
                series={series}
                labels={["Intentos de inicio", "Accesos válidos", "Bloqueados"]}
                language="es"
              />
              <p className="sec-caption">
                Hasta {nf.format(data.maxEvents)} registros recientes de los
                últimos {securityRetentionDays} días. Bloqueos del indicador en
                los últimos 30 días.
              </p>
            </AdminPanel>
            <AdminPanel title="Accesos por ubicación" icon={<PiGlobe />}>
              {mapTotal ? (
                <div className="sec-geography">
                  <UsAreaMap language="es" counts={mapCounts} />
                  <ul>
                    {Object.entries(regions)
                      .filter(([, code]) => mapCounts.has(code))
                      .map(([region, code]) => (
                        <li key={code}>
                          <span>{region}</span>
                          <strong>
                            {Math.round(
                              ((mapCounts.get(code) ?? 0) / mapTotal) * 100,
                            )}
                            %
                          </strong>
                        </li>
                      ))}
                  </ul>
                </div>
              ) : (
                <p>
                  Los accesos reales se agrupan por origen de red disponible,
                  sin geolocalización.
                </p>
              )}
              {mapTotal > 0 && (
                <p className="sec-caption">
                  Distribución de accesos válidos ficticios por estado.
                </p>
              )}
            </AdminPanel>
            <AdminPanel
              title="Roles y permisos"
              icon={<PiUsers />}
              action={
                <a className="adm-button" href={linkTo("roles")}>
                  Gestionar roles
                </a>
              }
            >
              <AdminTable
                headings={["Rol", "Cuentas activas", "Alcance"]}
                rows={data.roles.map((row) => [
                  row.label + (row.sample ? " · Muestra" : ""),
                  row.users,
                  row.scope,
                ])}
                empty="No hay roles disponibles."
              />
            </AdminPanel>
            <AdminPanel
              title="Alertas de seguridad · últimos 30 días"
              icon={<PiBell />}
              action={
                <button
                  className="adm-button"
                  onClick={() => openTab("Alertas")}
                >
                  Ver alertas
                </button>
              }
            >
              <AdminTable
                headings={["Evento", "Cantidad", "Por revisar"]}
                rows={alertKinds.map((kind) => {
                  const matches = recent.filter((entry) => entry.kind === kind);
                  return [
                    <button
                      className="sec-link"
                      onClick={() => openTab("Alertas", kind)}
                    >
                      {securityEventLabels[kind]}
                    </button>,
                    nf.format(sum(matches)),
                    nf.format(matches.filter(canReview).length),
                  ];
                })}
                empty="No hay alertas."
              />
            </AdminPanel>
          </div>
          <div className="sec-bottom">
            <AdminPanel title="Política de acceso" icon={<PiLock />}>
              <ul className="sec-checks">
                <li>
                  Inicio de sesión limitado a {accessAttempts} intentos en{" "}
                  {accessWindowMinutes} minutos por cuenta y origen de red.
                </li>
                <li>
                  Sesiones con vigencia de {sessionHours} horas y revocación
                  desde «Mi cuenta».
                </li>
                <li>
                  MFA activo en {data.withMfa} de {data.eligibleForMfa} cuentas
                  administrativas y de contratistas elegibles.
                </li>
                <li>
                  {data.production
                    ? "MFA requerido para operaciones administrativas protegidas en producción."
                    : "Entorno local de desarrollo. La política de producción exige MFA para operaciones administrativas protegidas."}
                </li>
              </ul>
              <button
                className="adm-button"
                onClick={() => openTab("Mi cuenta")}
              >
                Administrar mi cuenta
              </button>
            </AdminPanel>
            <AdminPanel
              title="Copias de seguridad y recuperación"
              icon={<PiDatabase />}
            >
              {data.backup ? (
                <dl className="sec-backup">
                  <div>
                    <dt>Última copia ficticia</dt>
                    <dd>{stamp(data.backup.at)}</dd>
                  </div>
                  <div>
                    <dt>Frecuencia de muestra</dt>
                    <dd>{data.backup.frequency}</dd>
                  </div>
                  <div>
                    <dt>Retención de muestra</dt>
                    <dd>{data.backup.retention} días</dd>
                  </div>
                </dl>
              ) : (
                <p>
                  El estado de las copias del servidor se supervisa en la
                  infraestructura del despliegue.
                </p>
              )}
              <p className="sec-caption">
                {data.backup
                  ? "Ejemplo local. Los respaldos y restauraciones reales se ejecutan en infraestructura."
                  : "Estado de última copia no comunicado a este panel."}
              </p>
            </AdminPanel>
            <AdminPanel
              title="Auditoría y trazabilidad"
              icon={<PiListChecks />}
            >
              <ul className="sec-checks">
                <li>Historial de accesos y alertas revisadas.</li>
                <li>Movimientos de permisos y operaciones administrativas.</li>
                <li>Exportación del registro filtrado en CSV o PDF.</li>
              </ul>
              <button
                className="adm-button"
                onClick={() => openTab("Auditoría")}
              >
                Abrir auditoría
              </button>
            </AdminPanel>
          </div>
          {audit}
        </>
      )}
      {tab === "Mi cuenta" && account}
      {showLog && (
        <>
          <div className="sec-filters">
            <label>
              Buscar evento
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cuenta, origen, portal o detalle"
              />
            </label>
            <label>
              Tipo de evento
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">Todos</option>
                {Object.entries(securityEventLabels)
                  .filter(
                    ([key]) =>
                      tab !== "Alertas" || alertKinds.some((k) => k === key),
                  )
                  .map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
            {tab === "Alertas" && (
              <label className="sec-check">
                <input
                  type="checkbox"
                  checked={pending}
                  onChange={(e) => setPending(e.target.checked)}
                />{" "}
                Solo por revisar
              </label>
            )}
            <button
              className="adm-button"
              disabled={!results.length}
              onClick={() => void exportReport("csv")}
            >
              <PiDownload /> Exportar CSV
            </button>
            <button
              className="adm-button"
              disabled={!results.length}
              onClick={() => void exportReport("pdf")}
            >
              <PiDownload /> Exportar PDF
            </button>
          </div>
          {detail && (
            <AdminPanel
              title={securityEventLabels[detail.kind]}
              icon={<PiShieldCheck />}
              action={
                <button className="adm-button" onClick={() => setActive("")}>
                  Cerrar
                </button>
              }
            >
              <p>
                {stamp(detail.at)} · {detail.origin}
                {detail.sample ? " · Muestra ficticia" : ""} · {label(detail)}
              </p>
              {detail.detail && <p>{detail.detail}</p>}
              {detail.reviewed && (
                <p>
                  Revisión del {stamp(detail.reviewed.at)}.{" "}
                  {detail.reviewed.note}
                </p>
              )}
              {canReview(detail) && (
                <form
                  key={detail.id}
                  className="sec-review"
                  onSubmit={(e) => void review(e, detail.id)}
                >
                  <label>
                    Nota de revisión
                    <textarea
                      name="note"
                      required
                      minLength={5}
                      maxLength={400}
                      rows={2}
                    />
                  </label>
                  <button className="adm-button primary" disabled={busy}>
                    Marcar como revisada
                  </button>
                </form>
              )}
            </AdminPanel>
          )}
          <AdminPanel
            title={
              tab === "Alertas" ? "Detalle de alertas" : "Bitácora de seguridad"
            }
            icon={<PiListChecks />}
          >
            <AdminTable
              headings={[...reportHeaders.slice(0, 7), "Acciones"]}
              rows={results.slice(0, limit).map((entry) => [
                ...reportRow(entry).slice(0, 6),
                <span className="sec-pill" data-status={label(entry)}>
                  {label(entry)}
                </span>,
                <button
                  className="adm-button"
                  onClick={() => setActive(entry.id)}
                  aria-label={
                    "Ver " +
                    securityEventLabels[entry.kind] +
                    " de " +
                    stamp(entry.at)
                  }
                >
                  Ver detalle
                </button>,
              ])}
              empty="No hay eventos para estos filtros."
            />
            {results.length > limit && (
              <button
                className="adm-button"
                onClick={() => setLimit(limit + 25)}
              >
                Mostrar más
              </button>
            )}
          </AdminPanel>
        </>
      )}
    </div>
  );
}
