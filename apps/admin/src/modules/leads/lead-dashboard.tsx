import { useState } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiClipboardText,
  PiClock,
  PiFunnel,
  PiGear,
  PiShareNetwork,
  PiUsers,
  PiXCircle,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { categories, services } from "@/data/catalog";
import { defaultTerritory, resolveTerritory } from "@/domain/coverage-network";
import { defaultLeadRules } from "@/domain/lead-distribution";
import { platformAllows } from "@/domain/platform-roles";
import { useStore } from "@/domain/store";
import { normalize, type Proposal } from "@/domain/types";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { useAdminOperations } from "../operations/admin-provider";
import { exportDirectory } from "../operations/directory-tools";
import { Donut } from "../overview/executive-charts";
import { LeadDetails, LeadRulesEditor } from "./lead-details";
import {
  elapsed,
  leadStage,
  mean,
  monthlyVolume,
  originLabel,
  stages,
  tally,
  type Stage,
} from "./lead-metrics";
import "./lead-dashboard.css";

const colors = [
  "#1877c6",
  "#389622",
  "#a76a00",
  "#7c3ca9",
  "#c31e29",
  "#5e6e82",
];
const number = new Intl.NumberFormat("es");
const percent = new Intl.NumberFormat("es", {
  style: "percent",
  maximumFractionDigits: 1,
});
const stamp = new Intl.DateTimeFormat("es", { dateStyle: "medium" });
const duration = (minutes: number | null) =>
  minutes === null
    ? "Sin datos"
    : minutes < 60
      ? `${Math.round(minutes)} min`
      : `${number.format(Math.round(minutes / 6) / 10)} h`;
const withColors = (rows: ReturnType<typeof tally>) =>
  rows.map((row, index) => ({ ...row, color: colors[index % colors.length] }));
const columns: [string, number][] = [
  ["ID", 24],
  ["Solicitud", 44],
  ["Cliente", 28],
  ["Servicio", 30],
  ["Ubicación", 33],
  ["Estado", 20],
  ["Contratista", 30],
  ["Origen", 25],
  ["Recibido", 25],
  ["Cotizaciones", 15],
];

