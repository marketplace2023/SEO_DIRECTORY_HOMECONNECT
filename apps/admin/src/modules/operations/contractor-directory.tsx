import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  PiChartBar,
  PiCalendar,
  PiCheckCircle,
  PiClock,
  PiDownloadSimple,
  PiFunnel,
  PiHardHat,
  PiPauseCircle,
  PiSealCheck,
  PiStack,
  PiStar,
  PiUserPlus,
  PiWarningCircle,
} from "react-icons/pi";
import { categories } from "@/data/catalog";
import { usCounties } from "@/data/us-areas";
import type { ManagedAccount } from "@/domain/admin-operations";
import { useStore } from "@/domain/store";
import { normalize } from "@/domain/types";
import { isUsProfessional } from "@/domain/us-area";
import { portalHref } from "@/lib/portals";
import { Donut, executiveColors } from "../overview/executive-charts";
import { AdminPanel, AdminTable, linkTo } from "./admin-components";
import { useAdminOperations } from "./admin-provider";
import {
  contractorDirectory,
  type ContractorRow,
} from "./contractor-directory-data";
import { exportDirectory, RegistrationChart } from "./directory-tools";
import "./owner-directory.css";
import "./contractor-directory.css";

const states = {
  verified: {
    label: "Verificado",
    plural: "Verificados",
    color: executiveColors.green,
    badge: "ok",
    icon: PiCheckCircle,
  },
  reviewing: {
    label: "En revisión",
    plural: "En revisión",
    color: executiveColors.amber,
    badge: "wait",
    icon: PiClock,
  },
  pending: {
    label: "Pendiente",
    plural: "Pendientes",
    color: executiveColors.red,
    badge: "warn",
    icon: PiWarningCircle,
  },
  suspended: {
    label: "Suspendido",
    plural: "Suspendidos",
    color: executiveColors.muted,
    badge: "warn",
    icon: PiPauseCircle,
  },
} as const;
const count = new Intl.NumberFormat("es-US");
const percent = new Intl.NumberFormat("es-US", {
  style: "percent",
  maximumFractionDigits: 1,
});
const date = new Intl.DateTimeFormat("es-US", {
  dateStyle: "medium",
  timeZone: "America/New_York",
});
const score = (total: number, amount: number) =>
  amount ? (total / amount).toFixed(1) : "—";
const access = (row: ContractorRow) =>
  row.suspension
    ? "Suspendido"
    : !row.account
      ? "Sin cuenta"
      : row.account.verified
        ? "Activo"
        : "Correo pendiente";

