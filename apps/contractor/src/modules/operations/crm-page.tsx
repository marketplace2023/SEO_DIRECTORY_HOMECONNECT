import { useState, type FormEvent } from "react";
import {
  PiAddressBook,
  PiCalendarBlank,
  PiChartBar,
  PiCheckCircle,
  PiClipboardText,
  PiDownload,
  PiHardHat,
  PiPlus,
  PiStack,
  PiStar,
  PiUsers,
} from "react-icons/pi";
import { AttachmentsPanel } from "@/components/ecosystem/attachments-panel";
import { copy } from "@/components/ecosystem/primitives";
import { categories, serviceName } from "@/data/catalog";
import type { CrmContact } from "@/domain/contractor-leads";
import { isGuestOwner } from "@/domain/guest-quotes";
import { useStore } from "@/domain/store";
import { money, normalize, type Language } from "@/domain/types";
import { downloadDocument } from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";
import {
  contractorPipeline,
  leadStage,
  leadStages,
} from "./contractor-pipeline";
import { useContractorLeads } from "./use-contractor-leads";
import "./crm.css";

const base = "#/workspace/contractor";
type Section = "pipeline" | "clients" | "history" | "reports";
type Detail = "info" | "activities" | "history" | "documents";
const localDate = (value: string, language: Language) =>
  new Date(value).toLocaleString(language, {
    dateStyle: "medium",
    timeStyle: "short",
  });

