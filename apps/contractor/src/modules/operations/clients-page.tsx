import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  PiCalendarBlank,
  PiChatCircle,
  PiClock,
  PiDownload,
  PiFileText,
  PiFolderOpen,
  PiFunnel,
  PiHandshake,
  PiPauseCircle,
  PiStack,
  PiUserPlus,
  PiUsers,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { copy } from "@/components/ecosystem/primitives";
import { categories } from "@/data/catalog";
import {
  clientStatuses,
  type ContractorActivity,
  type CrmContact,
} from "@/domain/contractor-leads";
import type { EstimateWorkspace } from "@/domain/contractor-estimates";
import { isGuestOwner } from "@/domain/guest-quotes";
import { useStore } from "@/domain/store";
import { money, normalize, type Language } from "@/domain/types";
import { downloadDocument, downloadPdf } from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";
import {
  clientPortfolio,
  clientUrl,
  contractorPath,
  type ClientActivity,
  type PortfolioClient,
} from "./client-portfolio";
import { useContractorLeads } from "./use-contractor-leads";
import "../projects/projects-page.css";
import "./clients-page.css";

type Status = (typeof clientStatuses)[number];
type Mode = "new" | "edit" | "note" | "activity" | "project";

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="cp-panel">
      <h2>{title}</h2>
      <div className="cp-pad">{children}</div>
    </section>
  );
}