function ContractorDetail({
  row,
  actions,
}: {
  row: ContractorRow;
  actions: (row: ManagedAccount) => ReactNode;
}) {
  const { send } = useStore();
  const { mutate } = useAdminOperations();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const person = row.person;
  const publicListing =
    person?.publication === "published" &&
    !row.suspension &&
    isUsProfessional(person);
  async function apply(task: () => Promise<unknown>, completed: string) {
    setBusy(true);
    setFailure("");
    setNotice("");
    try {
      await task();
      setNotice(completed);
    } catch (cause) {
      setFailure((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AdminPanel title="Detalle del contratista" icon={<PiHardHat />}>
      <div className="owner-detail-heading">
        <div>
          <strong>{row.name}</strong>
          <small>{person?.fur ?? "Cuenta sin ficha"}</small>
        </div>
        <span className="adm-badge" data-status={states[row.status].badge}>
          {states[row.status].label}
        </span>
      </div>
      <dl className="owner-detail">
        <dt>Correo</dt>
        <dd>{row.account?.email ?? "—"}</dd>
        <dt>Ubicación</dt>
        <dd>{row.location}</dd>
        <dt>Cobertura</dt>
        <dd>{person?.coverage.join(", ") || "—"}</dd>
        <dt>Registro</dt>
        <dd>
          {row.account?.registeredAt
            ? date.format(new Date(row.account.registeredAt))
            : "—"}
        </dd>
        <dt>Plan vigente</dt>
        <dd>
          {row.plan?.name ?? "Sin plan"}
          {row.plan?.vip && " · VIP"}
        </dd>
        <dt>Estado de cuenta</dt>
        <dd>{access(row)}</dd>
        <dt>Credenciales</dt>
        <dd>
          {row.verifiedDocs} aprobadas · {row.pendingDocs} en revisión
        </dd>
        <dt>Reputación</dt>
        <dd>
          {row.review.count} reseñas ·{" "}
          {score(row.review.score, row.review.count)} / 5 · {row.openReports}{" "}
          denuncias abiertas
        </dd>
        <dt>Conversión</dt>
        <dd>
          {row.projects} de {row.leads} solicitudes con seguimiento
        </dd>
        {row.suspension && (
          <>
            <dt>Motivo</dt>
            <dd>
              {row.suspension.reason}
              {row.suspension.until &&
                " · Hasta " + date.format(new Date(row.suspension.until))}
            </dd>
          </>
        )}
      </dl>
      {person && (
        <>
          <div className="adm-actions contractor-directory-links">
            <button
              className="adm-button"
              type="button"
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              {editing ? "Cancelar edición de ficha" : "Editar ficha"}
            </button>
            <a
              className="adm-button"
              href={linkTo("verifications", { professional: person.id })}
            >
              Validar documentos
            </a>
            <a
              className="adm-button"
              href={linkTo("plans", { professional: person.id })}
            >
              Gestionar plan
            </a>
            <a
              className="adm-button"
              href={linkTo("reviews", { professional: person.id })}
            >
              Reseñas y denuncias
            </a>
            <a
              className="adm-button"
              href={linkTo("leads", { professional: person.id })}
            >
              Consultar leads
            </a>
            {publicListing && (
              <a
                className="adm-button"
                href={portalHref(
                  "web",
                  "/professionals/" + encodeURIComponent(person.id),
                )}
              >
                Ver perfil público
              </a>
            )}
          </div>
          {editing && (
            <form
              className="adm-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                const name = String(
                  new FormData(event.currentTarget).get("name") ?? "",
                ).trim();
                void apply(async () => {
                  await mutate({
                    action: "edit-contractor-profile",
                    professionalId: person.id,
                    name,
                  });
                  setEditing(false);
                }, "Ficha actualizada.");
              }}
            >
              <label>
                Nombre comercial
                <input
                  name="name"
                  defaultValue={person.name}
                  required
                  minLength={2}
                  maxLength={110}
                />
              </label>
              <div className="adm-form-actions">
                <button className="adm-button primary" disabled={busy}>
                  Guardar ficha
                </button>
              </div>
            </form>
          )}
          <div className="adm-actions contractor-publication-actions">
            <span>
              Ficha{" "}
              {person.publication === "published" ? "publicada" : "en borrador"}
            </span>
            <button
              className="adm-button"
              disabled={busy}
              onClick={() => {
                void apply(
                  () =>
                    new Promise((resolve, reject) =>
                      send(
                        { type: "publication", professionalId: person.id },
                        (saved) => void saved.then(resolve, reject),
                      ),
                    ),
                  "Visibilidad actualizada.",
                );
              }}
            >
              {person.publication === "published"
                ? "Retirar publicación"
                : "Publicar ficha"}
            </button>
            <button
              className="adm-button"
              aria-pressed={Boolean(person.vip)}
              disabled={busy}
              onClick={() => {
                void apply(
                  () =>
                    new Promise((resolve, reject) =>
                      send(
                        {
                          type: "vip",
                          professionalId: person.id,
                          enabled: !person.vip,
                        },
                        (saved) => void saved.then(resolve, reject),
                      ),
                    ),
                  "Acceso VIP manual actualizado.",
                );
              }}
            >
              {person.vip
                ? "Quitar VIP manual"
                : person.vipRequested
                  ? "Aprobar solicitud VIP"
                  : "Activar VIP"}
            </button>
          </div>
        </>
      )}
      {row.account && (
        <div className="contractor-account-actions">{actions(row.account)}</div>
      )}
      {failure && <p role="alert">{failure}</p>}
      {notice && <p role="status">{notice}</p>}
    </AdminPanel>
  );
}

