import { useState, type FormEvent, type ReactNode } from "react";
import {
  PiCalendarBlank,
  PiChartBar,
  PiChatCircle,
  PiCheckCircle,
  PiCurrencyDollar,
  PiFileText,
  PiFolderOpen,
  PiFunnel,
  PiHardHat,
  PiPauseCircle,
  PiPlayCircle,
  PiStack,
} from "react-icons/pi";
import { copy } from "@/components/ecosystem/primitives";
import { Missing } from "@/components/ecosystem/public-pages";
import { categories } from "@/data/catalog";
import {
  projectProgress,
  projectPlan,
  projectPhase as phaseFor,
} from "@/domain/project-tracking";
import { useStore } from "@/domain/store";
import { money, normalize, type Language, type Project } from "@/domain/types";
import { navigate } from "@/lib/navigation";
import { useContractorLeads } from "../operations/use-contractor-leads";
import { ProjectFiles } from "./project-files";
import "./projects-page.css";

const base = "/workspace/contractor";
const href = "#" + base;
type Phase = ReturnType<typeof phaseFor>;
type Tab = "updates" | "costs" | "deliverables" | "plan";

function Panel({
  title,
  children,
  icon,
}: {
  title: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <section className="cp-panel">
      <h2>
        {icon}
        {title}
      </h2>
      <div className="cp-pad">{children}</div>
    </section>
  );
}

