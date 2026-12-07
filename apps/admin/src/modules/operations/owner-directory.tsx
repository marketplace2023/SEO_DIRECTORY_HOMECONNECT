import { useEffect, useState, type ReactNode } from "react";
import {
  PiUsers,
  PiCheckCircle,
  PiClock,
  PiXCircle,
  PiStar,
  PiChartBar,
  PiCalendar,
  PiClipboardText,
  PiStack,
  PiHeadphones,
  PiWarningCircle,
  PiUserPlus,
  PiFunnel,
} from "react-icons/pi";
import { usCounties } from "@/data/us-areas";
import { suspendedNow, type ManagedAccount } from "@/domain/admin-operations";
import { useStore } from "@/domain/store";
import { normalize } from "@/domain/types";
import { exportDirectory, RegistrationChart } from "./directory-tools";
import { Donut, executiveColors } from "../overview/executive-charts";
import { AdminPanel, AdminTable, linkTo } from "./admin-components";
import { useAdminOperations } from "./admin-provider";
import "./owner-directory.css";

const states = {
  active: {
    title: "Activa",
    plural: "Activos",
    color: executiveColors.green,
    badge: "ok",
    icon: PiCheckCircle,
  },
  pending: {
    title: "Pendiente",
    plural: "Pendientes",
    color: executiveColors.amber,
    badge: "wait",
    icon: PiClock,
  },
  suspended: {
    title: "Suspendida",
    plural: "Suspendidos",
    color: executiveColors.red,
    badge: "warn",
    icon: PiXCircle,
  },
} as const;
const stateOf = (account: ManagedAccount) =>
  suspendedNow(account.suspension)
    ? "suspended"
    : account.verified
      ? "active"
      : "pending";
const countyNames = new Map<string, string>(
  usCounties.map(([id, title]) => [id, title]),
);
const place = (row: ManagedAccount) =>
  row.area || countyNames.get(row.county ?? "") || "—";
const fmt = new Intl.NumberFormat("es-US");
const percent = new Intl.NumberFormat("es-US", {
  style: "percent",
  maximumFractionDigits: 1,
});
const calendar = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/New_York",
});
const dayKey = (iso: string) =>
  iso.length === 10 ? iso : calendar.format(new Date(iso));
const displayDate = (value?: string) =>
  value
    ? new Intl.DateTimeFormat("es-US", {
        dateStyle: "medium",
        timeZone: "America/New_York",
      }).format(new Date(value))
    : "—";

function Badge({ row }: { row: ManagedAccount }) {
  const status = states[stateOf(row)];
  return (
    <span className="adm-badge" data-status={status.badge}>
      {status.title}
    </span>
  );
}

function exportOwners(rows: ManagedAccount[], format: "xlsx" | "pdf") {
  return exportDirectory({
    title: "Usuarios finales",
    file: "home-connect-usuarios",
    format,
    columns: [
      ["Nombre", 27],
      ["Correo", 36],
      ["Teléfono", 19],
      ["Ciudad o ZIP", 30],
      ["Condado", 20],
      ["Fecha de registro", 21],
      ["Estado", 16],
    ],
    rows: rows.map((row) => [
      row.name,
      row.email,
      row.phone || "—",
      row.area || "—",
      countyNames.get(row.county ?? "") || "—",
      displayDate(row.registeredAt),
      states[stateOf(row)].title,
    ]),
  });
}