export function AdminContractorDirectory({
  initialQuery,
  incidents,
  onInvite,
  actions,
  form,
  formTitle,
}: {
  initialQuery: string;
  incidents: boolean;
  onInvite: () => void;
  actions: (row: ManagedAccount) => ReactNode;
  form: ReactNode;
  formTitle?: string;
}) {
  const { data } = useAdminOperations();
  const { state } = useStore();
  const rows = useMemo(() => contractorDirectory(state, data), [state, data]);
  const [status, setStatus] = useState<"" | keyof typeof states>(
    incidents ? "suspended" : "",
  );
  const [query, setQuery] = useState(initialQuery);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [county, setCounty] = useState("");
  const [category, setCategory] = useState("");
  const [plan, setPlan] = useState("");
  const [selected, setSelected] = useState("");
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (formTitle) document.getElementById("contractor-account-form")?.focus();
  }, [formTitle]);

  const totals = {
    verified: 0,
    reviewing: 0,
    pending: 0,
    suspended: 0,
    reviews: 0,
    rating: 0,
    vip: 0,
    leads: 0,
    projects: 0,
  };
  for (const row of rows) {
    totals[row.status]++;
    totals.reviews += row.review.count;
    totals.rating += row.review.score;
    totals.vip += Number(Boolean(row.plan?.vip));
    totals.leads += row.leads;
    totals.projects += row.projects;
  }
  const buckets = (Object.keys(states) as (keyof typeof states)[]).map(
    (id) => ({ id, ...states[id], count: totals[id] }),
  );
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  const filtered = rows
    .filter((row) => {
      if (
        (status && row.status !== status) ||
        (county && !row.counties.some(([id]) => id === county)) ||
        (category && row.person?.categoryId !== category) ||
        (plan && (plan === "none" ? row.plan : row.plan?.id !== plan))
      )
        return false;
      const text = normalize(
        [
          row.name,
          row.account?.name,
          row.account?.email,
          row.location,
          row.category,
          row.person?.fur,
          row.person?.postalCode,
          ...row.counties.map(([, label]) => label),
          ...row.services,
        ].join(" "),
      );
      return tokens.every((token) => text.includes(token));
    })
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const pageSize = 12;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize);
  const picked = visible.find((row) => row.id === selected) ?? visible[0];
  const rates = [
    ["Reseñas publicadas", count.format(totals.reviews)],
    ["Calificación promedio", score(totals.rating, totals.reviews)],
    ["Contratistas con plan VIP", count.format(totals.vip)],
    [
      "Conversión de leads con seguimiento",
      totals.leads ? percent.format(totals.projects / totals.leads) : "—",
    ],
  ];
  function download(format: "xlsx" | "pdf") {
    setExporting(true);
    setError("");
    void exportDirectory({
      title: "Contratistas",
      file: "home-connect-contratistas",
      format,
      columns: [
        ["Empresa", 28],
        ["FUR", 16],
        ["Correo", 35],
        ["Categoría", 28],
        ["Ubicación", 27],
        ["Plan", 22],
        ["Verificación", 17],
        ["Estado", 19],
        ["Reseñas", 14],
        ["Promedio", 14],
        ["Leads", 12],
        ["Proyectos", 12],
      ],
      rows: filtered.map((row) => [
        row.name,
        row.person?.fur ?? "—",
        row.account?.email ?? "—",
        row.category,
        row.location,
        row.plan?.name ?? "Sin plan",
        states[row.verification].label,
        access(row),
        String(row.review.count),
        score(row.review.score, row.review.count),
        String(row.leads),
        String(row.projects),
      ]),
    })
      .catch(() => setError("No se pudo exportar el listado."))
      .finally(() => setExporting(false));
  }
  return (
    <div className="owner-admin contractor-directory">
      <h1 className="owner-admin-title">
        <PiHardHat /> Contratistas
      </h1>
      <p className="owner-intro">
        Administra el registro, la verificación, las suscripciones y la
        visibilidad de los contratistas.
      </p>
      <div className="adm-metrics exec-metrics">
        <div className="adm-metric" data-color="blue">
          <PiHardHat />
          <strong>{count.format(rows.length)}</strong>
          <span>Contratistas totales</span>
        </div>
        {buckets.map(({ id, plural, count: amount, icon: Icon }) => (
          <div
            className="adm-metric"
            key={id}
            data-color={
              {
                verified: "green",
                reviewing: "gold",
                pending: "red",
                suspended: "muted",
              }[id]
            }
          >
            <Icon />
            <strong>{count.format(amount)}</strong>
            <span>
              {plural} ·{" "}
              {percent.format(rows.length ? amount / rows.length : 0)}
            </span>
          </div>
        ))}
        <div className="adm-metric" data-color="gold">
          <PiStar />
          <strong>{score(totals.rating, totals.reviews)}</strong>
          <span>
            Calificación promedio · {count.format(totals.reviews)} reseñas
          </span>
        </div>
      </div>
      <div className="owner-toolbar">
        <div
          className="owner-tabs"
          role="group"
          aria-label="Filtrar contratistas por estado"
        >
          {[
            { id: "" as const, plural: "Todos", count: rows.length },
            ...buckets,
          ].map((tab) => (
            <button
              type="button"
              className="adm-button"
              aria-pressed={status === tab.id}
              key={tab.id}
              onClick={() => {
                setStatus(tab.id);
                setPage(0);
              }}
            >
              {tab.plural} ({count.format(tab.count)})
            </button>
          ))}
        </div>
        <div className="owner-controls">
          <input
            type="search"
            aria-label="Buscar contratista"
            value={query}
            placeholder="Empresa, correo, ciudad o servicio…"
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
          />
          <button
            type="button"
            className="adm-button"
            aria-controls="contractor-directory-filters"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <PiFunnel /> Filtros
          </button>
        </div>
      </div>
      <div
        hidden={!filtersOpen}
        id="contractor-directory-filters"
        className="adm-filters owner-filters"
      >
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
        <label>
          Categoría
          <select
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todas las categorías</option>
            {categories.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name.es}
              </option>
            ))}
          </select>
        </label>
        <label>
          Plan vigente
          <select
            value={plan}
            onChange={(event) => {
              setPlan(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todos los planes</option>
            <option value="none">Sin plan</option>
            {data?.plans.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="adm-button"
          onClick={() => {
            setStatus("");
            setQuery("");
            setCounty("");
            setCategory("");
            setPlan("");
            setPage(0);
          }}
        >
          Limpiar filtros
        </button>
      </div>
      <div className="owner-shortcuts">
        <button type="button" className="adm-button primary" onClick={onInvite}>
          <PiUserPlus /> Nuevo contratista
        </button>
        <button
          className="adm-button"
          disabled={!filtered.length || exporting}
          onClick={() => download("xlsx")}
        >
          <PiDownloadSimple /> Exportar Excel
        </button>
        <button
          className="adm-button"
          disabled={!filtered.length || exporting}
          onClick={() => download("pdf")}
        >
          <PiDownloadSimple /> Exportar PDF
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
      {formTitle ? (
        <div id="contractor-account-form" tabIndex={-1}>
          <AdminPanel title={formTitle}>{form}</AdminPanel>
        </div>
      ) : (
        form
      )}
      <div className="owner-main">
        <AdminPanel title="Listado de contratistas" icon={<PiHardHat />}>
          <AdminTable
            headings={[
              "Contratista / empresa",
              "Categoría",
              "Ubicación",
              "Plan",
              "Verificación",
              "Estado",
              "Acciones",
            ]}
            empty="No hay contratistas para estos filtros."
            rows={visible.map((row) => [
              <button
                type="button"
                className="owner-person"
                aria-pressed={picked?.id === row.id}
                onClick={() => setSelected(row.id)}
              >
                {row.person?.img ? (
                  <img src={row.person.img} alt="" loading="lazy" />
                ) : (
                  <span aria-hidden="true">
                    <PiHardHat />
                  </span>
                )}
                <div>
                  <b>{row.name}</b>
                  <small>
                    ★ {score(row.review.score, row.review.count)} (
                    {count.format(row.review.count)})
                  </small>
                </div>
              </button>,
              row.category,
              row.location,
              row.plan?.name ?? "Sin plan",
              <span
                className="adm-badge"
                data-status={states[row.verification].badge}
              >
                {states[row.verification].label}
              </span>,
              <span
                className="adm-badge"
                data-status={
                  row.suspension
                    ? "warn"
                    : row.account?.verified
                      ? "ok"
                      : "wait"
                }
              >
                {access(row)}
              </span>,
              <button
                type="button"
                className="adm-button"
                aria-label={"Ver detalle de " + row.name}
                onClick={() => {
                  setSelected(row.id);
                  document.getElementById("contractor-detail")?.focus();
                }}
              >
                Ver detalle
              </button>,
            ])}
          />
          {filtered.length > 0 && (
            <div className="owner-pagination">
              <span aria-live="polite">
                {current * pageSize + 1}–
                {Math.min((current + 1) * pageSize, filtered.length)} de{" "}
                {count.format(filtered.length)}
              </span>
              <button
                type="button"
                className="adm-button"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                Anterior
              </button>
              <button
                type="button"
                className="adm-button"
                disabled={current + 1 === pages}
                onClick={() => setPage(current + 1)}
              >
                Siguiente
              </button>
            </div>
          )}
        </AdminPanel>
        <div tabIndex={-1} id="contractor-detail">
          {picked ? (
            <ContractorDetail key={picked.id} row={picked} actions={actions} />
          ) : (
            <AdminPanel title="Detalle del contratista">
              <p>Selecciona un contratista para consultar su ficha.</p>
            </AdminPanel>
          )}
        </div>
      </div>
      <div className="owner-analytics">
        <AdminPanel title="Contratistas por estado" icon={<PiSealCheck />}>
          <Donut
            total={rows.length}
            caption="Contratistas"
            segments={buckets.map((item) => ({
              label: item.plural,
              count: item.count,
              color: item.color,
            }))}
            language="es"
          />
        </AdminPanel>
        <AdminPanel
          title="Registro de contratistas · últimos 6 meses"
          icon={<PiCalendar />}
        >
          <RegistrationChart
            dates={rows.map((row) => row.account?.registeredAt)}
          />
        </AdminPanel>
        <AdminPanel title="Desempeño del directorio" icon={<PiChartBar />}>
          <ul className="owner-activity">
            {rates.map(([label, value]) => (
              <li key={label}>
                <PiStack aria-hidden="true" />
                <span>{label}</span>
                <b>{value}</b>
              </li>
            ))}
          </ul>
          <small>
            La conversión compara los proyectos adjudicados con las solicitudes
            asignadas o con propuesta.
          </small>
        </AdminPanel>
      </div>
    </div>
  );
}