export function CrmPage({ language }: { language: Language }) {
  const { state, professionalId } = useStore();
  const t = copy(language);
  const { data, setData, endpoint, error, refresh } =
    useContractorLeads(professionalId);
  const { related, proposals, projects } = contractorPipeline(
    state,
    professionalId,
  );
  const [section, setSection] = useState<Section>("pipeline");
  const [detail, setDetail] = useState<Detail>("info");
  const [scope, setScope] = useState("");
  const [pick, setPick] = useState("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<CrmContact | "new">();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const professional = state.professionals.find((p) => p.id === professionalId);
  const quotes = new Map(
    proposals.map((proposal) => [proposal.requestId, proposal]),
  );
  const jobs = new Map(projects.map((project) => [project.requestId, project]));
  const records = new Map(data?.records.map((item) => [item.requestId, item]));
  const linkedContacts = new Map(
    data?.contacts
      .filter((item) => item.ownerId)
      .map((item) => [item.ownerId, item]),
  );
  const entries = related
    .map((request) => {
      const record = records.get(request.id),
        quote = quotes.get(request.id),
        job = jobs.get(request.id);
      const name =
        linkedContacts.get(request.ownerId)?.name ??
        data?.owners[request.id] ??
        state.messages.find(
          (message) =>
            message.professionalId === professionalId &&
            (message.ownerId || "demo-owner") === request.ownerId &&
            message.ownerName,
        )?.ownerName;
      return {
        request,
        record,
        quote,
        job,
        name,
        stage: leadStage(request, record, quote, job),
      };
    })
    .sort((a, b) => b.request.createdAt.localeCompare(a.request.createdAt));
  const scoped = entries.filter(
    ({ request }) => !scope || request.id === scope,
  );
  const labels = {
    new: t("Nuevo", "New"),
    following: t("En contacto", "In contact"),
    quoting: t("Cotizando", "Quoting"),
    converted: t("Convertido", "Converted"),
    closed: t("Cerrado", "Closed"),
  };
  const clients = new Map<string, typeof entries>();
  for (const row of scoped) {
    if (row.name || row.job) {
      const group = clients.get(row.request.ownerId) ?? [];
      group.push(row);
      clients.set(row.request.ownerId, group);
    }
  }
  const matches = (name: string) =>
    normalize(name).includes(normalize(query.trim()));
  const platformClients = [...clients.values()].filter((group) =>
    matches(
      group.find((row) => row.name)?.name ??
        t("Cliente de Home Connect", "Home Connect client"),
    ),
  );
  const manualClients = scope
    ? []
    : (data?.contacts ?? []).filter(
        (contact) => !contact.ownerId && matches(contact.name),
      );
  const focused =
    scoped.find(({ request }) => request.id === pick) ?? scoped[0];
  const manual = manualClients.find((contact) => contact.id === pick);
  const metrics = [
    [
      PiUsers,
      t("Clientes registrados", "Registered clients"),
      clients.size +
        (scope
          ? 0
          : (data?.contacts ?? []).filter((contact) => !contact.ownerId)
              .length),
    ],
    [PiStack, t("Oportunidades", "Opportunities"), scoped.length],
    [
      PiClipboardText,
      t("Cotizaciones en curso", "Open estimates"),
      scoped.filter((row) => row.stage === "quoting").length,
    ],
    [
      PiHardHat,
      t("Proyectos en ejecución", "Projects in progress"),
      scoped.filter((row) => row.job?.status === "active").length,
    ],
    [
      PiCheckCircle,
      t("Proyectos completados", "Completed projects"),
      scoped.filter((row) => row.job?.status === "completed").length,
    ],
    [
      PiStar,
      t("Calificación del perfil", "Profile rating"),
      professional?.rating.toLocaleString(language) ?? "—",
    ],
  ] as const;
  const events = scoped
    .flatMap(({ request, record, quote }) => [
      {
        key: request.id,
        title: t("Solicitud recibida", "Request received"),
        at: request.createdAt,
        request,
      },
      ...(quote
        ? [
            {
              key: quote.id,
              title: t("Cotización enviada", "Estimate sent"),
              at: quote.createdAt,
              request,
            },
          ]
        : []),
      ...(record?.notes ?? []).map((note) => ({
        key: note.id,
        title: note.text,
        at: note.createdAt,
        request,
      })),
    ])
    .sort((a, b) => b.at.localeCompare(a.at));
  const visits = scoped
    .flatMap((row) =>
      row.record?.visit && row.request.status !== "cancelled"
        ? [{ request: row.request, visit: row.record.visit }]
        : [],
    )
    .sort((a, b) =>
      (a.visit.date + a.visit.time).localeCompare(b.visit.date + b.visit.time),
    );
  const upcoming = visits.filter(
    ({ visit }) =>
      (visit.status ?? "scheduled") === "scheduled" &&
      new Date(visit.date + "T" + visit.time).getTime() >= Date.now(),
  );
  const lead = (id: string, action?: "visit" | "note") =>
    base +
    "/leads?" +
    new URLSearchParams({ request: id, ...(action ? { action } : {}) });
  const requestHref = (id: string) =>
    base + "/requests/" + encodeURIComponent(id);
  function select(id: string) {
    setPick(id);
    setDetail("info");
    setEditing(undefined);
  }

  async function saveContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || saving) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setFeedback(undefined);
    try {
      const { contact } = await apiRequest<{ contact: CrmContact }>(endpoint, {
        action: "contact",
        id: editing === "new" ? crypto.randomUUID() : editing.id,
        name: form.get("name"),
        phone: form.get("phone"),
        email: form.get("email"),
        notes: form.get("notes"),
      });
      setData(
        (old) =>
          old && {
            ...old,
            contacts: [
              contact,
              ...(old.contacts ?? []).filter((item) => item.id !== contact.id),
            ],
          },
      );
      setQuery("");
      setScope("");
      setSection("clients");
      select(contact.id);
      setFeedback({
        error: false,
        text: t("Cliente guardado.", "Client saved."),
      });
    } catch (cause) {
      setFeedback({ error: true, text: (cause as Error).message });
    } finally {
      setSaving(false);
    }
  }

  const closedQuotes = scoped.filter(
    (row) => row.quote && row.quote.status !== "submitted",
  );
  const converted = scoped.filter((row) => row.stage === "converted").length;
  const report = [
    ...metrics.map(([, label, value]) => [label, value] as const),
    [
      t("Tasa de conversión de oportunidades", "Opportunity conversion rate"),
      scoped.length ? Math.round((100 * converted) / scoped.length) + "%" : "—",
    ],
    [
      t(
        "Tasa de aceptación de cotizaciones resueltas",
        "Acceptance rate for decided estimates",
      ),
      closedQuotes.length
        ? Math.round(
            (100 *
              closedQuotes.filter((row) => row.quote?.status === "accepted")
                .length) /
              closedQuotes.length,
          ) + "%"
        : "—",
    ],
    [
      t("Valor de cotizaciones aceptadas", "Accepted estimate value"),
      money(
        scoped.reduce(
          (sum, row) =>
            sum + (row.quote?.status === "accepted" ? row.quote.amount : 0),
          0,
        ),
        language,
        2,
      ),
    ],
  ] as const;
  function exportReport() {
    const csv = report
      .map((row) =>
        row
          .map((cell) => '"' + String(cell).replaceAll('"', '""') + '"')
          .join(","),
      )
      .join("\r\n");
    downloadDocument(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
      "home-connect-crm.csv",
    );
  }

  function clientTable() {
    return (
      <section className="crm-panel">
        <header className="crm-head">
          <h2>
            <PiUsers />
            {t("Clientes", "Clients")}
          </h2>
          <button
            disabled={!data || saving}
            onClick={() => {
              setEditing("new");
              setDetail("info");
              setFeedback(undefined);
            }}
          >
            <PiPlus />
            {t("Nuevo cliente", "New client")}
          </button>
        </header>
        <input
          className="crm-search"
          type="search"
          aria-label={t("Buscar cliente", "Search clients")}
          placeholder={t("Buscar cliente…", "Search clients…")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul className="crm-rows">
          {platformClients.map((group) => {
            const row = group[0];
            return (
              <li key={row.request.ownerId}>
                <button
                  aria-pressed={
                    !manual && focused?.request.ownerId === row.request.ownerId
                  }
                  onClick={() => select(row.request.id)}
                >
                  <strong>
                    {group.find((item) => item.name)?.name ??
                      t("Cliente de Home Connect", "Home Connect client")}
                  </strong>
                  <span>
                    {group.filter((item) => item.job).length}{" "}
                    {t("proyectos", "projects")}
                  </span>
                  <span className="crm-badge" data-stage={row.stage}>
                    {labels[row.stage]}
                  </span>
                </button>
              </li>
            );
          })}
          {manualClients.map((contact) => (
            <li key={contact.id}>
              <button
                aria-pressed={manual?.id === contact.id}
                onClick={() => select(contact.id)}
              >
                <strong>{contact.name}</strong>
                <span>{contact.email || contact.phone}</span>
                <span className="crm-badge">{t("Contacto", "Contact")}</span>
              </button>
            </li>
          ))}
        </ul>
        {!platformClients.length && !manualClients.length && (
          <p className="crm-empty">
            {t(
              "No hay clientes para esta selección.",
              "No clients match this selection.",
            )}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="contractor-crm" aria-label="CRM">
      <header className="crm-title">
        <h1>
          <PiAddressBook />
          {t(
            "CRM · Clientes y oportunidades",
            "CRM · Clients and opportunities",
          )}
        </h1>
        <a href={base + "/messages"}>{t("Mensajes", "Messages")} ›</a>
      </header>
      <p>
        {t(
          "Da seguimiento a tus contactos, cotizaciones y proyectos.",
          "Track contacts, estimates and projects.",
        )}
      </p>
      <div className="crm-metrics">
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>
              <b>{value}</b>
              {label}
            </span>
          </div>
        ))}
      </div>
      <div className="crm-toolbar">
        <div
          className="crm-tabs"
          role="group"
          aria-label={t("Secciones del CRM", "CRM sections")}
        >
          {(
            [
              [
                "pipeline",
                t("Pipeline de oportunidades", "Opportunity pipeline"),
              ],
              ["clients", t("Mis clientes", "My clients")],
              ["history", t("Historial de actividades", "Activity history")],
              ["reports", t("Reportes CRM", "CRM reports")],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              disabled={saving}
              aria-pressed={section === value}
              onClick={() => setSection(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <label>
          {t("Proyecto", "Project")}{" "}
          <select
            value={scope}
            disabled={saving}
            onChange={(e) => {
              setScope(e.target.value);
              select("");
            }}
          >
            <option value="">{t("Todos los proyectos", "All projects")}</option>
            {entries.map(({ request }) => (
              <option value={request.id} key={request.id}>
                {request.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={refresh}>{t("Reintentar", "Retry")}</button>
        </p>
      )}
      {!data && !error && (
        <p role="status">{t("Cargando seguimiento…", "Loading follow-up…")}</p>
      )}
      {feedback && (
        <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
      )}
      <div className="crm-layout">
        <div className="crm-main">
          {section === "pipeline" && (
            <>
              <section className="crm-panel">
                <header className="crm-head">
                  <h2>
                    <PiStack />
                    {t("Pipeline de oportunidades", "Opportunity pipeline")} (
                    {scoped.length})
                  </h2>
                </header>
                <div
                  className="crm-board"
                  tabIndex={0}
                  aria-label={t(
                    "Tablero de oportunidades",
                    "Opportunity board",
                  )}
                >
                  {leadStages.map((stage) => {
                    const rows = scoped.filter((row) => row.stage === stage);
                    return (
                      <section className="crm-column" key={stage}>
                        <h3 className="crm-badge" data-stage={stage}>
                          {labels[stage]} ({rows.length})
                        </h3>
                        {rows.map((row) => {
                          const photo = categories.find(
                            (category) =>
                              category.id === row.request.categoryId,
                          )?.image;
                          return (
                            <button
                              className="crm-opportunity"
                              key={row.request.id}
                              aria-pressed={
                                !manual &&
                                focused?.request.id === row.request.id
                              }
                              onClick={() => select(row.request.id)}
                            >
                              {photo && <img src={photo} alt="" />}
                              <strong>{row.request.title}</strong>
                              <small>{row.name ?? row.request.location}</small>
                              <small>
                                {row.quote
                                  ? money(row.quote.amount, language, 2)
                                  : row.request.budget !== null
                                    ? money(row.request.budget, language, 2)
                                    : t(
                                        "Presupuesto por definir",
                                        "Budget to be set",
                                      )}
                              </small>
                            </button>
                          );
                        })}
                        {!rows.length && <p className="crm-empty">—</p>}
                      </section>
                    );
                  })}
                </div>
              </section>
              {clientTable()}
            </>
          )}
          {section === "clients" && clientTable()}
          {section === "history" && (
            <section className="crm-panel">
              <header className="crm-head">
                <h2>{t("Historial de actividades", "Activity history")}</h2>
              </header>
              <ul className="crm-log">
                {events.map((item) => (
                  <li key={item.key}>
                    <time dateTime={item.at}>
                      {localDate(item.at, language)}
                    </time>
                    <button onClick={() => select(item.request.id)}>
                      {item.request.title}
                    </button>
                    <p>{item.title}</p>
                  </li>
                ))}
              </ul>
              {!events.length && (
                <p className="crm-empty">
                  {t(
                    "Aún no hay actividad para esta selección.",
                    "No activity for this selection yet.",
                  )}
                </p>
              )}
            </section>
          )}
          {section === "reports" && (
            <section className="crm-panel">
              <header className="crm-head">
                <h2>
                  <PiChartBar />
                  {t("Reportes CRM", "CRM reports")}
                </h2>
                <button onClick={exportReport}>
                  <PiDownload />
                  {t("Descargar CSV", "Download CSV")}
                </button>
              </header>
              <dl className="crm-definition">
                {report.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
        <aside className="crm-side">
          <section className="crm-panel">
            <header className="crm-head">
              <h2>
                <PiAddressBook />
                {t("Detalle del cliente", "Client details")}
              </h2>
            </header>
            {editing ? (
              <form className="crm-form" onSubmit={saveContact}>
                {(
                  [
                    ["name", t("Nombre", "Name"), "text", 100],
                    ["email", t("Correo", "Email"), "email", 254],
                    ["phone", t("Teléfono", "Phone"), "tel", 32],
                  ] as const
                ).map(([key, label, type, max]) => (
                  <label key={key}>
                    {label}
                    <input
                      name={key}
                      type={type}
                      required={key === "name"}
                      minLength={key === "name" ? 2 : undefined}
                      maxLength={max}
                      defaultValue={editing === "new" ? "" : editing[key]}
                    />
                  </label>
                ))}
                <label>
                  {t("Notas", "Notes")}
                  <textarea
                    name="notes"
                    maxLength={1500}
                    defaultValue={editing === "new" ? "" : editing.notes}
                  />
                </label>
                <div className="crm-actions">
                  <button disabled={saving}>
                    {t("Guardar cliente", "Save client")}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditing(undefined)}
                  >
                    {t("Cancelar", "Cancel")}
                  </button>
                </div>
              </form>
            ) : manual ? (
              <div className="crm-detail">
                <h3>{manual.name}</h3>
                <dl className="crm-definition">
                  <div>
                    <dt>{t("Correo", "Email")}</dt>
                    <dd>
                      {manual.email ? (
                        <a href={"mailto:" + encodeURIComponent(manual.email)}>
                          {manual.email}
                        </a>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{t("Teléfono", "Phone")}</dt>
                    <dd>
                      {manual.phone ? (
                        <a href={"tel:" + manual.phone.replace(/[^+0-9]/g, "")}>
                          {manual.phone}
                        </a>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                </dl>
                {manual.notes && <p className="crm-note">{manual.notes}</p>}
                <button className="crm-edit" onClick={() => setEditing(manual)}>
                  {t("Editar cliente", "Edit client")}
                </button>
              </div>
            ) : focused ? (
              <div className="crm-detail">
                <h3>
                  {focused.name ??
                    t("Cliente de Home Connect", "Home Connect client")}
                </h3>
                <div
                  className="crm-tabs crm-detail-tabs"
                  role="group"
                  aria-label={t("Detalle", "Details")}
                >
                  {(
                    [
                      ["info", t("Información", "Information")],
                      ["activities", t("Actividades", "Activities")],
                      ["history", t("Historial", "History")],
                      ["documents", t("Documentos", "Documents")],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      aria-pressed={detail === value}
                      onClick={() => setDetail(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {detail === "info" && (
                  <dl className="crm-definition">
                    <div>
                      <dt>{t("Proyecto", "Project")}</dt>
                      <dd>
                        <a href={requestHref(focused.request.id)}>
                          {focused.request.title}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Estado", "Status")}</dt>
                      <dd>
                        <span className="crm-badge" data-stage={focused.stage}>
                          {labels[focused.stage]}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Servicio", "Service")}</dt>
                      <dd>
                        {serviceName(focused.request.serviceId, language)}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Presupuesto", "Budget")}</dt>
                      <dd>
                        {focused.request.budget === null
                          ? "—"
                          : money(focused.request.budget, language, 2)}
                      </dd>
                    </div>
                    <div>
                      <dt>{t("Ubicación", "Location")}</dt>
                      <dd>{focused.request.location}</dd>
                    </div>
                  </dl>
                )}
                {detail === "activities" &&
                  (focused.record?.visit ? (
                    <p className="crm-note">
                      {focused.record.visit.date} · {focused.record.visit.time}{" "}
                      · {focused.record.visit.location}
                    </p>
                  ) : (
                    <p className="crm-empty">
                      {t("Sin visita programada.", "No scheduled visit.")}
                    </p>
                  ))}
                {detail === "history" && (
                  <ul className="crm-log">
                    {events
                      .filter((item) => item.request.id === focused.request.id)
                      .map((item) => (
                        <li key={item.key}>
                          <time dateTime={item.at}>
                            {localDate(item.at, language)}
                          </time>
                          <p>{item.title}</p>
                        </li>
                      ))}
                  </ul>
                )}
                {detail === "documents" && (
                  <div className="crm-docs" key={focused.request.id}>
                    <AttachmentsPanel
                      targetId={focused.request.id}
                      purpose="reference"
                      canUpload={false}
                    />
                    <AttachmentsPanel
                      targetId={focused.request.id}
                      purpose="request"
                      canUpload={false}
                    />
                  </div>
                )}
                <div className="crm-actions">
                  {(focused.quote || focused.stage !== "closed") && (
                    <a
                      href={
                        base +
                        "/proposals?" +
                        new URLSearchParams({ request: focused.request.id })
                      }
                    >
                      {focused.quote
                        ? t("Ver cotización", "View estimate")
                        : t("Preparar cotización", "Prepare estimate")}
                    </a>
                  )}
                  {focused.stage !== "closed" && (
                    <a href={lead(focused.request.id, "visit")}>
                      {focused.record?.visit
                        ? t("Reprogramar visita", "Reschedule visit")
                        : t("Programar visita", "Schedule visit")}
                    </a>
                  )}
                  <a href={lead(focused.request.id)}>
                    {t("Gestionar lead", "Manage lead")}
                  </a>
                  <a href={lead(focused.request.id, "note")}>
                    {t("Agregar nota", "Add note")}
                  </a>
                  {!isGuestOwner(focused.request.ownerId) && (
                    <a
                      href={
                        base +
                        "/messages?" +
                        new URLSearchParams({ owner: focused.request.ownerId })
                      }
                    >
                      {t("Conversar", "Message")}
                    </a>
                  )}
                  {focused.job && (
                    <a
                      href={
                        base + "/projects/" + encodeURIComponent(focused.job.id)
                      }
                    >
                      {t("Ver proyecto", "View project")}
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <p className="crm-empty">
                {t(
                  "Elige una oportunidad o un cliente para ver su detalle.",
                  "Choose an opportunity or client to see its details.",
                )}
              </p>
            )}
          </section>
          <section className="crm-panel">
            <header className="crm-head">
              <h2>
                <PiCalendarBlank />
                {t("Próximas actividades", "Upcoming activities")} (
                {upcoming.length})
              </h2>
              <a href={base + "/agenda"}>
                {t("Ver agenda", "View schedule")} ›
              </a>
            </header>
            {upcoming.length ? (
              <ul className="crm-log">
                {upcoming.slice(0, 5).map(({ request, visit }) => (
                  <li key={request.id}>
                    <time dateTime={visit.date + "T" + visit.time}>
                      {visit.date} · {visit.time}
                    </time>
                    <a href={lead(request.id)}>{request.title}</a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="crm-empty">
                {t("Sin visitas próximas.", "No upcoming visits.")}
              </p>
            )}
          </section>
        </aside>
      </div>
    </section>
  );
}