export function LeadDashboard({
  initialQuery = "",
  professionalId = "",
}: {
  initialQuery?: string;
  professionalId?: string;
}) {
  const { user } = useAuth();
  const { state } = useStore();
  const { data } = useAdminOperations();
  const canEdit = platformAllows(user?.platformAccess, "leads", true);
  const [query, setQuery] = useState(initialQuery);
  const [stage, setStage] = useState<Stage | "">("");
  const [zone, setZone] = useState("");
  const [category, setCategory] = useState("");
  const [source, setSource] = useState("");
  const [days, setDays] = useState(0);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState("");
  const [editingRules, setEditingRules] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const rules = data?.leadRules ?? defaultLeadRules;
  const territory = state.territory ?? defaultTerritory(data?.zips);
  const proposalsByRequest = new Map<string, Proposal[]>();
  for (const proposal of state.proposals) {
    const list = proposalsByRequest.get(proposal.requestId) ?? [];
    list.push(proposal);
    proposalsByRequest.set(proposal.requestId, list);
  }
  const projectByRequest = new Map(
    state.projects.map((project) => [project.requestId, project]),
  );
  const professionals = new Map(
    state.professionals.map(({ id, name }) => [id, name]),
  );
  const professionalName = (id?: string) =>
    id ? (professionals.get(id) ?? id) : "Distribución general";
  const contractor = (id?: string) => (id ? professionalName(id) : "—");
  const search = normalize(query.trim());
  const since = Date.now() - days * 86_400_000;
  const records = state.requests
    .map((row) => {
      const proposals = proposalsByRequest.get(row.id) ?? [];
      const project = projectByRequest.get(row.id);
      const resolved = resolveTerritory(row.location, territory);
      const zoneId =
        territory.cities.find(({ id }) => id === resolved.area?.city)?.zoneId ??
        resolved.area?.county ??
        "";
      const zoneName = territory.zones.find(({ id }) => id === zoneId)?.name;
      const client =
        data?.leadClients?.[row.id] || row.guestContact?.name || "Cliente";
      const service =
        services.find(({ id }) => id === row.serviceId)?.name.es ??
        row.serviceId;
      const categoryName =
        categories.find(({ id }) => id === row.categoryId)?.name.es ??
        row.categoryId;
      const professional = project?.professionalId ?? row.professionalId;
      return {
        row,
        proposals,
        project,
        zoneId,
        zoneName,
        client,
        service,
        categoryName,
        professional,
        source: originLabel(row),
        stage: leadStage(row, proposals),
      };
    })
    .filter(
      ({ row, proposals, project }) =>
        !professionalId ||
        row.professionalId === professionalId ||
        proposals.some(
          (proposal) => proposal.professionalId === professionalId,
        ) ||
        project?.professionalId === professionalId,
    )
    .sort((a, b) => b.row.createdAt.localeCompare(a.row.createdAt));
  const scope = records.filter(
    (item) =>
      (!zone || item.zoneId === zone) &&
      (!category || item.row.categoryId === category) &&
      (!source || item.source === source) &&
      (!days || Date.parse(item.row.createdAt) >= since) &&
      normalize(
        [
          item.row.id,
          item.row.title,
          item.client,
          item.row.location,
          item.zoneName,
          item.service,
          item.categoryName,
          contractor(item.professional),
        ].join(" "),
      ).includes(search),
  );
  const visible = scope.filter((item) => !stage || item.stage === stage);
  const counts = Object.fromEntries(
    tally(scope.map((item) => item.stage)).map(({ label, count }) => [
      label,
      count,
    ]),
  );
  const selectedRecord = records.find(({ row }) => row.id === selected);
  const pageSize = 12;
  const currentPage = Math.min(
    page,
    Math.max(0, Math.ceil(visible.length / pageSize) - 1),
  );
  const pageStart = currentPage * pageSize;
  const total = visible.length;
  const months = monthlyVolume(visible.map(({ row }) => row));
  const peak = Math.max(1, ...months.map(({ count }) => count));
  const funnel = [
    ["Leads recibidos", total],
    [
      "Con contratista",
      visible.filter(({ professional, proposals, project }) =>
        Boolean(professional || proposals.length || project),
      ).length,
    ],
    [
      "Con cotización",
      visible.filter(({ proposals }) => proposals.length > 0).length,
    ],
    ["Proyectos", visible.filter(({ project }) => Boolean(project)).length],
  ] as const;
  const byContractor = tally(
    visible.flatMap(({ professional }) => (professional ? [professional] : [])),
  );
  const contractorTotal = byContractor.reduce(
    (sum, item) => sum + item.count,
    0,
  );
  const selectedIds = new Set(visible.map(({ row }) => row.id));
  const reviewValues = (data?.leadRatings ?? [])
    .filter(({ requestId }) => selectedIds.has(requestId))
    .map(({ rating }) => rating);
  const rating = mean(reviewValues);
  const averages = [
    [
      "Asignación registrada",
      duration(
        mean(
          visible.flatMap(({ row }) =>
            elapsed(
              row.createdAt,
              row.lead?.history
                .filter(({ professionalId: id }) => Boolean(id))
                .at(-1)?.at,
            ),
          ),
        ),
      ),
    ],
    [
      "Primera cotización",
      duration(
        mean(
          visible.flatMap(({ row, proposals }) =>
            elapsed(
              row.createdAt,
              proposals.map(({ createdAt }) => createdAt).sort()[0],
            ),
          ),
        ),
      ),
    ],
    [
      "Satisfacción del cliente",
      rating === null
        ? "Sin datos"
        : `${number.format(Math.round(rating * 10) / 10)} / 5`,
    ],
  ];
  const metrics = [
    ["", "Leads totales", PiUsers, scope.length],
    ["assigned", stages.assigned, PiCheckCircle, counts.assigned ?? 0],
    ["pending", stages.pending, PiClock, counts.pending ?? 0],
    ["following", stages.following, PiShareNetwork, counts.following ?? 0],
    ["unqualified", stages.unqualified, PiXCircle, counts.unqualified ?? 0],
  ] as const;
  function changeStage(value: Stage | "") {
    setStage(value);
    setPage(0);
  }
  function saved(notice: string) {
    setSelected("");
    setEditingRules(false);
    setMessage(notice);
  }
  async function report(format: "csv" | "xlsx") {
    const rows = visible.map((item) => [
      item.row.id,
      item.row.title,
      item.client,
      item.service,
      item.row.location,
      item.row.status === "awarded" ? "Convertido" : stages[item.stage],
      contractor(item.professional),
      item.source,
      item.row.createdAt,
      String(item.proposals.length),
    ]);
    try {
      setError("");
      if (format === "csv") {
        const content = [columns.map(([label]) => label), ...rows]
          .map((row) => row.map(csvCell).join(","))
          .join("\r\n");
        download(
          "leads-y-distribucion.csv",
          "\ufeff" + content,
          "text/csv;charset=utf-8",
        );
      } else
        await exportDirectory({
          title: "Leads y distribución",
          file: "leads-y-distribucion",
          columns,
          rows,
          format,
        });
      setMessage("Reporte descargado.");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <section className="lead-dashboard">
      <header className="lead-heading">
        <div>
          <h1>
            <PiShareNetwork /> Leads y distribución
          </h1>
          <p>
            Califica solicitudes, distribúyelas por oficio y zona, y mide su
            conversión en proyectos.
          </p>
        </div>
        <div className="lead-actions">
          {professionalId && (
            <a className="adm-button" href={linkTo("leads")}>
              Ver todas las solicitudes
            </a>
          )}
          <button
            type="button"
            className="adm-button"
            onClick={() => void report("csv")}
          >
            Descargar CSV
          </button>
          <button
            type="button"
            className="adm-button"
            onClick={() => void report("xlsx")}
          >
            Descargar Excel
          </button>
        </div>
      </header>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="lead-metrics" aria-label="Indicadores de distribución">
        {metrics.map(([value, label, Icon, count]) => (
          <button
            type="button"
            key={label}
            className="lead-metric"
            data-tone={value}
            aria-pressed={stage === value}
            onClick={() => changeStage(value)}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
            <strong>{number.format(count)}</strong>
            {value && (
              <small>
                {scope.length ? percent.format(count / scope.length) : "—"}
              </small>
            )}
          </button>
        ))}
      </div>
      <div className="lead-filters">
        <label className="lead-search">
          Buscar lead
          <input
            type="search"
            placeholder="Solicitud, cliente, contratista o ZIP…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
          />
        </label>
        <label>
          Estado
          <select
            value={stage}
            onChange={(event) => changeStage(event.target.value as Stage | "")}
          >
            <option value="">Todos</option>
            {Object.entries(stages).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Zona
          <select
            value={zone}
            onChange={(event) => {
              setZone(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todas</option>
            {territory.zones.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Categoría
          <select
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todas</option>
            {[
              ...new Map(
                records.map(({ row, categoryName }) => [
                  row.categoryId,
                  categoryName,
                ]),
              ),
            ]
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Origen
          <select
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todos</option>
            {[...new Set(records.map((item) => item.source))]
              .sort()
              .map((label) => (
                <option key={label}>{label}</option>
              ))}
          </select>
        </label>
        <label>
          Período
          <select
            value={days}
            onChange={(event) => {
              setDays(Number(event.target.value));
              setPage(0);
            }}
          >
            <option value={0}>Todo el historial</option>
            <option value={30}>Últimos 30 días</option>
            <option value={90}>Últimos 90 días</option>
          </select>
        </label>
      </div>
      <div className="lead-trio">
        <AdminPanel title="Leads por período" icon={<PiChartBar />}>
          <ol
            className="lead-months"
            aria-label="Solicitudes por mes, últimos seis meses"
          >
            {months.map(({ label, count }) => (
              <li key={label}>
                <strong>{count}</strong>
                <div style={{ height: `${(count / peak) * 76}px` }} />
                <small>{label}</small>
              </li>
            ))}
          </ol>
        </AdminPanel>
        <AdminPanel
          title="Distribución por categoría"
          icon={<PiClipboardText />}
        >
          <Donut
            total={total}
            caption="Leads"
            segments={withColors(
              tally(visible.map((item) => item.categoryName)),
            )}
            language="es"
          />
        </AdminPanel>
        <AdminPanel title="Conversión del ecosistema" icon={<PiFunnel />}>
          <ol className="lead-funnel">
            {funnel.map(([label, value], index) => (
              <li
                key={label}
                style={{ "--step": index } as React.CSSProperties}
              >
                <span>{label}</span>
                <strong>{number.format(value)}</strong>
              </li>
            ))}
          </ol>
          <p className="lead-conversion">
            Conversión a proyecto{" "}
            <strong>
              {total ? percent.format(funnel[3][1] / total) : "—"}
            </strong>
          </p>
        </AdminPanel>
      </div>
      <div className="lead-work">
        <AdminPanel
          title="Listado de leads recientes"
          icon={<PiClipboardText />}
          action={<span>{number.format(total)} solicitudes</span>}
        >
          <AdminTable
            headings={[
              "Lead / cliente",
              "Servicio",
              "Zona / ZIP",
              "Estado",
              "Asignado a",
              "Acción",
            ]}
            empty="No hay leads para los filtros aplicados."
            rows={visible.slice(pageStart, pageStart + pageSize).map((item) => [
              <div>
                <strong>{item.row.title}</strong>
                <small>
                  {item.client} · {stamp.format(new Date(item.row.createdAt))}
                </small>
                <small>{item.row.id}</small>
              </div>,
              item.service,
              <div>
                {item.row.location}
                {item.zoneName && <small>{item.zoneName}</small>}
              </div>,
              <span className="lead-status" data-tone={item.stage}>
                {item.row.status === "awarded"
                  ? "Convertido"
                  : stages[item.stage]}
              </span>,
              contractor(item.professional),
              <button
                type="button"
                className="adm-button"
                onClick={() => setSelected(item.row.id)}
              >
                Ver lead
              </button>,
            ])}
          />
          {total > pageSize && (
            <nav className="lead-actions" aria-label="Paginación de leads">
              <button
                className="adm-button"
                disabled={!currentPage}
                onClick={() => setPage(currentPage - 1)}
              >
                Anterior
              </button>
              <span>
                {pageStart + 1}–{Math.min(pageStart + pageSize, total)} de{" "}
                {total}
              </span>
              <button
                className="adm-button"
                disabled={pageStart + pageSize >= total}
                onClick={() => setPage(currentPage + 1)}
              >
                Siguiente
              </button>
            </nav>
          )}
        </AdminPanel>
        <AdminPanel title="Reglas de distribución" icon={<PiGear />}>
          <dl className="lead-detail-list">
            <div>
              <dt>Zona o ZIP</dt>
              <dd>Según cobertura activa</dd>
            </div>
            <div>
              <dt>Categoría y oficio</dt>
              <dd>Según los servicios de la ficha</dd>
            </div>
            <div>
              <dt>Disponibilidad automática</dt>
              <dd>
                {rules.pausedIds.length} pausados ·{" "}
                {rules.maxOpen || "Sin límite de"} leads abiertos
                {rules.maxOpen ? " por contratista" : ""}
              </dd>
            </div>
            <div>
              <dt>Prioridad automática</dt>
              <dd>
                {rules.priority === "workload"
                  ? "Menor carga"
                  : "Calificación y carga"}
              </dd>
            </div>
            <div>
              <dt>Modo para nuevos leads</dt>
              <dd>{rules.mode === "manual" ? "Manual" : "Automático"}</dd>
            </div>
          </dl>
          {canEdit && (
            <button
              type="button"
              className="adm-button"
              onClick={() => setEditingRules(true)}
            >
              Configurar reglas
            </button>
          )}
        </AdminPanel>
      </div>
      <div className="lead-trio">
        <AdminPanel title="Distribución por contratista" icon={<PiUsers />}>
          {byContractor.length ? (
            <ol className="lead-contractors">
              {byContractor.slice(0, 5).map(({ label, count }) => (
                <li key={label}>
                  <span>{professionalName(label)}</span>
                  <progress
                    aria-label={professionalName(label)}
                    value={count}
                    max={contractorTotal}
                  />
                  <strong>
                    {count} · {percent.format(count / contractorTotal)}
                  </strong>
                </li>
              ))}
            </ol>
          ) : (
            <p className="adm-empty">No hay asignaciones en esta selección.</p>
          )}
        </AdminPanel>
        <AdminPanel title="Origen de leads" icon={<PiShareNetwork />}>
          <Donut
            total={total}
            caption="Leads"
            segments={withColors(tally(visible.map((item) => item.source)))}
            language="es"
          />
        </AdminPanel>
        <AdminPanel title="Desempeño" icon={<PiClock />}>
          <dl className="lead-detail-list">
            {averages.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="lead-note">
            Promedios de solicitudes con fechas registradas y de evaluaciones
            publicadas.
          </p>
        </AdminPanel>
      </div>
      {selectedRecord && (
        <LeadDetails
          key={selectedRecord.row.id}
          row={selectedRecord.row}
          proposals={selectedRecord.proposals}
          state={state}
          territory={territory}
          rules={rules}
          canEdit={canEdit}
          client={selectedRecord.client}
          professionalName={professionalName}
          close={() => setSelected("")}
          saved={saved}
        />
      )}
      {editingRules && (
        <LeadRulesEditor
          initial={rules}
          professionals={state.professionals}
          close={() => setEditingRules(false)}
          saved={saved}
        />
      )}
    </section>
  );
}