export function AdminOwnerDirectory({
  initialQuery,
  onInvite,
  edit,
  actions,
  form,
  formTitle,
}: {
  initialQuery: string;
  onInvite: () => void;
  edit: (row: ManagedAccount) => void;
  actions: (row: ManagedAccount) => ReactNode;
  form: ReactNode;
  formTitle?: string;
}) {
  const { data } = useAdminOperations();
  const { state } = useStore();
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState<"" | keyof typeof states>("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [county, setCounty] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [order, setOrder] = useState("recent");
  const [selected, setSelected] = useState("");
  const [history, setHistory] = useState(false);
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    if (formTitle) document.getElementById("owner-account-form")?.focus();
  }, [formTitle]);

  const accounts = (data?.accounts ?? []).filter((row) => row.role === "owner");
  const statusCounts = { active: 0, pending: 0, suspended: 0 };
  for (const row of accounts) statusCounts[stateOf(row)] += 1;
  const criteria = normalize(query).split(/\s+/).filter(Boolean);
  const filtered = accounts
    .filter((row) => {
      if (
        (status && stateOf(row) !== status) ||
        (county && row.county !== county)
      )
        return false;
      if (from || to) {
        if (!row.registeredAt) return false;
        const registered = dayKey(row.registeredAt);
        if ((from && registered < from) || (to && registered > to))
          return false;
      }
      const fields = normalize(
        [
          row.name,
          row.email,
          row.phone,
          row.area,
          countyNames.get(row.county ?? ""),
        ].join(" "),
      );
      return criteria.every(
        (term) =>
          fields.includes(term) ||
          (/^\d{3,}$/.test(term) &&
            Boolean(row.phone?.replace(/\D/g, "").includes(term))),
      );
    })
    .sort((a, b) =>
      order === "name"
        ? a.name.localeCompare(b.name, "es")
        : (b.registeredAt || "").localeCompare(a.registeredAt || "") ||
          a.name.localeCompare(b.name, "es"),
    );
  const pageSize = 12;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const listed = filtered.slice(current * pageSize, (current + 1) * pageSize);
  const picked = listed.find((row) => row.id === selected) ?? listed[0];
  const ownerIds = new Set(accounts.map((row) => row.id));
  const requests = state.requests.filter((row) => ownerIds.has(row.ownerId));
  const requestIds = new Set(requests.map((row) => row.id));
  const projects = state.projects.filter((row) =>
    requestIds.has(row.requestId),
  );
  const reviews = (data?.ownerReviews ?? []).filter((row) =>
    ownerIds.has(row.ownerId),
  );
  const published = reviews.filter((row) => row.status === "published");
  const tickets = (data?.tickets ?? []).filter((row) =>
    ownerIds.has(row.userId),
  );
  const average = (rows: typeof reviews) =>
    rows.length
      ? (rows.reduce((sum, row) => sum + row.rating, 0) / rows.length).toFixed(
          1,
        )
      : "—";
  const ownerRequests = requests.filter((row) => row.ownerId === picked?.id);
  const ownerRequestIds = new Set(ownerRequests.map((row) => row.id));
  const ownerProjects = projects.filter((row) =>
    ownerRequestIds.has(row.requestId),
  );
  const ownerReviews = reviews.filter((row) => row.ownerId === picked?.id);
  const ownerTickets = tickets.filter((row) => row.userId === picked?.id);
  const ownerReports =
    data?.reports.filter((row) => row.reporterId === picked?.id) ?? [];
  const statusRows = Object.entries(states).map(([id, detail]) => ({
    id: id as keyof typeof states,
    ...detail,
    count: statusCounts[id as keyof typeof states],
  }));
  const operations = [
    ["Solicitudes de servicio", requests.length, PiClipboardText],
    ["Proyectos creados", projects.length, PiStack],
    ["Reseñas publicadas", published.length, PiStar],
    ["Tickets de soporte", tickets.length, PiHeadphones],
  ] as const;
  const latest = [
    ...ownerRequests.map((item) => ({
      id: item.id,
      date: item.createdAt,
      title: "Solicitud · " + item.title,
      href: linkTo("leads", { q: item.title }),
    })),
    ...ownerProjects.map((item) => ({
      id: item.id,
      date: item.createdAt,
      title: "Proyecto · " + item.title,
      href: undefined,
    })),
    ...ownerReviews.map((item) => ({
      id: item.id,
      date: item.createdAt,
      title:
        "Reseña · " +
        item.rating +
        "/5 · " +
        ({
          published: "Publicada",
          pending: "Pendiente",
          rejected: "Rechazada",
        }[item.status] ?? item.status),
      href: linkTo("reviews", { q: item.id }),
    })),
    ...ownerTickets.map((item) => ({
      id: item.number,
      date: item.createdAt,
      title: "Ticket " + item.number + " · " + item.log,
      href: linkTo("support", { q: item.number }),
    })),
    ...ownerReports.map((item) => ({
      id: item.id,
      date: item.createdAt,
      title: "Denuncia · " + item.reason,
      href: linkTo("reviews", { report: item.id }),
    })),
    ...(data?.events ?? [])
      .filter((event) => event.subjectId === picked?.id)
      .map((item) => ({
        id: item.id,
        date: item.at,
        title:
          (
            {
              invite: "Invitación generada",
              "edit-account": "Perfil editado",
              suspend: "Cuenta suspendida",
              resume: "Cuenta reactivada",
              resend: "Invitación reenviada",
            } as Record<string, string>
          )[item.action] ?? item.action,
        href: undefined,
      })),
  ].sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  function resetPage() {
    setPage(0);
    setHistory(false);
  }
  function download(format: "xlsx" | "pdf") {
    setExporting(true);
    setExportError("");
    void exportOwners(filtered, format)
      .catch(() => setExportError("No se pudo exportar el listado."))
      .finally(() => setExporting(false));
  }

  return (
    <div className="owner-admin">
      <h1 className="owner-admin-title">
        <PiUsers /> Usuarios finales
      </h1>
      <p className="owner-intro">
        Administra las cuentas de propietarios y clientes, revisa su actividad y
        atiende sus incidencias.
      </p>
      <div className="adm-metrics exec-metrics owner-metrics">
        <div className="adm-metric" data-color="blue">
          <PiUsers />
          <strong>{fmt.format(accounts.length)}</strong>
          <span>Usuarios totales</span>
        </div>
        {statusRows.map(({ id, plural, count, icon: Icon }) => (
          <div
            className="adm-metric"
            key={id}
            data-color={
              id === "active" ? "green" : id === "pending" ? "gold" : "red"
            }
          >
            <Icon />
            <strong>{fmt.format(count)}</strong>
            <span>
              {plural} ·{" "}
              {percent.format(accounts.length ? count / accounts.length : 0)}
            </span>
          </div>
        ))}
        <div className="adm-metric" data-color="gold">
          <PiStar />
          <strong>{average(published)}</strong>
          <span>Calificación promedio de reseñas publicadas</span>
        </div>
      </div>
      <div className="owner-toolbar">
        <div
          className="owner-tabs"
          role="group"
          aria-label="Filtrar por estado"
        >
          {[
            { id: "" as const, plural: "Todos", count: accounts.length },
            ...statusRows,
          ].map((tab) => (
            <button
              type="button"
              className="adm-button"
              aria-pressed={status === tab.id}
              key={tab.id}
              onClick={() => {
                setStatus(tab.id);
                resetPage();
              }}
            >
              {tab.plural} ({fmt.format(tab.count)})
            </button>
          ))}
        </div>
        <div className="owner-controls">
          <label>
            <span className="sr-only">Nombre o correo</span>
            <input
              type="search"
              value={query}
              placeholder="Nombre, correo, teléfono, ciudad…"
              onChange={(event) => {
                setQuery(event.target.value);
                resetPage();
              }}
            />
          </label>
          <button
            type="button"
            className="adm-button"
            aria-controls="owner-filters"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <PiFunnel /> Filtros
          </button>
        </div>
      </div>
      <div
        hidden={!filtersOpen}
        id="owner-filters"
        className="adm-filters owner-filters"
      >
        <label>
          Condado
          <select
            value={county}
            onChange={(event) => {
              setCounty(event.target.value);
              resetPage();
            }}
          >
            <option value="">Todos los condados</option>
            {usCounties.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Registro desde
          <input
            type="date"
            max={to || undefined}
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              resetPage();
            }}
          />
        </label>
        <label>
          Registro hasta
          <input
            type="date"
            min={from || undefined}
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              resetPage();
            }}
          />
        </label>
        <label>
          Orden
          <select
            value={order}
            onChange={(event) => {
              setOrder(event.target.value);
              resetPage();
            }}
          >
            <option value="recent">Registro más reciente</option>
            <option value="name">Nombre A–Z</option>
          </select>
        </label>
        <button
          type="button"
          className="adm-button"
          onClick={() => {
            setQuery("");
            setCounty("");
            setFrom("");
            setTo("");
            setStatus("");
            setOrder("recent");
            resetPage();
          }}
        >
          Limpiar filtros
        </button>
      </div>
      <div className="owner-shortcuts">
        <button type="button" className="adm-button primary" onClick={onInvite}>
          <PiUserPlus /> Invitar usuario
        </button>
        <button
          type="button"
          className="adm-button"
          disabled={!filtered.length || exporting}
          onClick={() => download("xlsx")}
        >
          Exportar Excel
        </button>
        <button
          type="button"
          className="adm-button"
          disabled={!filtered.length || exporting}
          onClick={() => download("pdf")}
        >
          Exportar PDF
        </button>
        {exportError && <p role="alert">{exportError}</p>}
      </div>
      {formTitle ? (
        <div id="owner-account-form" tabIndex={-1}>
          <AdminPanel title={formTitle}>{form}</AdminPanel>
        </div>
      ) : (
        form
      )}
      <div className="owner-main">
        <AdminPanel title="Listado de usuarios finales" icon={<PiUsers />}>
          <AdminTable
            headings={[
              "Usuario",
              "Correo",
              "Ciudad / ZIP",
              "Registro",
              "Estado",
              "Acciones",
            ]}
            empty="No hay usuarios para estos filtros."
            rows={listed.map((row) => [
              <button
                type="button"
                className="owner-person"
                aria-pressed={picked?.id === row.id}
                onClick={() => {
                  setSelected(row.id);
                  setHistory(false);
                }}
              >
                <span aria-hidden="true">
                  {row.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((word) => word[0]?.toUpperCase())
                    .join("")}
                </span>
                <b>{row.name}</b>
              </button>,
              row.email,
              place(row),
              displayDate(row.registeredAt),
              <Badge row={row} />,
              actions(row),
            ])}
          />
          {filtered.length > 0 && (
            <div className="owner-pagination">
              <span aria-live="polite">
                {current * pageSize + 1}–
                {Math.min((current + 1) * pageSize, filtered.length)} de{" "}
                {fmt.format(filtered.length)}
              </span>
              <button
                type="button"
                className="adm-button"
                disabled={!current}
                onClick={() => {
                  setPage(current - 1);
                  setHistory(false);
                }}
              >
                Anterior
              </button>
              <button
                type="button"
                className="adm-button"
                disabled={current >= pages - 1}
                onClick={() => {
                  setPage(current + 1);
                  setHistory(false);
                }}
              >
                Siguiente
              </button>
            </div>
          )}
        </AdminPanel>
        <AdminPanel title="Detalle del usuario" icon={<PiUsers />}>
          {picked ? (
            <>
              <div className="owner-detail-heading">
                <div>
                  <strong>{picked.name}</strong>
                  <small>Propietario / cliente</small>
                </div>
                <Badge row={picked} />
              </div>
              <dl className="owner-detail">
                <dt>Correo</dt>
                <dd>
                  <a href={"mailto:" + picked.email}>{picked.email}</a>
                </dd>
                <dt>Teléfono</dt>
                <dd>{picked.phone || "—"}</dd>
                <dt>Ubicación</dt>
                <dd>{place(picked)}</dd>
                <dt>Registro</dt>
                <dd>{displayDate(picked.registeredAt)}</dd>
                <dt>Último acceso</dt>
                <dd>{displayDate(picked.lastAccess)}</dd>
                <dt>Actividad</dt>
                <dd>
                  {ownerRequests.length} solicitudes · {ownerProjects.length}{" "}
                  proyectos
                </dd>
                <dt>Reseñas</dt>
                <dd>
                  {ownerReviews.length} ·{" "}
                  {average(
                    ownerReviews.filter((row) => row.status === "published"),
                  )}
                </dd>
                <dt>Soporte</dt>
                <dd>
                  {ownerTickets.length} tickets · {ownerReports.length}{" "}
                  denuncias
                </dd>
                {stateOf(picked) === "suspended" && (
                  <>
                    <dt>Motivo</dt>
                    <dd>
                      {picked.suspension?.reason}
                      {picked.suspension?.until &&
                        " · Hasta " + displayDate(picked.suspension.until)}
                    </dd>
                  </>
                )}
              </dl>
              <div className="adm-actions">
                <button
                  className="adm-button primary"
                  type="button"
                  onClick={() => edit(picked)}
                >
                  Editar usuario
                </button>
                <button
                  className="adm-button"
                  type="button"
                  aria-expanded={history}
                  onClick={() => setHistory(!history)}
                >
                  {history ? "Ocultar actividad" : "Ver actividad"}
                </button>
              </div>
              {history && (
                <div className="owner-history">
                  <h3>Historial del usuario</h3>
                  {latest.length ? (
                    <ul>
                      {latest.map((item) => (
                        <li key={item.id}>
                          {item.href ? (
                            <a href={item.href}>{item.title}</a>
                          ) : (
                            <strong>{item.title}</strong>
                          )}
                          <small>{displayDate(item.date)}</small>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>Sin actividad registrada.</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="adm-empty">
              Selecciona una cuenta para ver sus datos.
            </p>
          )}
        </AdminPanel>
      </div>
      <div className="owner-analytics">
        <AdminPanel title="Usuarios por estado" icon={<PiUsers />}>
          <Donut
            total={accounts.length}
            caption="Usuarios"
            segments={statusRows.map((row) => ({
              label: row.plural,
              count: row.count,
              color: row.color,
            }))}
            language="es"
          />
        </AdminPanel>
        <AdminPanel
          title="Registro de usuarios · últimos 6 meses"
          icon={<PiCalendar />}
        >
          <RegistrationChart dates={accounts.map((row) => row.registeredAt)} />
        </AdminPanel>
        <AdminPanel title="Actividad de usuarios" icon={<PiChartBar />}>
          <ul className="owner-activity">
            {operations.map(([title, count, Icon]) => (
              <li key={title}>
                <Icon />
                <span>{title}</span>
                <b>{fmt.format(count)}</b>
              </li>
            ))}
          </ul>
          <a className="adm-button" href={linkTo("reviews", { view: "open" })}>
            <PiWarningCircle /> Gestionar denuncias
          </a>
        </AdminPanel>
      </div>
    </div>
  );
}