export function ClientsPage({ language }: { language: Language }) {
  const t = copy(language);
  const { state, professionalId } = useStore();
  const { user } = useAuth();
  const canEstimate = user?.professionalId === professionalId;
  const { data, setData, endpoint, error, refresh } =
    useContractorLeads(professionalId);
  const [estimateData, setEstimateData] = useState<EstimateWorkspace>();
  const [estimateError, setEstimateError] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<Status | "all">("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [source, setSource] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState<Mode>();
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!canEstimate) return;
    let live = true;
    apiRequest<EstimateWorkspace>("/api/contractor/estimates")
      .then((value) => {
        if (live) setEstimateData(value);
      })
      .catch(() => {
        if (live) setEstimateError(true);
      });
    return () => {
      live = false;
    };
  }, [canEstimate]);

  const labels: Record<Status, string> = {
    active: t("Activo", "Active"),
    following: t("En seguimiento", "Following up"),
    inactive: t("Inactivo", "Inactive"),
    prospect: t("Prospecto", "Prospect"),
  };
  const colors: Record<Status, string> = {
    active: "#42a229",
    following: "#e1a00a",
    inactive: "#87929f",
    prospect: "#287bc4",
  };
  const fmt = new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const date = (value: string) =>
    value && Number.isFinite(Date.parse(value))
      ? fmt.format(new Date(value))
      : "—";
  const displayName = (client: PortfolioClient) =>
    client.name || t("Cliente de Home Connect", "Home Connect client");
  const nameOf = (client: PortfolioClient) =>
    client.company || displayName(client);
  const clients = data
    ? clientPortfolio(
        state,
        professionalId,
        data,
        estimateData?.estimates ?? [],
      )
    : [];
  const filtered = clients
    .filter(
      (client) =>
        (statusFilter === "all" || client.status === statusFilter) &&
        (!source || Boolean(client.ownerId) === (source === "platform")) &&
        client.search.includes(normalize(query.trim())),
    )
    .sort((a, b) =>
      sortBy === "name"
        ? nameOf(a).localeCompare(nameOf(b), language)
        : sortBy === "projects"
          ? b.projects.length - a.projects.length
          : b.last.localeCompare(a.last),
    );
  const chosen =
    filtered.find((client) => client.id === selected) ?? filtered[0];
  const newProjectChoices = clients.filter(
    (client) => client.ownerId && !client.contact && client.projects.length,
  );
  const counts = Object.fromEntries(
    clientStatuses.map((status) => [
      status,
      clients.filter((client) => client.status === status).length,
    ]),
  ) as Record<Status, number>;
  const awarded = clients.filter((client) => client.projects.length > 0);
  const recurrence = awarded.length
    ? Math.round(
        (100 * awarded.filter((client) => client.projects.length > 1).length) /
          awarded.length,
      ) + "%"
    : "—";
  const metrics = [
    [PiUsers, clients.length, t("Clientes totales", "Total clients")],
    [PiUsers, counts.active, t("Activos", "Active")],
    [PiClock, counts.following, labels.following],
    [PiPauseCircle, counts.inactive, t("Inactivos", "Inactive")],
    [
      PiStack,
      clients.reduce((sum, row) => sum + row.projects.length, 0),
      t("Proyectos asociados", "Linked projects"),
    ],
    [PiHandshake, recurrence, t("Clientes recurrentes", "Repeat clients")],
  ] as const;
  let offset = 0;
  const slices = clientStatuses
    .filter((status) => counts[status])
    .map((status) => {
      const start = offset;
      offset += (counts[status] / clients.length) * 100;
      return `${colors[status]} ${start}% ${offset}%`;
    });
  const quoteLink = (requestId: string) =>
    clientUrl("proposals", { request: requestId });
  const messageLink = (owner: string) => clientUrl("messages", { owner });
  const historyFor = (row: PortfolioClient): ClientActivity[] => {
    const entries: ClientActivity[] = [
      ...(row.contact?.history ?? []).map((note) => ({
        id: "contact-" + note.id,
        kind: "note" as const,
        at: note.createdAt,
        text: note.text,
      })),
      ...row.leads.flatMap((lead) =>
        lead.notes.map((note) => ({
          id: "lead-" + note.id,
          kind: "note" as const,
          at: note.createdAt,
          text: note.text,
        })),
      ),
      ...row.messages.map((message) => ({
        id: "message-" + message.id,
        kind: "message" as const,
        at: message.createdAt,
        text:
          (message.sender === "owner"
            ? t("Mensaje recibido", "Message received")
            : t("Mensaje enviado", "Message sent")) +
          " · " +
          message.text,
        href: row.ownerId && messageLink(row.ownerId),
      })),
      ...row.quotes.map((quote) => ({
        id: "quote-" + quote.id,
        kind: "quote" as const,
        at: quote.createdAt,
        text:
          t("Cotización", "Estimate") +
          " · " +
          money(quote.amount, language, 2),
        href: quoteLink(quote.requestId),
      })),
      ...row.activities.map((activity) => ({
        id: "activity-" + activity.id,
        kind: "activity" as const,
        at: activity.savedAt || activity.date + "T" + activity.time,
        text: t("Agenda", "Calendar") + " · " + activity.title,
        href: clientUrl("agenda", {
          activity: activity.id,
          date: activity.date,
        }),
      })),
      ...row.projects.flatMap((project) =>
        (project.updates ?? []).map((update) => ({
          id: "project-" + update.id,
          kind: "project" as const,
          at: update.at,
          text: project.title + " · " + update.percent + "%",
          href: contractorPath + "/projects/" + project.id,
        })),
      ),
    ];
    return entries.sort((a, b) => b.at.localeCompare(a.at));
  };
  const recent = clients
    .flatMap((row) =>
      historyFor(row).map((activity) => ({ ...activity, client: row })),
    )
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);
  const icons = {
    note: PiFileText,
    activity: PiCalendarBlank,
    message: PiChatCircle,
    quote: PiFileText,
    project: PiStack,
  };
  function choose(client: PortfolioClient) {
    setSelected(client.id);
    setFeedback(undefined);
    setMode(undefined);
  }
  function show(value: Mode) {
    if (value !== "new" && chosen) setSelected(chosen.id);
    setMode(value);
    setFeedback(undefined);
  }
  function applyContact(contact: CrmContact) {
    setData(
      (old) =>
        old && {
          ...old,
          contacts: [
            contact,
            ...old.contacts.filter((item) => item.id !== contact.id),
          ],
        },
    );
    setSelected(contact.id);
  }
  function contactPayload(client?: PortfolioClient) {
    return {
      action: "contact",
      id: client?.contact?.id ?? crypto.randomUUID(),
      name: client ? displayName(client) : "",
      company: client?.company ?? "",
      location: client?.location ?? "",
      email: client?.email ?? "",
      phone: client?.phone ?? "",
      notes: client?.contact?.notes ?? "",
      status: client?.status ?? "prospect",
      ownerId: client?.ownerId,
    };
  }
  async function startExternalEstimate(client: PortfolioClient) {
    if (busy || !canEstimate) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      const { contact } = await apiRequest<{ contact: CrmContact }>(
        endpoint,
        contactPayload(client),
      );
      applyContact(contact);
      window.location.hash = clientUrl("proposals", {
        new: "1",
        contact: contact.id,
      }).slice(1);
    } catch (cause) {
      setFeedback({ error: true, text: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !mode) return;
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? "").trim();
    setBusy(true);
    setFeedback(undefined);
    try {
      if (mode === "new" || mode === "edit" || mode === "project") {
        const defaults = contactPayload(mode !== "new" ? chosen : undefined);
        const body =
          mode === "project"
            ? { ...defaults, projectId: text("project") }
            : {
                ...defaults,
                name: text("name"),
                company: text("company"),
                location: text("location"),
                email: text("email"),
                phone: text("phone"),
                notes: text("notes"),
                status: text("status"),
              };
        const { contact } = await apiRequest<{ contact: CrmContact }>(
          endpoint,
          body,
        );
        applyContact(contact);
        setQuery("");
        setStatusFilter("all");
        setSource("");
      } else if (chosen) {
        let id = chosen.contact?.id;
        if (!id && (mode === "note" || !text("request"))) {
          const { contact } = await apiRequest<{ contact: CrmContact }>(
            endpoint,
            contactPayload(chosen),
          );
          applyContact(contact);
          id = contact.id;
        }
        if (mode === "note") {
          const { contact } = await apiRequest<{ contact: CrmContact }>(
            endpoint,
            { action: "contact-note", id, text: text("note") },
          );
          applyContact(contact);
        } else {
          const { activity } = await apiRequest<{
            activity: ContractorActivity;
          }>(endpoint, {
            action: "activity",
            id: crypto.randomUUID(),
            title: text("title"),
            kind: "meeting",
            date: text("date"),
            time: text("time"),
            location: text("location"),
            notes: text("notes"),
            requestId: text("request"),
            contactId: id,
            reminder: Number(text("reminder")),
          });
          setData(
            (old) =>
              old && { ...old, activities: [...old.activities, activity] },
          );
        }
      }
      setMode(undefined);
      setFeedback({
        error: false,
        text:
          mode === "note"
            ? t("Nota guardada.", "Note saved.")
            : mode === "activity"
              ? t(
                  "Seguimiento programado en la agenda.",
                  "Follow-up scheduled.",
                )
              : mode === "project"
                ? t("Proyecto vinculado.", "Project linked.")
                : t("Ficha guardada.", "Client saved."),
      });
    } catch (cause) {
      setFeedback({ error: true, text: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }
  async function exportList(format: "xlsx" | "pdf") {
    setFeedback(undefined);
    const headers = [
      t("Nombre", "Name"),
      t("Empresa", "Company"),
      t("Correo", "Email"),
      t("Teléfono", "Phone"),
      t("Ubicación", "Location"),
      t("Estado", "Status"),
      t("Proyectos", "Projects"),
      t("Última actividad", "Last activity"),
    ];
    const rows = filtered.map((row) => [
      displayName(row),
      row.company,
      row.email,
      row.phone,
      row.location,
      labels[row.status],
      row.projects.length,
      date(row.last),
    ]);
    try {
      if (format === "pdf") {
        await downloadPdf(
          "home-connect-clientes",
          t("Cartera de clientes", "Client portfolio"),
          rows.map((row) =>
            row
              .map((value, index) =>
                value !== "" ? headers[index] + ": " + value : "",
              )
              .filter(Boolean)
              .join(" · "),
          ),
        );
      } else {
        const {
          default: { Workbook },
        } = await import("exceljs");
        const book = new Workbook();
        const sheet = book.addWorksheet(t("Clientes", "Clients"));
        sheet.addRows([headers, ...rows]);
        sheet.getRow(1).font = { bold: true };
        sheet.columns.forEach((column) => {
          column.width = 25;
        });
        downloadDocument(
          new Blob([new Uint8Array(await book.xlsx.writeBuffer())], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
          "home-connect-clientes.xlsx",
        );
      }
    } catch (cause) {
      setFeedback({ error: true, text: (cause as Error).message });
    }
  }
  const photo = (client: PortfolioClient) => {
    const image = categories.find(
      (category) => category.id === client.request?.categoryId,
    )?.image;
    return (
      <div className="cp-photo">
        {image ? (
          <img src={image} alt="" loading="lazy" />
        ) : (
          <PiUsers aria-hidden="true" />
        )}
      </div>
    );
  };
  const badge = (client: PortfolioClient) => (
    <span className="cp-badge" data-client-status={client.status}>
      {labels[client.status]}
    </span>
  );
  const activeRequest =
    chosen?.requests.find(
      (request) =>
        request.status === "open" && request.professionalId === professionalId,
    ) ??
    chosen?.requests.find(
      (request) =>
        request.status === "open" &&
        chosen.quotes.some(
          (quote) =>
            quote.requestId === request.id && quote.status === "submitted",
        ),
    );
  const quoteHref = activeRequest
    ? quoteLink(activeRequest.id)
    : chosen?.contact && canEstimate
      ? clientUrl("proposals", { new: "1", contact: chosen.contact.id })
      : undefined;
  const history = chosen ? historyFor(chosen) : [];

  return (
    <section className="cp-page clients-page">
      <header className="cp-title">
        <PiUsers aria-hidden="true" />
        <h1>
          {t("Clientes · Gestión de cartera", "Clients · Portfolio management")}
        </h1>
        <button
          className="cp-button"
          disabled={!data || busy}
          onClick={() => show("new")}
        >
          <PiUserPlus /> {t("Nuevo cliente", "New client")}
        </button>
      </header>
      <p>
        {t(
          "Organiza tus contactos, consulta sus proyectos y cotizaciones y programa el próximo seguimiento.",
          "Organize your contacts, see their projects and estimates, and schedule your next follow-up.",
        )}
      </p>
      {error && (
        <div role="alert">
          {error}{" "}
          <button className="cp-button" onClick={refresh}>
            {t("Reintentar", "Retry")}
          </button>
        </div>
      )}
      {!data && !error && (
        <p role="status">{t("Cargando clientes…", "Loading clients…")}</p>
      )}
      {estimateError && (
        <p role="status">
          {t(
            "No fue posible cargar los presupuestos externos.",
            "External estimates could not be loaded.",
          )}
        </p>
      )}
      {feedback && (
        <p className="cl-feedback" role={feedback.error ? "alert" : "status"}>
          {feedback.text}
        </p>
      )}
      <div className="cp-metrics">
        {metrics.map(([Icon, value, label]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>
              <strong>{value}</strong>
              {label}
            </span>
          </div>
        ))}
      </div>
      <div className="cp-actions">
        <button
          className="cp-button"
          aria-pressed={statusFilter === "all"}
          onClick={() => {
            setStatusFilter("all");
            setMode(undefined);
          }}
        >
          {t("Mis clientes", "My clients")} ({clients.length})
        </button>
        {clientStatuses.map((status) => (
          <button
            key={status}
            className="cp-button"
            aria-pressed={statusFilter === status}
            onClick={() => {
              setStatusFilter(status);
              setMode(undefined);
            }}
          >
            {labels[status]} ({counts[status]})
          </button>
        ))}
        <label className="cp-search">
          <input
            aria-label={t("Buscar cliente", "Search clients")}
            placeholder={t("Nombre, empresa, correo…", "Name, company, email…")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setMode(undefined);
            }}
          />
        </label>
        <button
          className="cp-button"
          aria-expanded={filterOpen}
          onClick={() => setFilterOpen(!filterOpen)}
        >
          <PiFunnel /> {t("Filtros", "Filters")}
        </button>
        <details className="cl-export">
          <summary className="cp-button">
            <PiDownload /> {t("Exportar", "Export")}
          </summary>
          <div className="cp-actions">
            <button
              className="cp-button"
              disabled={!filtered.length}
              onClick={() => void exportList("xlsx")}
            >
              Excel
            </button>
            <button
              className="cp-button"
              disabled={!filtered.length}
              onClick={() => void exportList("pdf")}
            >
              PDF
            </button>
          </div>
        </details>
      </div>
      {filterOpen && (
        <div className="cp-actions cp-filters">
          <label>
            {t("Origen", "Source")}{" "}
            <select
              value={source}
              onChange={(event) => {
                setSource(event.target.value);
                setMode(undefined);
              }}
            >
              <option value="">{t("Todos", "All")}</option>
              <option value="platform">Home Connect</option>
              <option value="manual">
                {t("Contactos externos", "External contacts")}
              </option>
            </select>
          </label>
          <label>
            {t("Orden", "Sort")}{" "}
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
            >
              <option value="recent">
                {t("Última actividad", "Recent activity")}
              </option>
              <option value="name">{t("Nombre", "Name")}</option>
              <option value="projects">
                {t("Más proyectos", "Most projects")}
              </option>
            </select>
          </label>
          <button
            className="cp-button"
            onClick={() => {
              setSource("");
              setQuery("");
              setStatusFilter("all");
              setSortBy("recent");
            }}
          >
            {t("Limpiar filtros", "Clear filters")}
          </button>
        </div>
      )}
      {mode === "new" && (
        <Panel title={t("Registrar cliente", "Register client")}>
          <ClientForm
            mode={mode}
            language={language}
            labels={labels}
            busy={busy}
            onSave={save}
            onCancel={() => setMode(undefined)}
          />
        </Panel>
      )}
      <div className="cp-main">
        <Panel
          title={
            t("Cartera de clientes", "Client portfolio") +
            " (" +
            filtered.length +
            ")"
          }
        >
          {filtered.length ? (
            <div className="cp-scroll">
              <table className="cp-table">
                <thead>
                  <tr>
                    {[
                      t("Cliente", "Client"),
                      t("Proyectos", "Projects"),
                      t("Última actividad", "Last activity"),
                      t("Estado", "Status"),
                    ].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((client) => (
                    <tr
                      key={client.id}
                      data-selected={chosen?.id === client.id}
                    >
                      <td>
                        <button
                          type="button"
                          className="cp-project-link"
                          aria-pressed={chosen?.id === client.id}
                          disabled={busy}
                          onClick={() => choose(client)}
                        >
                          {photo(client)}
                          <span>
                            <strong>{nameOf(client)}</strong>
                            {client.company && (
                              <small>{displayName(client)}</small>
                            )}
                          </span>
                        </button>
                      </td>
                      <td>{client.projects.length}</td>
                      <td>{date(client.last)}</td>
                      <td>{badge(client)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>
              {t(
                "No hay clientes con estos filtros.",
                "No clients match these filters.",
              )}
            </p>
          )}
        </Panel>
        <Panel title={t("Detalle del cliente", "Client details")}>
          {!chosen ? (
            <p>
              {t(
                "Selecciona o registra un cliente.",
                "Select or register a client.",
              )}
            </p>
          ) : (
            <div className="cp-flow">
              <div className="cp-detail-title">
                {photo(chosen)}
                <div>
                  <h3>{nameOf(chosen)}</h3>
                  {chosen.company && <p>{displayName(chosen)}</p>}
                </div>
                {badge(chosen)}
              </div>
              <dl className="cp-facts">
                <div>
                  <dt>{t("Teléfono", "Phone")}</dt>
                  <dd>
                    {chosen.phone ? (
                      <a
                        className="cp-link"
                        href={"tel:" + chosen.phone.replace(/[^+\d]/g, "")}
                      >
                        {chosen.phone}
                      </a>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("Correo", "Email")}</dt>
                  <dd>
                    {chosen.email ? (
                      <a className="cp-link" href={"mailto:" + chosen.email}>
                        {chosen.email}
                      </a>
                    ) : (
                      "—"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>{t("Ubicación", "Location")}</dt>
                  <dd>{chosen.location || "—"}</dd>
                </div>
                <div>
                  <dt>{t("Cliente desde", "Client since")}</dt>
                  <dd>{date(chosen.started)}</dd>
                </div>
                <div>
                  <dt>{t("Proyectos", "Projects")}</dt>
                  <dd>
                    {chosen.projects.length} ·{" "}
                    {
                      chosen.projects.filter(
                        (project) =>
                          project.status === "active" && !project.plan?.paused,
                      ).length
                    }{" "}
                    {t("activos", "active")}
                  </dd>
                </div>
                <div>
                  <dt>{t("Cotizaciones", "Estimates")}</dt>
                  <dd>
                    {chosen.quotes.length + chosen.estimates.length} ·{" "}
                    {chosen.quotes.filter(
                      (quote) => quote.status === "accepted",
                    ).length +
                      chosen.estimates.filter((estimate) => estimate.agreement)
                        .length}{" "}
                    {t("aceptadas", "accepted")}
                  </dd>
                </div>
                <div>
                  <dt>{t("Notas", "Notes")}</dt>
                  <dd>{chosen.contact?.notes || "—"}</dd>
                </div>
              </dl>
              <div className="cp-actions">
                <button
                  className="cp-button cp-primary"
                  disabled={busy}
                  onClick={() => show("project")}
                >
                  <PiFolderOpen /> {t("Vincular proyecto", "Link project")}
                </button>
                {quoteHref ? (
                  <a className="cp-button" href={quoteHref}>
                    <PiFileText /> {t("Nueva cotización", "New estimate")}
                  </a>
                ) : (
                  <button
                    className="cp-button"
                    disabled={!canEstimate || busy}
                    onClick={() => void startExternalEstimate(chosen)}
                  >
                    <PiFileText /> {t("Nueva cotización", "New estimate")}
                  </button>
                )}
                {chosen.ownerId && !isGuestOwner(chosen.ownerId) ? (
                  <a className="cp-button" href={messageLink(chosen.ownerId)}>
                    <PiChatCircle /> {t("Enviar mensaje", "Send message")}
                  </a>
                ) : (
                  chosen.email && (
                    <a className="cp-button" href={"mailto:" + chosen.email}>
                      <PiChatCircle /> {t("Enviar correo", "Send email")}
                    </a>
                  )
                )}
                <details className="cl-export">
                  <summary className="cp-button">
                    {t("Más acciones", "More actions")}
                  </summary>
                  <div className="cp-actions">
                    <button
                      className="cp-button"
                      disabled={busy}
                      onClick={() => show("edit")}
                    >
                      {t("Editar cliente", "Edit client")}
                    </button>
                    <button
                      className="cp-button"
                      disabled={busy}
                      onClick={() => show("note")}
                    >
                      {t("Agregar nota", "Add note")}
                    </button>
                    <button
                      className="cp-button"
                      disabled={busy}
                      onClick={() => show("activity")}
                    >
                      {t("Programar seguimiento", "Schedule follow-up")}
                    </button>
                  </div>
                </details>
              </div>
              {mode && mode !== "new" && (
                <div className="cp-form">
                  {mode === "project" && chosen.ownerId ? (
                    <div className="cp-flow">
                      <p>
                        {t(
                          "Los proyectos adjudicados se vinculan con la cuenta del cliente al aceptar una cotización.",
                          "Awarded projects are linked to the client account when an estimate is accepted.",
                        )}
                      </p>
                      {chosen.projects.map((project) => (
                        <a
                          className="cp-link"
                          key={project.id}
                          href={contractorPath + "/projects/" + project.id}
                        >
                          {project.title}
                        </a>
                      ))}
                      {activeRequest && (
                        <a
                          className="cp-link"
                          href={quoteLink(activeRequest.id)}
                        >
                          {t("Preparar una cotización", "Prepare an estimate")}
                        </a>
                      )}
                      <button
                        className="cp-button"
                        onClick={() => setMode(undefined)}
                      >
                        {t("Cerrar", "Close")}
                      </button>
                    </div>
                  ) : (
                    <ClientForm
                      key={chosen.id + mode}
                      mode={mode}
                      client={chosen}
                      choices={newProjectChoices}
                      language={language}
                      labels={labels}
                      busy={busy}
                      onSave={save}
                      onCancel={() => setMode(undefined)}
                    />
                  )}
                </div>
              )}
              <details className="cp-folder">
                <summary>
                  {t("Proyectos vinculados", "Linked projects")} (
                  {chosen.projects.length})
                </summary>
                {chosen.projects.map((project) => (
                  <div key={project.id}>
                    <a
                      className="cp-link"
                      href={contractorPath + "/projects/" + project.id}
                    >
                      {project.title}
                    </a>
                  </div>
                ))}
              </details>
              <details className="cp-folder">
                <summary>
                  {t("Cotizaciones y expedientes", "Estimates and job files")} (
                  {chosen.quotes.length + chosen.estimates.length})
                </summary>
                {chosen.quotes.map((quote) => (
                  <div key={quote.id}>
                    <a
                      className="cp-link"
                      href={
                        quote.contractorEstimateId
                          ? clientUrl("proposals", {
                              estimate: quote.contractorEstimateId,
                            })
                          : quoteLink(quote.requestId)
                      }
                    >
                      {chosen.requests.find(
                        (request) => request.id === quote.requestId,
                      )?.title || t("Cotización", "Estimate")}{" "}
                      · {money(quote.amount, language, 2)}
                    </a>
                  </div>
                ))}
                {chosen.estimates.map((estimate) => (
                  <div key={estimate.id}>
                    <a
                      className="cp-link"
                      href={clientUrl("proposals", { estimate: estimate.id })}
                    >
                      {estimate.title}
                    </a>
                  </div>
                ))}
              </details>
              <details className="cp-folder">
                <summary>
                  {t("Historial del cliente", "Client history")} (
                  {history.length})
                </summary>
                <ul className="cp-events">
                  {history.map((activity) => (
                    <li key={activity.id}>
                      <time>{date(activity.at)}</time>
                      {activity.href ? (
                        <a href={activity.href}>{activity.text}</a>
                      ) : (
                        <span>{activity.text}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}
        </Panel>
      </div>
      <div className="cl-bottom">
        <Panel title={t("Clientes por estado", "Clients by status")}>
          <div className="cp-distribution">
            <div
              className="cp-ring"
              style={{
                background: slices.length
                  ? `conic-gradient(${slices.join(",")})`
                  : "#e9edf0",
              }}
            >
              <b>
                {clients.length}
                <small>{t("Clientes", "Clients")}</small>
              </b>
            </div>
            <ul>
              {clientStatuses.map((status) => (
                <li key={status}>
                  <i style={{ background: colors[status] }} />
                  {labels[status]}{" "}
                  <b>
                    {counts[status]} (
                    {clients.length
                      ? Math.round((counts[status] / clients.length) * 100)
                      : 0}
                    %)
                  </b>
                </li>
              ))}
            </ul>
          </div>
          <small>
            {t(
              "Recurrencia: clientes con más de un proyecto sobre el total de clientes con proyectos.",
              "Repeat rate: clients with more than one project out of all clients with projects.",
            )}
          </small>
        </Panel>
        <Panel
          title={t("Actividad reciente con clientes", "Recent client activity")}
        >
          {!recent.length && (
            <p>
              {t(
                "Todavía no hay actividad registrada.",
                "There is no recorded activity yet.",
              )}
            </p>
          )}
          <ul className="cp-events cl-recent">
            {recent.map((activity) => {
              const Icon = icons[activity.kind];
              return (
                <li key={activity.id}>
                  <Icon aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setStatusFilter("all");
                      setSource("");
                      choose(activity.client);
                    }}
                  >
                    {nameOf(activity.client)}
                  </button>
                  {activity.href ? (
                    <a href={activity.href}>{activity.text}</a>
                  ) : (
                    <span>{activity.text}</span>
                  )}
                  <time>{date(activity.at)}</time>
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </section>
  );
}

function ClientForm({
  mode,
  client,
  choices = [],
  language,
  labels,
  busy,
  onSave,
  onCancel,
}: {
  mode: Mode;
  client?: PortfolioClient;
  choices?: PortfolioClient[];
  language: Language;
  labels: Record<Status, string>;
  busy: boolean;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const t = copy(language);
  return (
    <form className="cp-flow cl-form" onSubmit={onSave}>
      <fieldset disabled={busy} className="cl-fields">
        {(mode === "new" || mode === "edit") && (
          <>
            <label>
              {t("Nombre", "Name")}
              <input
                name="name"
                required
                minLength={2}
                maxLength={100}
                defaultValue={client?.name}
              />
            </label>
            <label>
              {t("Empresa o nombre comercial", "Company or trading name")}
              <input
                name="company"
                maxLength={120}
                defaultValue={client?.company}
              />
            </label>
            <label>
              {t("Correo", "Email")}
              <input
                name="email"
                type="email"
                maxLength={254}
                defaultValue={client?.email}
              />
            </label>
            <label>
              {t("Teléfono", "Phone")}
              <input
                name="phone"
                type="tel"
                maxLength={32}
                defaultValue={client?.phone}
              />
            </label>
            <label>
              {t("Ubicación", "Location")}
              <input
                name="location"
                maxLength={180}
                defaultValue={client?.location}
              />
            </label>
            <label>
              {t("Estado del cliente", "Client status")}
              <select name="status" defaultValue={client?.status ?? "prospect"}>
                {clientStatuses.map((status) => (
                  <option key={status} value={status}>
                    {labels[status]}
                  </option>
                ))}
              </select>
            </label>
            <label className="cl-wide">
              {t("Notas de la ficha", "Client notes")}
              <textarea
                name="notes"
                maxLength={1500}
                defaultValue={client?.contact?.notes}
              />
            </label>
          </>
        )}
        {mode === "note" && (
          <label className="cl-wide">
            {t("Nota de seguimiento", "Follow-up note")}
            <textarea name="note" required maxLength={1500} />
          </label>
        )}
        {mode === "activity" && (
          <>
            <label className="cl-wide">
              {t("Título del seguimiento", "Follow-up title")}
              <input name="title" required minLength={2} maxLength={140} />
            </label>
            <label>
              {t("Fecha", "Date")}
              <input
                name="date"
                type="date"
                min={new Intl.DateTimeFormat("sv-SE").format(new Date())}
                required
              />
            </label>
            <label>
              {t("Hora", "Time")}
              <input name="time" type="time" required />
            </label>
            <label>
              {t("Ubicación", "Location")}
              <input
                name="location"
                maxLength={180}
                defaultValue={client?.location}
              />
            </label>
            <label>
              {t("Recordatorio", "Reminder")}
              <select name="reminder" defaultValue="0">
                <option value="0">
                  {t("Sin recordatorio", "No reminder")}
                </option>
                <option value="15">15 min</option>
                <option value="30">30 min</option>
                <option value="60">60 min</option>
              </select>
            </label>
            {(client?.requests.length ?? 0) > 0 && (
              <label className="cl-wide">
                {t("Proyecto o solicitud", "Project or request")}
                <select
                  name="request"
                  defaultValue={client?.projects[0]?.requestId ?? ""}
                >
                  <option value="">
                    {t("Solo el cliente", "Client only")}
                  </option>
                  {client?.requests.map((request) => (
                    <option value={request.id} key={request.id}>
                      {request.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="cl-wide">
              {t("Notas", "Notes")}
              <textarea name="notes" maxLength={1500} />
            </label>
          </>
        )}
        {mode === "project" && (
          <label className="cl-wide">
            {t("Proyecto del mismo cliente", "Project for this client")}
            <select name="project" required defaultValue="">
              <option value="">
                {choices.length
                  ? t(
                      "Selecciona un proyecto adjudicado",
                      "Select an awarded project",
                    )
                  : t(
                      "No hay proyectos disponibles para vincular",
                      "No projects available to link",
                    )}
              </option>
              {choices.map((choice) => (
                <optgroup
                  key={choice.id}
                  label={
                    choice.name ||
                    t("Cliente de Home Connect", "Home Connect client")
                  }
                >
                  {choice.projects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {project.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <small>
              {t(
                "Solo vincula proyectos de la misma persona. Se asociarán sus proyectos y cotizaciones de Home Connect con esta ficha.",
                "Link projects belonging to the same person. Their Home Connect projects and estimates will be associated with this record.",
              )}
            </small>
          </label>
        )}
      </fieldset>
      <div className="cp-actions">
        <button
          className="cp-button cp-primary"
          type="submit"
          disabled={busy || (mode === "project" && !choices.length)}
        >
          {mode === "note"
            ? t("Guardar nota", "Save note")
            : mode === "activity"
              ? t("Guardar seguimiento", "Save follow-up")
              : mode === "project"
                ? t("Confirmar vínculo", "Confirm link")
                : t("Guardar cliente", "Save client")}
        </button>
        <button
          className="cp-button"
          type="button"
          disabled={busy}
          onClick={onCancel}
        >
          {t("Cancelar", "Cancel")}
        </button>
      </div>
    </form>
  );
}