export function ProjectsPage({
  id,
  language,
  schedule,
}: {
  id?: string;
  language: Language;
  schedule?: boolean;
}) {
  const { state, professionalId } = useStore();
  const { data: leads, error: agendaError } =
    useContractorLeads(professionalId);
  const t = copy(language);
  const [filter, setFilter] = useState<Phase | "all">("all");
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [sort, setSort] = useState("recent");
  const [filters, setFilters] = useState(false);
  const phases = {
    progress: { label: t("En ejecución", "In progress"), color: "#1876ce" },
    paused: { label: t("En pausa", "Paused"), color: "#df9b12" },
    completed: { label: t("Finalizado", "Completed"), color: "#389d38" },
    planned: { label: t("Por iniciar", "Planned"), color: "#9da6ab" },
  };
  const quoteFor = (project: Project) =>
    state.proposals.find((q) => q.id === project.proposalId);
  const requestFor = (project: Project) =>
    state.requests.find((r) => r.id === project.requestId);
  const clientFor = (project: Project) => {
    const request = requestFor(project);
    return (
      (request && leads?.owners[request.id]) ||
      request?.guestContact?.name ||
      state.messages.find((m) => m.ownerId === request?.ownerId && m.ownerName)
        ?.ownerName ||
      (request?.ownerId === "demo-owner"
        ? "Carolina Mendoza"
        : t("Cliente", "Customer"))
    );
  };
  const projects = state.projects.filter(
    (project) => project.professionalId === professionalId,
  );
  const visible = projects
    .filter(
      (project) =>
        (filter === "all" || phaseFor(project) === filter) &&
        (!location || requestFor(project)?.location === location) &&
        normalize(
          [
            project.title,
            clientFor(project),
            requestFor(project)?.location,
          ].join(" "),
        ).includes(normalize(query.trim())),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title, language)
        : sort === "amount"
          ? b.amount - a.amount
          : sort === "progress"
            ? projectProgress(b) - projectProgress(a)
            : (quoteFor(b)?.createdAt ?? "").localeCompare(
                quoteFor(a)?.createdAt ?? "",
              ),
    );
  const chosen = visible.find((project) => project.id === id) ?? visible[0];
  if (id && !projects.some((project) => project.id === id))
    return <Missing language={language} />;
  const total = projects.length;
  const breakdown = (Object.keys(phases) as Phase[]).map(
    (key): { key: Phase; label: string; color: string; count: number } => ({
      key,
      ...phases[key],
      count: projects.filter((project) => phaseFor(project) === key).length,
    }),
  );
  let offset = 0;
  const slices = breakdown
    .filter((row) => row.count)
    .map((row) => {
      const start = offset;
      offset += (row.count / total) * 100;
      return `${row.color} ${start}% ${offset}%`;
    });
  const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
  const scheduled = projects
    .flatMap((project) => [
      ...project.milestones
        .filter((m) => !m.done && m.due && m.due >= today)
        .map((m) => ({
          id: project.id + m.id,
          title: m.title[language],
          date: m.due!,
          project,
          agenda: false,
        })),
      ...(leads?.activities ?? [])
        .filter(
          (a) =>
            a.requestId === project.requestId &&
            a.date >= today &&
            (!a.status || a.status === "scheduled"),
        )
        .map((a) => ({
          id: a.id,
          title: a.title,
          date: a.date,
          project,
          agenda: true,
        })),
      ...(leads?.records ?? [])
        .filter(
          (r) =>
            r.requestId === project.requestId &&
            r.visit &&
            r.visit.date >= today &&
            (!r.visit.status || r.visit.status === "scheduled"),
        )
        .map((r) => ({
          id: "visit-" + r.requestId,
          title: t("Visita técnica", "Site visit"),
          date: r.visit!.date,
          project,
          agenda: true,
        })),
    ])
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 6);
  const dateLabel = (date: string) =>
    new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(
      new Date(date + "T12:00:00"),
    );
  const price = (amount: number) => money(amount, language, 2);
  const status = (project: Project) => (
    <span className="cp-badge" data-phase={phaseFor(project)}>
      {phases[phaseFor(project)].label}
    </span>
  );
  const photo = (project: Project) => {
    const category = categories.find(
      (entry) => entry.id === requestFor(project)?.categoryId,
    );
    return (
      <div className="cp-photo">
        {category ? (
          <img src={category.image} alt="" loading="lazy" />
        ) : (
          <PiHardHat aria-hidden="true" />
        )}
      </div>
    );
  };
  const metrics = [
    [PiFolderOpen, total, t("Proyectos totales", "Total projects")],
    [PiPlayCircle, breakdown[0].count, phases.progress.label],
    [PiPauseCircle, breakdown[1].count, phases.paused.label],
    [PiCheckCircle, breakdown[2].count, phases.completed.label],
    [
      PiChartBar,
      total
        ? Math.round(
            projects.reduce(
              (sum, project) => sum + projectProgress(project),
              0,
            ) / total,
          ) + "%"
        : "—",
      t("Avance promedio", "Average progress"),
    ],
    [
      PiCurrencyDollar,
      price(projects.reduce((sum, project) => sum + project.amount, 0)),
      t("Valor total contratado", "Total contract value"),
    ],
  ] as const;
  function selectFilter(value: typeof filter) {
    setFilter(value);
    if (id) navigate(base + "/projects");
  }

  return (
    <section className="cp-page">
      <header className="cp-title">
        <PiFolderOpen aria-hidden="true" />
        <h1>
          {t(
            "Proyectos · Gestión integral de obras",
            "Projects · Construction management",
          )}
        </h1>
      </header>
      <p>
        {t(
          "Administra tus obras adjudicadas, registra avances y costos, organiza entregables y comparte documentos con tus clientes.",
          "Manage awarded projects, record progress and costs, organize deliverables, and share documents with your customers.",
        )}
      </p>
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
          aria-pressed={filter === "all"}
          onClick={() => selectFilter("all")}
        >
          {t("Mis proyectos", "My projects")} ({total})
        </button>
        {breakdown.map(({ key, label, count }) => (
          <button
            className="cp-button"
            key={key}
            aria-pressed={filter === key}
            onClick={() => selectFilter(key)}
          >
            {label} ({count})
          </button>
        ))}
        <label className="cp-search">
          <input
            aria-label={t("Buscar proyecto", "Search projects")}
            placeholder={t("Buscar proyecto…", "Search projects…")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button
          className="cp-button"
          aria-expanded={filters}
          onClick={() => setFilters(!filters)}
        >
          <PiFunnel /> {t("Filtros", "Filters")}
        </button>
      </div>
      {filters && (
        <div className="cp-actions cp-filters">
          <label>
            {t("Ubicación", "Location")}{" "}
            <select
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            >
              <option value="">{t("Todas", "All")}</option>
              {[
                ...new Set(
                  projects.map((p) => requestFor(p)?.location).filter(Boolean),
                ),
              ].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label>
            {t("Orden", "Sort")}{" "}
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="recent">
                {t("Más recientes", "Most recent")}
              </option>
              <option value="title">{t("Nombre", "Name")}</option>
              <option value="amount">
                {t("Mayor valor", "Highest value")}
              </option>
              <option value="progress">
                {t("Mayor avance", "Highest progress")}
              </option>
            </select>
          </label>
          <button
            className="cp-button"
            onClick={() => {
              setQuery("");
              setLocation("");
              setSort("recent");
              selectFilter("all");
            }}
          >
            {t("Limpiar filtros", "Clear filters")}
          </button>
        </div>
      )}
      <div className="cp-main">
        <Panel
          title={
            t("Mis proyectos", "My projects") + " (" + visible.length + ")"
          }
          icon={<PiFolderOpen />}
        >
          {visible.length ? (
            <div className="cp-scroll">
              <table className="cp-table">
                <thead>
                  <tr>
                    {[
                      t("Proyecto", "Project"),
                      t("Cliente", "Customer"),
                      t("Valor", "Value"),
                      t("Avance", "Progress"),
                      t("Estado", "Status"),
                    ].map((label) => (
                      <th scope="col" key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((project) => (
                    <tr
                      key={project.id}
                      data-selected={chosen?.id === project.id}
                    >
                      <td>
                        <a
                          className="cp-project-link"
                          href={href + "/projects/" + project.id}
                          aria-current={
                            chosen?.id === project.id ? "true" : undefined
                          }
                        >
                          {photo(project)}
                          <span>
                            <strong>{project.title}</strong>
                            <small>{requestFor(project)?.location}</small>
                          </span>
                        </a>
                      </td>
                      <td>{clientFor(project)}</td>
                      <td>{price(project.amount)}</td>
                      <td>
                        <div className="cp-bar">
                          <b>{projectProgress(project)}%</b>
                          <progress
                            aria-label={
                              t("Avance de ", "Progress of ") + project.title
                            }
                            value={projectProgress(project)}
                            max={100}
                          />
                        </div>
                      </td>
                      <td>{status(project)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="cp-flow">
              <p>
                {total
                  ? t(
                      "No hay proyectos con estos filtros.",
                      "No projects match these filters.",
                    )
                  : t(
                      "Tus proyectos aparecerán cuando un cliente acepte una cotización.",
                      "Projects appear when a customer accepts an estimate.",
                    )}
              </p>
              {!total && (
                <a className="cp-button" href={href + "/proposals"}>
                  {t("Ver cotizaciones", "View estimates")}
                </a>
              )}
            </div>
          )}
        </Panel>
        <Panel
          title={t("Detalle del proyecto", "Project details")}
          icon={<PiHardHat />}
        >
          {chosen ? (
            <ProjectDetail
              key={chosen.id + ":" + Boolean(schedule)}
              project={chosen}
              language={language}
              photo={photo(chosen)}
              status={status(chosen)}
              customer={clientFor(chosen)}
              place={requestFor(chosen)?.location}
              owner={requestFor(chosen)?.ownerId}
              estimate={quoteFor(chosen)?.contractorEstimateId}
              schedule={schedule}
              scope={
                quoteFor(chosen)?.description ||
                requestFor(chosen)?.description ||
                ""
              }
            />
          ) : (
            <p>
              {t(
                "Selecciona un proyecto para ver su ficha.",
                "Select a project to see its details.",
              )}
            </p>
          )}
        </Panel>
      </div>
      <div className="cp-bottom">
        <Panel
          title={t("Estado general de proyectos", "Project status overview")}
          icon={<PiChartBar />}
        >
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
                {total}
                <small>{t("Proyectos", "Projects")}</small>
              </b>
            </div>
            <ul>
              {breakdown.map((row) => (
                <li key={row.key}>
                  <i style={{ background: row.color }} />
                  {row.label}{" "}
                  <b>
                    {row.count} (
                    {total ? Math.round((row.count / total) * 100) : 0}%)
                  </b>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
        <Panel
          title={t(
            "Próximos hitos y actividades",
            "Upcoming milestones and activities",
          )}
          icon={<PiCalendarBlank />}
        >
          {agendaError && (
            <p role="status">
              {t(
                "La agenda no está disponible.",
                "The calendar is unavailable.",
              )}
            </p>
          )}
          {!scheduled.length && (
            <p>
              {t(
                "No hay próximos hitos ni actividades programados.",
                "No upcoming milestones or activities.",
              )}
            </p>
          )}
          <ul className="cp-events">
            {scheduled.map((entry) => (
              <li key={entry.id}>
                <time dateTime={entry.date}>{dateLabel(entry.date)}</time>
                <a
                  href={
                    href +
                    (entry.agenda ? "/agenda" : "/projects/" + entry.project.id)
                  }
                >
                  {entry.title} · {entry.project.title}
                </a>
              </li>
            ))}
          </ul>
          <a className="cp-link" href={href + "/agenda"}>
            {t("Abrir agenda", "Open calendar")}
          </a>
        </Panel>
        <Panel
          title={t("Documentos del proyecto", "Project documents")}
          icon={<PiFileText />}
        >
          {chosen ? (
            <div id="project-documents" className="cp-flow">
              <ProjectFiles
                key={chosen.id}
                projectId={chosen.id}
                requestId={chosen.requestId}
                language={language}
              />
            </div>
          ) : (
            <p>
              {t(
                "Selecciona un proyecto para ver sus documentos.",
                "Select a project to see its documents.",
              )}
            </p>
          )}
        </Panel>
      </div>
    </section>
  );
}

function ProjectDetail({
  project,
  language,
  photo,
  status,
  customer,
  place,
  owner,
  estimate,
  scope,
  schedule,
}: {
  project: Project;
  language: Language;
  photo: ReactNode;
  status: ReactNode;
  customer: string;
  place?: string;
  owner?: string;
  estimate?: string;
  scope: string;
  schedule?: boolean;
}) {
  const t = copy(language);
  const { send } = useStore();
  const [tab, setTab] = useState<Tab | undefined>(
    schedule ? "deliverables" : undefined,
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const progress = projectProgress(project);
  const complete = project.status === "completed";
  const paused = project.plan?.paused ?? false;
  const editable = !complete && !paused;
  const price = (amount: number) => money(amount, language, 2);
  const cost =
    (project.updates ?? []).reduce((sum, update) => sum + update.costCents, 0) /
    100;
  const quote =
    href +
    "/proposals?" +
    new URLSearchParams(
      estimate ? { estimate } : { request: project.requestId },
    );
  const valueLink = estimate
    ? href +
      "/valuations?" +
      new URLSearchParams({ estimate, project: project.id })
    : quote;
  type Command = Parameters<typeof send>[0];
  function save(command: Command, onSaved?: () => void) {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    send(
      command,
      (result) =>
        void result
          .then(() => {
            onSaved?.();
            setFeedback({
              error: false,
              text: t("Cambios guardados.", "Changes saved."),
            });
          })
          .catch((cause: Error) =>
            setFeedback({
              error: true,
              text:
                cause.message || t("No se pudo guardar.", "Could not save."),
            }),
          )
          .finally(() => setBusy(false)),
    );
  }
  function submit(
    event: FormEvent<HTMLFormElement>,
    kind: "plan" | "updates" | "deliverables",
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const field = (key: string) => String(data.get(key) ?? "").trim();
    const reset = () => {
      form.reset();
    };
    if (kind === "plan") {
      const value = {
        start: field("start"),
        end: field("end"),
        scope: field("scope"),
        paused: data.has("paused"),
      };
      if (!projectPlan.safeParse(value).success) {
        setFeedback({
          error: true,
          text: t(
            "Revisa las fechas. El fin debe ser igual o posterior al inicio.",
            "Check the dates. The end must be on or after the start.",
          ),
        });
        return;
      }
      save({ type: "projectPlan", projectId: project.id, value });
    } else if (kind === "updates") {
      save(
        {
          type: "projectUpdate",
          projectId: project.id,
          value: {
            percent: Number(field("percent")),
            note: field("note"),
            costCents: Math.round(Number(field("cost")) * 100),
          },
        },
        reset,
      );
    } else {
      save(
        {
          type: "projectDeliverable",
          projectId: project.id,
          value: { title: field("title"), due: field("due") },
        },
        reset,
      );
    }
  }

  return (
    <div className="cp-flow">
      <div className="cp-info">
        <div>
          <div className="cp-detail-title">
            {photo}
            <div>
              <h3>{project.title}</h3>
              {status}
            </div>
          </div>
          <dl className="cp-facts">
            {[
              [t("Cliente", "Customer"), customer],
              [t("Ubicación", "Location"), place ?? "—"],
              [t("Inicio", "Start"), project.plan?.start || "—"],
              [t("Fin estimado", "Estimated end"), project.plan?.end || "—"],
              [t("Valor contratado", "Contract value"), price(project.amount)],
              [t("Alcance", "Scope"), project.plan?.scope || scope || "—"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="cp-gauge">
          <h3>{t("Avance del proyecto", "Project progress")}</h3>
          <div
            className="cp-ring"
            style={{
              background: `conic-gradient(#379226 ${progress}%, #e0e4e7 0)`,
            }}
          >
            <b>{progress}%</b>
          </div>
          <small>
            {t("Ejecutado", "Complete")} {progress}% ·{" "}
            {t("Pendiente", "Remaining")} {100 - progress}%
          </small>
        </div>
      </div>
      <div className="cp-actions cp-shortcuts">
        <button
          className="cp-button"
          aria-pressed={tab === "updates"}
          onClick={() => setTab("updates")}
        >
          <PiChartBar /> {t("Avances", "Progress")}
        </button>
        <a className="cp-button" href={valueLink}>
          <PiStack /> {t("Valuaciones", "Valuations")}
        </a>
        <button
          className="cp-button"
          onClick={() =>
            document
              .getElementById("project-documents")
              ?.querySelector("button")
              ?.focus()
          }
        >
          <PiFileText /> {t("Documentos", "Documents")}
        </button>
        <button
          className="cp-button"
          aria-pressed={tab === "costs"}
          onClick={() => setTab("costs")}
        >
          <PiCurrencyDollar /> {t("Costos / APU", "Costs / unit analysis")}
        </button>
        <button
          className="cp-button"
          aria-pressed={tab === "deliverables"}
          onClick={() => setTab("deliverables")}
        >
          <PiCheckCircle /> {t("Entregables", "Deliverables")}
        </button>
        {owner && (
          <a
            className="cp-button"
            href={href + "/messages?" + new URLSearchParams({ owner })}
          >
            <PiChatCircle /> {t("Comunicación", "Messages")}
          </a>
        )}
        <button
          className="cp-button"
          aria-pressed={tab === "plan"}
          onClick={() => setTab("plan")}
        >
          <PiCalendarBlank /> {t("Planificación", "Planning")}
        </button>
        <a className="cp-link" href={href + "/requests/" + project.requestId}>
          {t("Ver solicitud", "View request")}
        </a>
      </div>
      {feedback && (
        <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
      )}
      {tab === "plan" && (
        <form
          onSubmit={(event) => submit(event, "plan")}
          className="cp-flow cp-form"
        >
          <h3>{t("Planificación del proyecto", "Project planning")}</h3>
          <fieldset disabled={busy || complete} className="cp-flow">
            <div className="cp-actions">
              <label>
                {t("Inicio", "Start")}
                <input
                  name="start"
                  type="date"
                  defaultValue={project.plan?.start}
                />
              </label>
              <label>
                {t("Fin estimado", "Estimated end")}
                <input
                  name="end"
                  type="date"
                  defaultValue={project.plan?.end}
                />
              </label>
            </div>
            <label>
              {t("Alcance", "Scope")}
              <textarea
                name="scope"
                maxLength={2000}
                defaultValue={project.plan?.scope ?? scope}
              />
            </label>
            <label className="cp-check">
              <input name="paused" type="checkbox" defaultChecked={paused} />{" "}
              {t("Poner proyecto en pausa", "Pause project")}
            </label>
            <button className="cp-button cp-primary">
              {t("Guardar planificación", "Save plan")}
            </button>
          </fieldset>
        </form>
      )}
      {tab === "updates" && (
        <div className="cp-flow cp-form">
          <h3>{t("Avances de obra", "Work progress")}</h3>
          {editable && (
            <form
              onSubmit={(event) => submit(event, "updates")}
              className="cp-flow"
            >
              <div className="cp-actions">
                <label>
                  {t("Avance acumulado (%)", "Cumulative progress (%)")}
                  <input
                    key={progress}
                    name="percent"
                    type="number"
                    min="0"
                    max="100"
                    required
                    defaultValue={progress}
                  />
                </label>
                <label>
                  {t("Costo del período (USD)", "Period cost (USD)")}
                  <input
                    name="cost"
                    type="number"
                    step=".01"
                    min="0"
                    max="1000000"
                  />
                </label>
              </div>
              <label>
                {t("Descripción del avance", "Progress description")}
                <textarea name="note" required maxLength={1000} />
              </label>
              <button
                className="cp-button cp-primary"
                disabled={busy || (project.updates?.length ?? 0) >= 200}
              >
                {t("Registrar avance", "Record progress")}
              </button>
            </form>
          )}
          {!editable && (
            <p>
              {complete
                ? t("El proyecto está finalizado.", "The project is completed.")
                : t(
                    "Reanuda el proyecto para registrar avances.",
                    "Resume the project to record progress.",
                  )}
            </p>
          )}
          <ul className="cp-events">
            {project.updates?.map((update) => (
              <li key={update.id}>
                <time dateTime={update.at}>
                  {new Date(update.at).toLocaleString(language)}
                </time>
                <span>
                  <b>{update.percent}%</b> · {update.note}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {tab === "costs" && (
        <div className="cp-flow cp-form">
          <h3>{t("Control de costos", "Cost tracking")}</h3>
          <dl className="cp-facts">
            <div>
              <dt>{t("Valor contratado", "Contract value")}</dt>
              <dd>{price(project.amount)}</dd>
            </div>
            <div>
              <dt>{t("Costos registrados", "Recorded costs")}</dt>
              <dd>{price(cost)}</dd>
            </div>
            <div>
              <dt>
                {t(
                  "Diferencia frente al valor contratado",
                  "Difference from contract value",
                )}
              </dt>
              <dd>{price(project.amount - cost)}</dd>
            </div>
          </dl>
          <div className="cp-actions">
            <a className="cp-button" href={quote}>
              {t("Ver presupuesto", "View estimate")}
            </a>
            <a className="cp-button" href={href + "/apu"}>
              {t("Abrir Motor APU", "Open unit price analysis")}
            </a>
            <button className="cp-button" onClick={() => setTab("updates")}>
              {t(
                "Registrar costos con un avance",
                "Record costs with a progress update",
              )}
            </button>
          </div>
        </div>
      )}
      {tab === "deliverables" && (
        <div className="cp-flow cp-form">
          <h3>{t("Hitos y entregables", "Milestones and deliverables")}</h3>
          <ul className="cp-milestones">
            {project.milestones.map((milestone) => (
              <li key={milestone.id}>
                <label className="cp-check">
                  <input
                    type="checkbox"
                    checked={milestone.done}
                    disabled={!editable || busy}
                    onChange={() =>
                      save({
                        type: "milestone",
                        projectId: project.id,
                        milestoneId: milestone.id,
                      })
                    }
                  />
                  {milestone.title[language]}
                </label>
                {milestone.due && (
                  <time dateTime={milestone.due}>{milestone.due}</time>
                )}
              </li>
            ))}
          </ul>
          {editable && (
            <form
              onSubmit={(event) => submit(event, "deliverables")}
              className="cp-flow"
            >
              <label>
                {t("Nombre del entregable", "Deliverable name")}
                <input name="title" required maxLength={150} />
              </label>
              <label>
                {t("Fecha de entrega", "Due date")}
                <input name="due" required type="date" />
              </label>
              <button
                className="cp-button cp-primary"
                disabled={busy || project.milestones.length >= 100}
              >
                {t("Agregar entregable", "Add deliverable")}
              </button>
              <small>
                {t(
                  "Al completar todos los hitos, el proyecto se cierra.",
                  "The project closes when all milestones are completed.",
                )}
              </small>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
