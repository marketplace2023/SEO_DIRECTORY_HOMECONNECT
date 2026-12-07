import { useState, type FormEvent } from "react";
import {
  PiCalendarBlank,
  PiCaretRight,
  PiCheckCircle,
  PiClipboardText,
  PiFire,
  PiFunnel,
  PiHourglass,
  PiMagnifyingGlass,
  PiMapPin,
  PiEnvelope,
  PiPaperPlaneTilt,
  PiUsers,
  PiXCircle,
} from "react-icons/pi";
import { categories, serviceName } from "@/data/catalog";
import { useStore } from "@/domain/store";
import { isGuestOwner } from "@/domain/guest-quotes";
import { money, normalize, type Language } from "@/domain/types";
import type { LeadRecord } from "@/domain/contractor-leads";
import { apiRequest } from "@/lib/http";
import { copy } from "@/components/ecosystem/primitives";
import { OpportunityClock } from "@/components/ecosystem/workflows";
import {
  contractorPipeline,
  leadStage,
  leadStages,
} from "./contractor-pipeline";
import { useContractorLeads } from "../operations/use-contractor-leads";
import "./leads.css";

const base = "#/workspace/contractor";
type Stage = (typeof leadStages)[number];
const requestCode = (id: string) =>
  "SOL-" +
  id
    .replace(/^seed-request-/, "")
    .slice(0, 8)
    .toUpperCase();

