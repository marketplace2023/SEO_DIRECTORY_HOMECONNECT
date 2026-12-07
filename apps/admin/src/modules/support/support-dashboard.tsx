import { useEffect, useRef, useState } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiClock,
  PiDownload,
  PiHeadset,
  PiPlus,
  PiShieldCheck,
  PiTicket,
  PiWarning,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { platformAllows } from "@/domain/platform-roles";
import {
  hourMs,
  priorities,
  supportAreas,
  supportTypes,
  ticketSla,
  ticketStart,
  ticketStates,
  type SupportPolicy,
  type SupportTicket,
} from "@/domain/support";
import { normalize } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable } from "../operations/admin-components";
import { ActivityChart, Donut } from "../overview/executive-charts";
import "../overview/executive-page.css";
import {
  formatStamp,
  NewTicket,
  options,
  slaLabels,
  SlaSettings,
  TicketDetail,
  type Customer,
} from "./support-forms";
import "./support-dashboard.css";

type Workspace = {
  tickets: SupportTicket[];
  customers: Customer[];
  policy: SupportPolicy;
};
const colors = [
  "#1379df",
  "#47a824",
  "#f3ae16",
  "#a24cde",
  "#ef4757",
  "#087c79",
  "#8a97a4",
];
const dayMs = hourMs * 24;
const duration = (ms: number) => {
  if (!Number.isFinite(ms)) return "—";
  const minutes = Math.round(Math.max(0, ms) / 60_000);
  return minutes >= 60
    ? Math.floor(minutes / 60) + " h " + (minutes % 60) + " min"
    : minutes + " min";
};
const average = (values: number[]) => {
  const known = values.filter(Number.isFinite);
  return known.length
    ? duration(known.reduce((sum, value) => sum + value, 0) / known.length)
    : "—";
};
const share = (part: number, total: number) =>
  total
    ? ((part / total) * 100).toLocaleString("es-US", {
        maximumFractionDigits: 1,
      }) + "%"
    : "—";
const queueLabel = (ticket: SupportTicket) =>
  ticket.queue ? supportAreas[ticket.queue] : "Sin asignar";
const humanAge = (ticket: SupportTicket, now: number) =>
  duration(
    (ticket.resolvedAt ? Date.parse(ticket.resolvedAt) : now) -
      Date.parse(ticketStart(ticket)),
  );

function breakdown<T extends string>(
  labels: Record<T, string>,
  tickets: SupportTicket[],
  key: (ticket: SupportTicket) => T,
  palette = colors,
) {
  return (Object.entries(labels) as [T, string][]).map(
    ([id, label], index) => ({
      label,
      count: tickets.filter((ticket) => key(ticket) === id).length,
      color: palette[index],
    }),
  );
}

function Bars({
  rows,
  total,
}: {
  rows: ReturnType<typeof breakdown>;
  total: number;
}) {
  return (
    <ul className="support-bars">
      {rows.map(({ label, count, color }) => (
        <li key={label}>
          <span>{label}</span>
          <progress
            value={count}
            max={total || 1}
            style={{ color }}
            aria-label={label}
          />
          <strong>
            {share(count, total)} ({count})
          </strong>
        </li>
      ))}
    </ul>
  );
}