export function LeadsPage({
  language,
  initialRequest,
  initialAction,
  mode = "leads",
}: {
  language: Language;
  initialRequest?: string;
  initialAction?: "visit" | "note";
  mode?: "leads" | "requests";
}) {
  const { state, professionalId } = useStore();
  const t = copy(language);
  const inbox = mode === "requests";
  const { data, setData, endpoint, error, refresh } =
    useContractorLeads(professionalId);
  const { related, leads, proposals, projects } = contractorPipeline(
    state,
    professionalId,
  );
  const [stage, setStage] = useState<Stage | "all">("all");
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [category, setCategory] = useState("");
  const [visitOnly, setVisitOnly] = useState(false);
  const [budgetOnly, setBudgetOnly] = useState(false);
  const [order, setOrder] = useState("latest");
  const [showFilters, setShowFilters] = useState(false);
  const [selected, setSelected] = useState(initialRequest ?? "");
  const [editor, setEditor] = useState<
    | {
        mode: "visit" | "note" | "close" | "cancel-visit";
        requestId: string;
      }
    | undefined
  >(
    initialRequest && initialAction
      ? { requestId: initialRequest, mode: initialAction }
      : undefined,
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const labels: Record<Stage, string> = {
    new: inbox ? t("Nueva", "New") : t("Nuevo", "New"),
    following: inbox
      ? t("En revisión", "In review")
      : t("En seguimiento", "Following up"),
    quoting: inbox ? t("Cotizada", "Quoted") : t("Cotizando", "Quoting"),
    converted: inbox ? t("Aceptada", "Accepted") : t("Convertido", "Converted"),
    closed: inbox ? t("Rechazada", "Rejected") : t("Cerrado", "Closed"),
  };
  const filterLabels: Record<Stage | "all", string> = {
    all: inbox ? t("Todas", "All") : t("Mis leads", "My leads"),
    new: inbox ? t("Nuevas", "New") : t("Nuevos", "New"),
    following: labels.following,
    quoting: inbox ? t("Cotizadas", "Quoted") : labels.quoting,
    converted: inbox
      ? t("Aceptadas", "Accepted")
      : t("Convertidos", "Converted"),
    closed: inbox ? t("Rechazadas", "Rejected") : t("Cerrados", "Closed"),
  };
  const records = new Map(
    data?.records.map((record) => [record.requestId, record]),
  );
  const quotes = new Map(
    proposals.map((proposal) => [proposal.requestId, proposal]),
  );
  const jobs = new Map(projects.map((project) => [project.requestId, project]));
  const unquoted = new Set(leads.map((request) => request.id));
  const entries = related.map((request) => {
    const record = records.get(request.id),
      quote = quotes.get(request.id),
      job = jobs.get(request.id);
    const customer =
      data?.owners[request.id] ||
      state.messages.find(
        (item) =>
          item.professionalId === professionalId &&
          (item.ownerId || "demo-owner") === request.ownerId,
      )?.ownerName;
    const status = leadStage(request, record, quote, job);
    return { request, record, quote, job, customer, status };
  });
  const count = (stage: Stage | "all") =>
    stage === "all"
      ? entries.length
      : entries.filter((e) => e.status === stage).length;
  const shown = entries
    .filter(
      ({ request, record, customer, status }) =>
        (stage === "all" || stage === status) &&
        (!category || request.categoryId === category) &&
        normalize(request.location).includes(normalize(location)) &&
        (!visitOnly ||
          Boolean(
            record?.visit &&
            (record.visit.status ?? "scheduled") === "scheduled",
          )) &&
        (!budgetOnly || request.budget !== null) &&
        normalize(
          [
            request.title,
            inbox ? requestCode(request.id) : "",
            request.location,
            customer,
            serviceName(request.serviceId, language),
          ].join(" "),
        ).includes(normalize(query)),
    )
    .sort((a, b) =>
      order === "latest"
        ? b.request.createdAt.localeCompare(a.request.createdAt)
        : a.request.createdAt.localeCompare(b.request.createdAt),
    );
  const active = shown.find((row) => row.request.id === selected) ?? shown[0];
  const request = active?.request;
  const image = (id: string) => categories.find((c) => c.id === id)?.image;
  const format = (at: string) => {
    const date = new Date(at);
    return Number.isFinite(date.getTime())
      ? date.toLocaleString(language, {
          dateStyle: "medium",
          timeStyle: "short",
        })
      : "—";
  };
  const groups = [
    ["all", PiUsers],
    ["new", PiFire],
    ["following", PiHourglass],
    ["quoting", PiClipboardText],
    ["converted", PiCheckCircle],
    ["closed", PiXCircle],
  ] as const;

  function open(mode: NonNullable<typeof editor>["mode"]) {
    if (request) {
      setEditor({ mode, requestId: request.id });
      setMessage(undefined);
    }
  }
  async function save(action: Record<string, unknown>, success: string) {
    if (!request || !data || busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const { record } = await apiRequest<{ record: LeadRecord }>(endpoint, {
        ...action,
        requestId: request.id,
      });
      setData(
        (previous) =>
          previous && {
            ...previous,
            records: [
              ...previous.records.filter(
                (row) => row.requestId !== record.requestId,
              ),
              record,
            ],
          },
      );
      setEditor(undefined);
      setSelected(record.requestId);
      setMessage({ error: false, text: success });
    } catch (cause) {
      setMessage({ error: true, text: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const form = new FormData(event.currentTarget);
    if (editor.mode === "note")
      void save(
        { action: "note", text: form.get("text") },
        t("Nota guardada.", "Note saved."),
      );
    else if (editor.mode === "visit")
      void save(
        {
          action: "visit",
          date: form.get("date"),
          time: form.get("time"),
          location: form.get("location"),
        },
        t("Visita guardada en Agenda.", "Visit saved to Schedule."),
      );
    else if (editor.mode === "close")
      void save(
        { action: "stage", stage: "closed" },
        inbox
          ? t("Solicitud rechazada.", "Request rejected.")
          : t("Lead cerrado.", "Lead closed."),
      );
    else
      void save(
        { action: "cancel-visit" },
        t("Visita retirada de Agenda.", "Visit removed from Schedule."),
      );
  }
  const requestLink =
    request && base + "/requests/" + encodeURIComponent(request.id);
  const editActive =
    editor && editor.requestId === request?.id ? editor.mode : undefined;
  const changeable = Boolean(active && unquoted.has(active.request.id));
  const canQuote = active && changeable && active.status !== "closed";

  return (
    <section className="contractor-leads">
      <header className="cl-title">
        <h1>
          {inbox ? (
            <PiEnvelope aria-hidden="true" />
          ) : (
            <PiUsers aria-hidden="true" />
          )}
          {inbox ? t("Solicitudes recibidas", "Incoming requests") : "Leads"}
        </h1>
        <a href={base + (inbox ? "/leads" : "/requests")}>
          {inbox
            ? t("Ver Leads", "View leads")
            : t("Solicitudes recibidas", "Incoming requests")}{" "}
          ›
        </a>
      </header>
      <p className="cl-intro">
        {inbox
          ? t(
              "Revisa las solicitudes de servicio, agenda visitas y prepara cotizaciones para tus clientes.",
              "Review service requests, schedule visits and prepare estimates for your clients.",
            )
          : t(
              "Consulta las oportunidades de tu zona y da seguimiento a cada proyecto.",
              "Explore local opportunities and follow up on each project.",
            )}
      </p>
      <div className="cl-metrics">
        {groups.map(([id, Icon]) => (
          <button
            disabled={busy}
            key={id}
            aria-pressed={stage === id}
            onClick={() => {
              setStage(id);
              setEditor(undefined);
            }}
            data-stage={id}
          >
            <Icon aria-hidden="true" />
            <span>
              <b>{count(id)}</b>
              {id === "all"
                ? inbox
                  ? t("Solicitudes totales", "Total requests")
                  : t("Leads totales", "Total leads")
                : filterLabels[id]}
            </span>
          </button>
        ))}
      </div>
      <div
        className="cl-tabs"
        role="group"
        aria-label={
          inbox
            ? t("Estado de la solicitud", "Request status")
            : t("Estado del lead", "Lead status")
        }
      >
        {groups.map(([id]) => (
          <button
            disabled={busy}
            key={id}
            aria-pressed={stage === id}
            onClick={() => {
              setStage(id);
              setEditor(undefined);
            }}
          >
            {filterLabels[id]} ({count(id)})
          </button>
        ))}
      </div>
      <div className="cl-filters">
        <label className="cl-search">
          <PiMagnifyingGlass aria-hidden="true" />
          <input
            type="search"
            disabled={busy}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={
              inbox
                ? t("Buscar solicitudes", "Search requests")
                : t("Buscar leads", "Search leads")
            }
            placeholder={t(
              "Proyecto, ciudad o propietario",
              "Project, city or homeowner",
            )}
          />
        </label>
        <input
          type="search"
          disabled={busy}
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          aria-label={t("Ciudad o ZIP", "City or ZIP")}
          placeholder={t("Ciudad o ZIP", "City or ZIP")}
        />
        <select
          disabled={busy}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-label={t("Tipo de proyecto", "Project type")}
        >
          <option value="">{t("Todos los tipos", "All project types")}</option>
          {categories.map((value) => (
            <option value={value.id} key={value.id}>
              {value.name[language]}
            </option>
          ))}
        </select>
        <button
          className="cl-outline"
          onClick={() => setShowFilters(!showFilters)}
          aria-expanded={showFilters}
        >
          <PiFunnel aria-hidden="true" />
          {t("Más filtros", "More filters")}
        </button>
      </div>
      {showFilters && (
        <div className="cl-extra">
          <label>
            <input
              type="checkbox"
              checked={visitOnly}
              disabled={busy}
              onChange={(event) => setVisitOnly(event.target.checked)}
            />
            {t("Con visita programada", "With a scheduled visit")}
          </label>
          <label>
            <input
              type="checkbox"
              checked={budgetOnly}
              disabled={busy}
              onChange={(event) => setBudgetOnly(event.target.checked)}
            />
            {t("Con presupuesto indicado", "With a stated budget")}
          </label>
          <select
            disabled={busy}
            value={order}
            onChange={(event) => setOrder(event.target.value)}
            aria-label={t("Orden por fecha", "Sort by date")}
          >
            <option value="latest">
              {t("Más recientes primero", "Newest first")}
            </option>
            <option value="oldest">
              {t("Más antiguos primero", "Oldest first")}
            </option>
          </select>
        </div>
      )}
      {error && (
        <p className="cl-feedback" role="alert">
          {error}{" "}
          <button className="cl-outline" onClick={refresh}>
            {t("Reintentar", "Retry")}
          </button>
        </p>
      )}
      {!data && !error && (
        <p className="cl-feedback" role="status">
          {t("Cargando datos de seguimiento…", "Loading follow-up data…")}
        </p>
      )}
      {message && (
        <p className="cl-feedback" role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}
      <div className="cl-grid">
        <div className="cl-list">
          <div className="cl-table-head">
            <span>
              {inbox
                ? t("Solicitud / Proyecto", "Request / Project")
                : t("Lead / Proyecto", "Lead / Project")}
            </span>
            <span>{t("Ubicación", "Location")}</span>
            <span>{t("Fecha", "Date")}</span>
            <span>{t("Estado", "Status")}</span>
          </div>
          {shown.length ? (
            shown.map(({ request: row, customer, status }) => (
              <button
                className="cl-row"
                disabled={busy}
                key={row.id}
                aria-pressed={row.id === request?.id}
                onClick={() => {
                  setSelected(row.id);
                  setEditor(undefined);
                  setMessage(undefined);
                }}
              >
                <span className="cl-row-project">
                  {image(row.categoryId) && (
                    <img src={image(row.categoryId)} alt="" />
                  )}
                  <span>
                    <strong>{row.title}</strong>
                    {inbox && <small>{requestCode(row.id)}</small>}
                    {inbox && (
                      <small>{serviceName(row.serviceId, language)}</small>
                    )}
                    {customer && <small>{customer}</small>}
                  </span>
                </span>
                <span className="cl-location">
                  <PiMapPin aria-hidden="true" />
                  {row.location}
                </span>
                <time dateTime={row.createdAt}>{format(row.createdAt)}</time>
                <span className="cl-status-cell">
                  <span className="cl-badge" data-stage={status}>
                    {labels[status]}
                  </span>
                  <PiCaretRight aria-hidden="true" />
                </span>
              </button>
            ))
          ) : (
            <p className="cl-empty">
              {inbox
                ? t(
                    "No hay solicitudes para estos filtros.",
                    "No requests match these filters.",
                  )
                : t(
                    "No hay leads para estos filtros.",
                    "No leads match these filters.",
                  )}
            </p>
          )}
        </div>

        <section className="cl-detail">
          <h2>
            <PiClipboardText aria-hidden="true" />
            {inbox
              ? t("Detalle de la solicitud", "Request details")
              : t("Detalle del lead", "Lead details")}
          </h2>
          {active && request ? (
            <div className="cl-detail-body">
              <div className="cl-project-head">
                {image(request.categoryId) && (
                  <img src={image(request.categoryId)} alt="" />
                )}
                <div>
                  <h4>{request.title}</h4>
                  {inbox && <small>{requestCode(request.id)}</small>}
                  <span className="cl-location">
                    <PiMapPin aria-hidden="true" />
                    {request.location}
                  </span>
                </div>
                <span className="cl-badge" data-stage={active.status}>
                  {labels[active.status]}
                </span>
              </div>
              {inbox &&
                request.status === "open" &&
                !request.professionalId &&
                request.publicAt && (
                  <OpportunityClock
                    release={request.publicAt}
                    language={language}
                  />
                )}
              <dl>
                <div>
                  <dt>{t("Propietario", "Homeowner")}</dt>
                  <dd>
                    {active.customer ??
                      t("Sin nombre disponible", "Name unavailable")}
                  </dd>
                </div>
                <div>
                  <dt>{t("Tipo de proyecto", "Project type")}</dt>
                  <dd>{serviceName(request.serviceId, language)}</dd>
                </div>
                <div>
                  <dt>{t("Fecha de solicitud", "Requested on")}</dt>
                  <dd>{format(request.createdAt)}</dd>
                </div>
                {request.date && (
                  <div>
                    <dt>{t("Fecha deseada", "Preferred date")}</dt>
                    <dd>{request.date}</dd>
                  </div>
                )}
                <div>
                  <dt>{t("Presupuesto estimado", "Estimated budget")}</dt>
                  <dd>
                    {request.budget === null
                      ? t("Sin indicar", "Unspecified")
                      : money(request.budget, language, 2)}
                  </dd>
                </div>
              </dl>
              <p className="cl-description">{request.description}</p>
              {active.record?.visit && (
                <a className="cl-visit" href={base + "/agenda"}>
                  <PiCalendarBlank aria-hidden="true" />
                  <span>
                    {active.record.visit.status === "completed"
                      ? t("Visita realizada", "Completed visit")
                      : active.record.visit.status === "cancelled"
                        ? t("Visita cancelada", "Cancelled visit")
                        : t("Visita programada", "Scheduled visit")}{" "}
                    · {active.record.visit.date} {active.record.visit.time}
                    {active.record.visit.location &&
                      " · " + active.record.visit.location}
                  </span>
                </a>
              )}
              <div className="cl-actions">
                {canQuote && (
                  <a
                    className="cl-primary"
                    href={
                      base +
                      "/proposals?" +
                      new URLSearchParams({ request: request.id })
                    }
                  >
                    <PiPaperPlaneTilt aria-hidden="true" />
                    {inbox
                      ? t("Crear cotización", "Create estimate")
                      : t("Preparar cotización", "Prepare estimate")}
                  </a>
                )}
                {active.quote && (
                  <a
                    className="cl-primary"
                    href={
                      base +
                      "/proposals?" +
                      new URLSearchParams({ request: request.id })
                    }
                  >
                    {t("Ver cotización", "View estimate")}
                  </a>
                )}
                {active.job && (
                  <a
                    className="cl-outline"
                    href={
                      base + "/projects/" + encodeURIComponent(active.job.id)
                    }
                  >
                    {t("Ver proyecto", "View project")}
                  </a>
                )}
                {active.status !== "closed" && (
                  <button
                    className="cl-outline"
                    disabled={busy || !data}
                    onClick={() => open("visit")}
                  >
                    <PiCalendarBlank aria-hidden="true" />
                    {active.record?.visit
                      ? t("Reprogramar visita", "Reschedule visit")
                      : inbox
                        ? t("Agendar visita", "Schedule visit")
                        : t("Programar visita", "Schedule visit")}
                  </button>
                )}
                {changeable && active.status !== "closed" && (
                  <button
                    className="cl-outline"
                    disabled={busy || !data || active.status === "following"}
                    onClick={() =>
                      void save(
                        { action: "stage", stage: "following" },
                        inbox
                          ? t(
                              "Solicitud marcada en revisión.",
                              "Request marked in review.",
                            )
                          : t(
                              "Lead marcado en seguimiento.",
                              "Lead marked for follow-up.",
                            ),
                      )
                    }
                  >
                    {active.status === "following"
                      ? labels.following
                      : inbox
                        ? t("Marcar en revisión", "Mark in review")
                        : t("Marcar en seguimiento", "Mark for follow-up")}
                  </button>
                )}
                <details key={request.id + ":" + active.status} className="cl-more">
                  <summary>{t("Más acciones", "More actions")}</summary>
                  <div>
                    <a href={requestLink}>
                      {t("Ver solicitud completa", "View full request")}
                    </a>
                    {!isGuestOwner(request.ownerId) && (
                      <a
                        href={
                          base +
                          "/messages?" +
                          new URLSearchParams({ owner: request.ownerId })
                        }
                      >
                        {t("Enviar mensaje", "Send message")}
                      </a>
                    )}
                    <button
                      disabled={busy || !data}
                      onClick={() => open("note")}
                    >
                      {t("Agregar nota", "Add note")}
                    </button>
                    {active.record?.visit && (
                      <button
                        disabled={busy || !data}
                        onClick={() => open("cancel-visit")}
                      >
                        {t("Retirar visita", "Remove visit")}
                      </button>
                    )}
                    {changeable &&
                      (active.status === "closed" ? (
                        <button
                          disabled={busy || !data}
                          onClick={() =>
                            void save(
                              { action: "stage", stage: "new" },
                              inbox
                                ? t("Solicitud reabierta.", "Request reopened.")
                                : t("Lead reabierto.", "Lead reopened."),
                            )
                          }
                        >
                          {inbox
                            ? t("Reabrir solicitud", "Reopen request")
                            : t("Reabrir lead", "Reopen lead")}
                        </button>
                      ) : (
                        <button
                          disabled={busy || !data}
                          onClick={() => open("close")}
                        >
                          {inbox
                            ? t("Rechazar solicitud", "Reject request")
                            : t("Cerrar lead", "Close lead")}
                        </button>
                      ))}
                  </div>
                </details>
              </div>
              {editActive && (
                <form
                  className="cl-form"
                  key={request.id + editActive}
                  onSubmit={submit}
                >
                  {editActive === "note" ? (
                    <label>
                      {t("Nota de seguimiento", "Follow-up note")}
                      <textarea
                        name="text"
                        rows={3}
                        maxLength={1500}
                        required
                        autoFocus
                      />
                    </label>
                  ) : editActive === "visit" ? (
                    <>
                      <label>
                        {t("Fecha de visita", "Visit date")}
                        <input
                          type="date"
                          name="date"
                          required
                          defaultValue={active.record?.visit?.date}
                        />
                      </label>
                      <label>
                        {t("Hora", "Time")}
                        <input
                          type="time"
                          name="time"
                          required
                          defaultValue={active.record?.visit?.time}
                        />
                      </label>
                      <label>
                        {t("Lugar (opcional)", "Location (optional)")}
                        <input
                          name="location"
                          maxLength={180}
                          defaultValue={
                            active.record?.visit?.location ?? request.location
                          }
                        />
                      </label>
                    </>
                  ) : (
                    <p>
                      {editActive === "close"
                        ? inbox
                          ? t(
                              "¿Rechazar esta solicitud para tu negocio? Podrás reabrirla desde Rechazadas.",
                              "Reject this request for your business? You can reopen it from Rejected.",
                            )
                          : t(
                              "¿Cerrar este lead? Podrás reabrirlo desde Cerrados.",
                              "Close this lead? You can reopen it from Closed.",
                            )
                        : t(
                            "¿Retirar esta visita de tu agenda?",
                            "Remove this visit from your schedule?",
                          )}
                    </p>
                  )}
                  <div className="cl-actions">
                    <button className="cl-primary" disabled={busy}>
                      {editActive === "visit"
                        ? t("Guardar visita", "Save visit")
                        : editActive === "note"
                          ? t("Guardar nota", "Save note")
                          : t("Confirmar", "Confirm")}
                    </button>
                    <button
                      className="cl-outline"
                      type="button"
                      disabled={busy}
                      onClick={() => setEditor(undefined)}
                    >
                      {t("Cancelar", "Cancel")}
                    </button>
                  </div>
                </form>
              )}
              {Boolean(active.record?.notes.length) && (
                <div className="cl-notes">
                  <h5>{t("Notas de seguimiento", "Follow-up notes")}</h5>
                  <ul>
                    {active.record?.notes.map((note) => (
                      <li key={note.id}>
                        <time dateTime={note.createdAt}>
                          {format(note.createdAt)}
                        </time>
                        <p>{note.text}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <p className="cl-empty">
              {t(
                "Selecciona un lead para ver el detalle.",
                "Select a lead to see its details.",
              )}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