export function SupportDashboard({
  initialQuery,
  waiting,
  policy,
}: {
  initialQuery: string;
  waiting: boolean;
  policy?: boolean;
}) {
  const { user } = useAuth();
  const write =
    !user?.platformAccess ||
    platformAllows(user.platformAccess, "support", true);
  const [data, setData] = useState<Workspace>();
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(
    policy ? "Política de SLA" : waiting || initialQuery ? "Bandeja" : "Resumen",
  );
  const [search, setSearch] = useState(initialQuery);
  const [status, setStatus] = useState(waiting ? "open" : "");
  const [priority, setPriority] = useState("");
  const [area, setArea] = useState("");
  const [flag, setFlag] = useState("");
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [limit, setLimit] = useState(30);
  const generation = useRef(0);

  async function refresh() {
    const request = ++generation.current;
    try {
      const workspace = await apiRequest<Workspace>("/api/support/admin");
      if (request === generation.current) {
        setData(workspace);
        setNow(Date.now());
      }
    } catch (failure) {
      if (request === generation.current) setError((failure as Error).message);
    }
  }
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15_000);
    return () => {
      generation.current++;
      clearInterval(timer);
    };
  }, []);
  async function save(path: string, body: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ id?: string }>(path, body);
      await refresh();
      setNotice(
        path.endsWith("/policy") ? "Política guardada." : "Ticket guardado.",
      );
      return { id: result.id ?? selected };
    } catch (failure) {
      setError((failure as Error).message);
      return {};
    } finally {
      setBusy(false);
    }
  }
  const tickets = data?.tickets ?? [];
  const total = tickets.length;
  const active = tickets.find(({ id }) => id === selected);
  const filtered = tickets.filter(
    (ticket) =>
      normalize(
        [
          ticket.number,
          ticket.subject,
          ticket.customer,
          queueLabel(ticket),
        ].join(" "),
      ).includes(normalize(search)) &&
      (!status || ticket.status === status) &&
      (!priority || (ticket.priority ?? "medium") === priority) &&
      (!area || (ticket.area ?? "general") === area) &&
      (!flag ||
        (flag === "late"
          ? ticketSla(ticket, now).state === "late"
          : flag === "due"
            ? ticketSla(ticket, now).dueSoon
            : flag === "escalated"
              ? ticket.escalated
              : !ticket.queue)),
  );
  const sla = tickets.map((ticket) => ticketSla(ticket, now));
  const within = sla.filter(({ state }) => state === "met").length;
  const late = sla.filter(({ state }) => state === "late").length;
  const dueSoon = sla.filter((row) => row.dueSoon).length;
  function showSlaAlerts(alert: "late" | "due") {
    setStatus("");
    setPriority("");
    setArea("");
    setSearch("");
    setFlag(alert);
    setTab("Bandeja");
  }
  const count = (key: SupportTicket["status"]) =>
    tickets.filter((ticket) => ticket.status === key).length;
  const intervals = Array.from(
    { length: 6 },
    (_, index) =>
      Math.floor(now / dayMs) * dayMs - ((6 - index) * 30 - 1) * dayMs,
  );
  const series = [
    {
      values: intervals.map(
        (start) =>
          sla.filter(
            (row) => row.start >= start && row.start < start + 30 * dayMs,
          ).length,
      ),
    },
    {
      values: intervals.map(
        (start) =>
          sla.filter(
            (row) => row.resolved >= start && row.resolved < start + 30 * dayMs,
          ).length,
      ),
    },
    {
      values: intervals.map(
        (start) =>
          tickets.filter((ticket, index) => {
            const end = Math.min(now, start + 30 * dayMs - 1);
            return (
              sla[index].start <= end &&
              (Number.isFinite(sla[index].resolved)
                ? sla[index].resolved > end
                : ticket.status !== "resolved")
            );
          }).length,
      ),
    },
  ];
  const headings = [
    "Ticket",
    "Asunto",
    "Solicitante",
    "Prioridad",
    "Estado",
    "Tiempo",
  ];
  function exportTickets() {
    const head = [
      ...headings,
      "Tipo",
      "Área",
      "Asignación",
      "Escalado",
      "SLA",
      "Apertura",
      "Primera respuesta",
      "Resolución",
      "Muestra",
    ];
    const rows = filtered.map((ticket) => [
      ticket.number,
      ticket.subject,
      ticket.customer,
      priorities[ticket.priority ?? "medium"],
      ticketStates[ticket.status],
      humanAge(ticket, now),
      supportTypes[ticket.type ?? "question"],
      supportAreas[ticket.area ?? "general"],
      queueLabel(ticket),
      ticket.escalated ? "Sí" : "No",
      slaLabels[ticketSla(ticket, now).state],
      ticketStart(ticket),
      ticket.firstResponseAt ?? null,
      ticket.resolvedAt ?? null,
      ticket.sample ? "Sí" : "No",
    ]);
    download(
      "homeconnect-tickets.csv",
      "\uFEFF" +
        [head, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n"),
      "text/csv;charset=utf-8",
    );
  }
  function openTicket(id: string) {
    setSelected(id);
    setCreating(false);
    setTab("Bandeja");
  }
  function ticketTable(rows: SupportTicket[], complete = false) {
    return (
      <AdminTable
        headings={complete ? [...headings, "Asignación", "SLA"] : headings}
        rows={rows.map((ticket) => [
          <button
            className="support-ticket-link"
            onClick={() => openTicket(ticket.id)}
            aria-label={"Ver " + ticket.number}
          >
            {ticket.number}
          </button>,
          <span>
            {ticket.subject}
            {ticket.sample && <span className="support-sample">Muestra</span>}
          </span>,
          ticket.customer,
          <span className={"support-pill " + (ticket.priority ?? "medium")}>
            {priorities[ticket.priority ?? "medium"]}
          </span>,
          <span className={"support-pill " + ticket.status}>
            {ticketStates[ticket.status]}
          </span>,
          humanAge(ticket, now),
          ...(complete
            ? [
                queueLabel(ticket) + (ticket.escalated ? " · Escalado" : ""),
                slaLabels[ticketSla(ticket, now).state],
              ]
            : []),
        ])}
        empty="No hay tickets para esta selección."
      />
    );
  }
  const cards = [
    {
      icon: PiTicket,
      label: "Tickets totales",
      value: total,
      detail: "Con número de seguimiento",
      tone: "blue",
    },
    {
      icon: PiCheckCircle,
      label: "Resueltos",
      value: count("resolved"),
      detail: share(count("resolved"), total),
      tone: "green",
    },
    {
      icon: PiClock,
      label: "En proceso",
      value: count("reviewing"),
      detail: share(count("reviewing"), total),
      tone: "amber",
    },
    {
      icon: PiWarning,
      label: "Abiertos",
      value: count("open"),
      detail: share(count("open"), total),
      tone: "red",
    },
    {
      icon: PiShieldCheck,
      label: "SLA cumplido",
      value: share(within, within + late),
      detail: within + late + " tickets evaluados",
      tone: "green",
    },
  ];

  return (
    <div className="support-dashboard">
      <header className="support-heading">
        <div>
          <h1>
            <PiHeadset /> Tickets y soporte
          </h1>
          <p>
            Gestiona incidencias, solicitudes y tiempos de atención del
            ecosistema.
          </p>
        </div>
        {data && write && (
          <button
            className="adm-button primary"
            onClick={() => {
              setCreating(true);
              setSelected("");
              setTab("Bandeja");
            }}
          >
            <PiPlus /> Nuevo ticket
          </button>
        )}
      </header>
      {error && (
        <p className="support-feedback failure" role="alert">
          {error}{" "}
          {!data && <button onClick={() => void refresh()}>Reintentar</button>}
        </p>
      )}
      {notice && (
        <p className="support-feedback" role="status">
          {notice}
        </p>
      )}
      {data ? (
        <>
          <div className="support-kpis">
            {cards.map(({ icon: Icon, label, value, detail, tone }) => (
              <div className={"support-kpi " + tone} key={label}>
                <Icon aria-hidden="true" />
                <span>{label}</span>
                <strong>{value.toLocaleString("es-US")}</strong>
                <small>{detail}</small>
              </div>
            ))}
          </div>
          <nav className="support-tabs" aria-label="Secciones de soporte">
            {["Resumen", "Bandeja", "Política de SLA"].map((label) => (
              <button
                key={label}
                aria-pressed={tab === label}
                onClick={() => setTab(label)}
              >
                {label}
              </button>
            ))}
          </nav>
          {tab === "Resumen" && (
            <div className="support-summary">
              <AdminPanel icon={<PiChartBar />} title="Evolución de tickets">
                <ActivityChart
                  intervals={intervals}
                  series={series}
                  labels={["Creados", "Resueltos", "Pendientes al cierre"]}
                  language="es"
                  period={180}
                />
              </AdminPanel>
              <AdminPanel icon={<PiTicket />} title="Tickets por tipo">
                <Donut
                  total={total}
                  caption="Tickets"
                  segments={breakdown(
                    supportTypes,
                    tickets,
                    ({ type }) => type ?? "question",
                  )}
                  language="es"
                />
              </AdminPanel>
              <AdminPanel
                icon={<PiTicket />}
                title="Últimos tickets"
                action={
                  <button
                    className="adm-button"
                    onClick={() => setTab("Bandeja")}
                  >
                    Ver todos
                  </button>
                }
              >
                {ticketTable(tickets.slice(0, 5))}
              </AdminPanel>
              <AdminPanel icon={<PiShieldCheck />} title="Cumplimiento de SLA">
                <Donut
                  total={within + late}
                  caption="Evaluados"
                  segments={[
                    { label: "Cumplidos", count: within, color: colors[1] },
                    { label: "Fuera del SLA", count: late, color: colors[4] },
                  ]}
                  language="es"
                />
                <dl className="support-stats">
                  <div>
                    <dt>Tiempo promedio de respuesta</dt>
                    <dd>
                      {average(
                        sla.map(({ replied, start }) => replied - start),
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Tiempo promedio de resolución</dt>
                    <dd>
                      {average(
                        sla.map(({ resolved, start }) => resolved - start),
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>En plazo, todavía en atención</dt>
                    <dd>
                      {sla.filter(({ state }) => state === "pending").length}
                    </dd>
                  </div>
                  <div>
                    <dt>Sin medición histórica</dt>
                    <dd>
                      {sla.filter(({ state }) => state === "unknown").length}
                    </dd>
                  </div>
                </dl>
                <div className="adm-actions">
                  {late > 0 && (
                    <button
                      className="adm-button"
                      onClick={() => showSlaAlerts("late")}
                    >
                      Ver tickets fuera de SLA ({late})
                    </button>
                  )}
                  {dueSoon > 0 && (
                    <button
                      className="adm-button"
                      onClick={() => showSlaAlerts("due")}
                    >
                      Vencen en las próximas 2 h ({dueSoon})
                    </button>
                  )}
                </div>
              </AdminPanel>
              <AdminPanel icon={<PiWarning />} title="Tickets por prioridad">
                <Bars
                  total={total}
                  rows={breakdown(
                    priorities,
                    tickets,
                    ({ priority }) => priority ?? "medium",
                    [colors[4], colors[2], colors[0]],
                  )}
                />
              </AdminPanel>
              <AdminPanel
                icon={<PiHeadset />}
                title="Tickets por módulo / área"
              >
                <Bars
                  total={total}
                  rows={breakdown(
                    supportAreas,
                    tickets,
                    ({ area }) => area ?? "general",
                  )}
                />
              </AdminPanel>
            </div>
          )}
          {tab === "Bandeja" && (
            <>
              <div className="support-filters">
                <label>
                  Buscar ticket
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Número, asunto o solicitante"
                  />
                </label>
                <label>
                  Estado
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="">Todos</option>
                    {options(ticketStates)}
                  </select>
                </label>
                <label>
                  Prioridad
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value)}
                  >
                    <option value="">Todas</option>
                    {options(priorities)}
                  </select>
                </label>
                <label>
                  Módulo
                  <select
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                  >
                    <option value="">Todos</option>
                    {options(supportAreas)}
                  </select>
                </label>
                <label>
                  Seguimiento
                  <select
                    value={flag}
                    onChange={(e) => setFlag(e.target.value)}
                  >
                    <option value="">Todos</option>
                    <option value="late">Fuera del SLA</option>
                    <option value="due">Vencen en las próximas 2 h</option>
                    <option value="escalated">Escalados</option>
                    <option value="unassigned">Sin asignar</option>
                  </select>
                </label>
                <button
                  className="adm-button"
                  disabled={!filtered.length}
                  onClick={exportTickets}
                >
                  <PiDownload /> Exportar CSV
                </button>
              </div>
              {(active || creating) && (
                <div className="support-editor">
                  {creating && (
                    <NewTicket
                      customers={data.customers}
                      busy={busy}
                      save={save}
                      close={(id) => (id ? openTicket(id) : setCreating(false))}
                    />
                  )}
                  {active && (
                    <TicketDetail
                      key={active.id}
                      ticket={active}
                      now={now}
                      write={write}
                      busy={busy}
                      save={save}
                      close={() => setSelected("")}
                    />
                  )}
                </div>
              )}
              <AdminPanel
                icon={<PiTicket />}
                title={"Bandeja de tickets (" + filtered.length + ")"}
              >
                {ticketTable(filtered.slice(0, limit), true)}
                {filtered.length > limit && (
                  <button
                    className="adm-button"
                    onClick={() => setLimit(limit + 30)}
                  >
                    Mostrar más
                  </button>
                )}
              </AdminPanel>
            </>
          )}
          {tab === "Política de SLA" && (
            <SlaSettings
              policy={data.policy}
              write={write}
              busy={busy}
              save={save}
            />
          )}
        </>
      ) : (
        !error && <p role="status">Cargando tickets…</p>
      )}
    </div>
  );
}
