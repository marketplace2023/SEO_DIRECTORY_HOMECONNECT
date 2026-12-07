import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  PiCalendarBlank,
  PiChartBar,
  PiCheckCircle,
  PiDownload,
  PiFileText,
  PiFunnel,
  PiHardHat,
  PiImage,
  PiPauseCircle,
  PiPencilSimple,
  PiPlayCircle,
  PiPlus,
  PiStack,
  PiStar,
} from "react-icons/pi";
import { copy } from "@/components/ecosystem/primitives";
import { categories } from "@/data/catalog";
import {
  projectPhase,
  projectProgress,
  projectUpdate,
  type ProjectUpdate,
} from "@/domain/project-tracking";
import { useStore } from "@/domain/store";
import { reviewCriteria, type ReviewScores } from "@/domain/reputation";
import { money, normalize, type Language, type Project } from "@/domain/types";
import { downloadPdf } from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";
import { useContractorLeads } from "../operations/use-contractor-leads";
import { EstimateWorkspacePanel } from "../proposals/estimate-workspace";
import {
  EvidenceUpload,
  EvidenceViewer,
  useProgressEvidence,
} from "./progress-evidence";
import "./projects-page.css";
import "./progress-page.css";

const base = "#/workspace/contractor";
type Phase = ReturnType<typeof projectPhase>;
type Section = "progress" | "valuations" | "reviews" | "reports";
type Review = {
  id: string;
  projectId?: string;
  createdAt: string;
  rating: number;
  text: string;
  reply?: string;
  aspects?: ReviewScores;
};
type Row = {
  project: Project;
  customer: string;
  location: string;
  image?: string;
  phase: Phase;
  percent: number;
  estimateId?: string;
};

function Panel({
  title,
  children,
  icon,
}: {
  title: string;
  children: ReactNode;
  icon: ReactNode;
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

function Photo({ row }: { row: Row }) {
  return (
    <div className="cp-photo">
      {row.image ? (
        <img src={row.image} alt="" loading="lazy" />
      ) : (
        <PiHardHat aria-hidden="true" />
      )}
    </div>
  );
}

export function ProgressPage({
  language,
  projectId,
  estimateId,
  initialValuation,
  canValue,
}: {
  language: Language;
  projectId?: string;
  estimateId?: string;
  initialValuation?: boolean;
  canValue: boolean;
}) {
  const t = copy(language);
  const { state, professionalId } = useStore();
  const { data } = useContractorLeads(professionalId);
  const [section, setSection] = useState<Section>(
    estimateId || initialValuation ? "valuations" : "progress",
  );
  const [selected, setSelected] = useState(projectId ?? "");
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState<Phase | "all">("all");
  const [sort, setSort] = useState("latest");
  const [filters, setFilters] = useState(false);
  const [reviews, setReviews] = useState<Review[]>();
  const [reviewError, setReviewError] = useState(false);
  const [reviewProjectId, setReviewProjectId] = useState("");
  const [ratingFilter, setRatingFilter] = useState("");
  const [reportError, setReportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const dateTime = new Intl.DateTimeFormat(language, { dateStyle: "medium" });
  const score = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const date = (value?: string) =>
    value
      ? dateTime.format(
          new Date(value.length === 10 ? value + "T12:00:00" : value),
        )
      : "—";
  const reviewerLabel = t("Cliente verificado", "Verified customer");
  const scoresLine = (review: Review) =>
    reviewCriteria
      .flatMap(([key, es, en]) =>
        review.aspects?.[key] === undefined
          ? []
          : [`${t(es, en)} ${review.aspects[key]}/5`],
      )
      .join(" · ");

  useEffect(() => {
    let live = true;
    apiRequest<{ reviews: Review[] }>(
      "/api/reviews?" + new URLSearchParams({ professional: professionalId }),
    )
      .then(({ reviews }) => {
        if (live) setReviews(reviews);
      })
      .catch(() => {
        if (live) setReviewError(true);
      });
    return () => {
      live = false;
    };
  }, [professionalId]);
  const phases = {
    progress: t("En ejecución", "In progress"),
    paused: t("En pausa", "Paused"),
    completed: t("Finalizado", "Completed"),
    planned: t("Por iniciar", "Planned"),
  };
  const rows = state.projects
    .filter((project) => project.professionalId === professionalId)
    .map((project): Row => {
      const request = state.requests.find(
        (entry) => entry.id === project.requestId,
      );
      const quote = state.proposals.find(
        (entry) => entry.id === project.proposalId,
      );
      const owner = request?.ownerId;
      const customer =
        data?.contacts.find(
          (contact) => contact.ownerId && contact.ownerId === owner,
        )?.name ||
        data?.owners[project.requestId] ||
        request?.guestContact?.name ||
        state.messages.find(
          (message) =>
            message.professionalId === professionalId &&
            (message.ownerId || "demo-owner") === owner &&
            message.ownerName,
        )?.ownerName ||
        (owner === "demo-owner"
          ? "Carolina Mendoza"
          : t("Cliente", "Customer"));
      return {
        project,
        customer,
        location: request?.location || "",
        phase: projectPhase(project),
        percent: projectProgress(project),
        image: categories.find(
          (category) => category.id === request?.categoryId,
        )?.image,
        estimateId: quote?.contractorEstimateId,
      };
    });
  const visible = rows
    .filter(
      (row) =>
        (phase === "all" || row.phase === phase) &&
        normalize(
          [row.project.title, row.customer, row.location].join(" "),
        ).includes(normalize(query.trim())),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.project.title.localeCompare(b.project.title, language)
        : sort === "progress"
          ? b.percent - a.percent
          : (b.project.updates?.[0]?.at ?? "").localeCompare(
              a.project.updates?.[0]?.at ?? "",
            ),
    );
  const chosen =
    visible.find((row) => row.project.id === selected) ?? visible[0];
  const mean = reviews?.length
    ? score.format(
        reviews.reduce((sum, review) => sum + review.rating, 0) /
          reviews.length,
      ) + " / 5"
    : "—";
  const metrics = [
    [PiStack, rows.length, t("Proyectos en seguimiento", "Tracked projects")],
    [
      PiPlayCircle,
      rows.filter((row) => row.phase === "progress").length,
      phases.progress,
    ],
    [
      PiPauseCircle,
      rows.filter((row) => row.phase === "paused").length,
      phases.paused,
    ],
    [
      PiCheckCircle,
      rows.filter((row) => row.phase === "completed").length,
      phases.completed,
    ],
    [
      PiChartBar,
      rows.length
        ? Math.round(
            rows.reduce((sum, row) => sum + row.percent, 0) / rows.length,
          ) + "%"
        : "—",
      t("Avance promedio", "Average progress"),
    ],
    [
      PiStar,
      mean,
      t("Evaluación general", "Overall rating") +
        (reviews ? ` (${reviews.length})` : ""),
    ],
  ] as const;
  const badges = (row: Row) => (
    <span data-phase={row.phase} className="cp-badge">
      {phases[row.phase]}
    </span>
  );
  const reviewList = (reviews ?? []).filter(
    (review) =>
      (!ratingFilter || review.rating === Number(ratingFilter)) &&
      (!reviewProjectId || review.projectId === reviewProjectId),
  );
  const reviewProject = (review: Review) =>
    rows.find((row) => row.project.id === review.projectId);
  async function report(mode: "project" | "portfolio" | "quality") {
    if (exporting) return;
    setReportError("");
    setExporting(true);
    try {
      if (mode === "quality")
        await downloadPdf(
          "home-connect-calidad",
          t("Reporte de calidad", "Quality report"),
          [
            t("Evaluación general", "Overall rating") +
              ` · ${mean} (${reviews?.length ?? 0})`,
            ...(reviews ?? []).flatMap((review) => [
              `${date(review.createdAt)} · ${reviewProject(review)?.project.title ?? reviewerLabel} · ${review.rating}/5`,
              review.text,
              ...(scoresLine(review) ? [scoresLine(review)] : []),
              ...(review.reply
                ? [t("Respuesta", "Reply") + " · " + review.reply]
                : []),
            ]),
          ],
        );
      else {
        const items = mode === "project" ? (chosen ? [chosen] : []) : visible;
        await downloadPdf(
          "home-connect-avances",
          t("Reporte de avances de obra", "Work progress report"),
          items.flatMap((row) => [
            `${row.project.title} · ${row.customer} · ${row.location}`,
            `${phases[row.phase]} · ${row.percent}% · ${t("Inicio", "Start")} ${date(row.project.plan?.start)} · ${t("Fin estimado", "Estimated end")} ${date(row.project.plan?.end)}`,
            ...row.project.milestones.map(
              (m) =>
                `${m.title[language]} · ${m.done ? t("Completado", "Completed") : t("Pendiente", "Pending")}${m.due ? " · " + date(m.due) : ""}`,
            ),
            ...(row.project.updates ?? []).map(
              (update) =>
                `${date(update.at)} · ${update.percent}% · ${update.note}`,
            ),
          ]),
        );
      }
    } catch (cause) {
      setReportError((cause as Error).message);
    } finally {
      setExporting(false);
    }
  }
  function renderReviews(list: Review[]) {
    if (reviewError)
      return (
        <p role="alert">
          {t(
            "No se pudieron cargar las evaluaciones.",
            "Reviews could not be loaded.",
          )}
        </p>
      );
    if (!reviews)
      return (
        <p role="status">{t("Cargando evaluaciones…", "Loading reviews…")}</p>
      );
    if (!list.length)
      return (
        <p>
          {t(
            "Aún no hay evaluaciones para esta selección.",
            "There are no reviews for this selection.",
          )}
        </p>
      );
    return (
      <ul className="pv-reviews">
        {list.map((review) => {
          const row = reviewProject(review);
          return (
            <li key={review.id}>
              <header>
                <strong>
                  {row
                    ? row.customer + " · " + row.project.title
                    : reviewerLabel}
                </strong>
                <time>{date(review.createdAt)}</time>
              </header>
              <span className="pv-stars" aria-label={review.rating + "/5"}>
                {"★".repeat(review.rating)}
                {"☆".repeat(5 - review.rating)} <b>{review.rating}/5</b>
              </span>
              <p>{review.text}</p>
              {scoresLine(review) && <small>{scoresLine(review)}</small>}
              {review.reply && (
                <p>
                  <b>{t("Respuesta", "Reply")}</b> · {review.reply}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    );
  }
  const tabs = [
    [
      "progress",
      t("Avances de proyectos", "Project progress") + ` (${rows.length})`,
    ],
    ["valuations", t("Valuaciones", "Valuations")],
    [
      "reviews",
      t("Evaluaciones", "Reviews") + (reviews ? ` (${reviews.length})` : ""),
    ],
    ["reports", t("Reportes", "Reports")],
  ] as const;
  const projectFilters = section === "progress" || section === "reports";
  return (
    <section className="cp-page pv-page">
      <header className="cp-title">
        <PiChartBar aria-hidden="true" />
        <h1>{t("Avances y valuaciones", "Progress and valuations")}</h1>
      </header>
      <p>
        {t(
          "Registra avances con evidencias, valúa el trabajo por período y consulta las evaluaciones de tus clientes.",
          "Track progress with evidence, value work by period, and see customer reviews.",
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
        {tabs.map(([key, label]) => (
          <button
            className="cp-button"
            aria-pressed={section === key}
            type="button"
            key={key}
            onClick={() => setSection(key)}
          >
            {label}
          </button>
        ))}
        {projectFilters && (
          <>
            <label className="cp-search">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={t("Buscar proyecto", "Search projects")}
                placeholder={t(
                  "Proyecto, cliente o ubicación…",
                  "Project, customer, or location…",
                )}
              />
            </label>
            <button
              className="cp-button"
              aria-expanded={filters}
              onClick={() => setFilters(!filters)}
            >
              <PiFunnel />
              {t("Filtros", "Filters")}
            </button>
          </>
        )}
      </div>
      {projectFilters && filters && (
        <div className="cp-actions">
          <label>
            {t("Estado", "Status")}{" "}
            <select
              value={phase}
              onChange={(event) => setPhase(event.target.value as typeof phase)}
            >
              <option value="all">{t("Todos", "All")}</option>
              {Object.entries(phases).map(([key, value]) => (
                <option key={key} value={key}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Orden", "Sort")}{" "}
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="latest">
                {t("Último avance", "Latest progress")}
              </option>
              <option value="title">{t("Nombre", "Name")}</option>
              <option value="progress">
                {t("Mayor avance", "Highest progress")}
              </option>
            </select>
          </label>
          <button
            className="cp-button"
            onClick={() => {
              setQuery("");
              setPhase("all");
              setSort("latest");
            }}
          >
            {t("Limpiar filtros", "Clear filters")}
          </button>
        </div>
      )}
      {section === "progress" && (
        <div className="pv-grid">
          <Panel
            title={t(
              "Proyectos y avance general",
              "Projects and overall progress",
            )}
            icon={<PiStack />}
          >
            {visible.length ? (
              <div className="cp-scroll">
                <table className="cp-table pv-table">
                  <thead>
                    <tr>
                      {[
                        t("Proyecto", "Project"),
                        t("Cliente", "Client"),
                        t("Avance", "Progress"),
                        t("Estado", "Status"),
                        t("Último avance", "Last update"),
                      ].map((heading) => (
                        <th scope="col" key={heading}>
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((row) => (
                      <tr
                        data-selected={chosen?.project.id === row.project.id}
                        key={row.project.id}
                      >
                        <td>
                          <button
                            type="button"
                            className="cp-project-link"
                            aria-pressed={chosen?.project.id === row.project.id}
                            onClick={() => setSelected(row.project.id)}
                          >
                            <Photo row={row} />
                            <span>
                              <strong>{row.project.title}</strong>
                              <small>{row.location}</small>
                            </span>
                          </button>
                        </td>
                        <td>{row.customer}</td>
                        <td>
                          <div className="cp-bar">
                            <b>{row.percent}%</b>
                            <progress
                              value={row.percent}
                              max={100}
                              aria-label={row.project.title}
                            />
                          </div>
                        </td>
                        <td>{badges(row)}</td>
                        <td>{date(row.project.updates?.[0]?.at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>
                {rows.length
                  ? t(
                      "No hay proyectos para estos filtros.",
                      "No projects match these filters.",
                    )
                  : t(
                      "Aún no tienes proyectos adjudicados.",
                      "You have no awarded projects yet.",
                    )}
              </p>
            )}
          </Panel>
          {chosen ? (
            <ProgressDetail
              key={chosen.project.id}
              row={chosen}
              badge={badges(chosen)}
              language={language}
            />
          ) : (
            <Panel
              title={t("Detalle del avance", "Progress details")}
              icon={<PiChartBar />}
            >
              <p>{t("Selecciona un proyecto.", "Select a project.")}</p>
            </Panel>
          )}
          <Panel
            title={t("Evaluaciones de clientes", "Customer reviews")}
            icon={<PiStar />}
          >
            {renderReviews((reviews ?? []).slice(0, 3))}
            {Boolean(reviews?.length) && (
              <button
                className="cp-button"
                onClick={() => setSection("reviews")}
              >
                {t("Ver evaluaciones", "View reviews")}
              </button>
            )}
          </Panel>
        </div>
      )}
      {section === "valuations" && (
        <Panel
          title={t("Valuaciones por período", "Progress valuations by period")}
          icon={<PiFileText />}
        >
          {canValue ? (
            <EstimateWorkspacePanel
              key={estimateId ?? chosen?.estimateId ?? "all"}
              initialEstimateId={estimateId ?? chosen?.estimateId}
              initialStage="valuation"
              valuationOnly
              language={language}
            />
          ) : (
            <p>
              {t(
                "Selecciona el perfil vinculado a tu cuenta para gestionar sus valuaciones.",
                "Choose the profile linked to your account to manage its valuations.",
              )}
            </p>
          )}
        </Panel>
      )}
      {section === "reviews" && (
        <Panel
          title={t("Evaluaciones de clientes", "Customer reviews")}
          icon={<PiStar />}
        >
          <div className="cp-actions pv-review-controls">
            <label>
              {t("Calificación", "Rating")}{" "}
              <select
                value={ratingFilter}
                onChange={(event) => setRatingFilter(event.target.value)}
              >
                <option value="">{t("Todas", "All")}</option>
                {[5, 4, 3, 2, 1].map((rating) => (
                  <option key={rating} value={rating}>
                    {rating}/5
                  </option>
                ))}
              </select>
            </label>
            {canValue && (
              <label>
                {t("Proyecto", "Project")}{" "}
                <select
                  value={reviewProjectId}
                  onChange={(event) => setReviewProjectId(event.target.value)}
                >
                  <option value="">{t("Todos", "All")}</option>
                  {rows.map((row) => (
                    <option value={row.project.id} key={row.project.id}>
                      {row.project.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <a className="cp-link" href={base + "/reviews"}>
              {t("Responder reseñas", "Reply to reviews")}
            </a>
          </div>
          {renderReviews(reviewList)}
        </Panel>
      )}
      {section === "reports" && (
        <Panel
          title={t(
            "Reportes de avance y calidad",
            "Progress and quality reports",
          )}
          icon={<PiDownload />}
        >
          <div className="cp-flow">
            <label>
              {t("Proyecto del reporte", "Report project")}{" "}
              <select
                value={chosen?.project.id ?? ""}
                disabled={!visible.length}
                onChange={(event) => setSelected(event.target.value)}
              >
                {visible.map((row) => (
                  <option key={row.project.id} value={row.project.id}>
                    {row.project.title}
                  </option>
                ))}
              </select>
            </label>
            <div className="cp-actions">
              <button
                className="cp-button cp-primary"
                disabled={!chosen || exporting}
                onClick={() => void report("project")}
              >
                <PiDownload />{" "}
                {t(
                  "Descargar avance del proyecto",
                  "Download project progress",
                )}
              </button>
              <button
                className="cp-button"
                disabled={!visible.length || exporting}
                onClick={() => void report("portfolio")}
              >
                <PiDownload />{" "}
                {t("Descargar avances filtrados", "Download filtered progress")}
              </button>
              <button
                className="cp-button"
                disabled={!reviews?.length || exporting}
                onClick={() => void report("quality")}
              >
                <PiDownload />{" "}
                {t("Descargar reporte de calidad", "Download quality report")}
              </button>
            </div>
            {reportError && <p role="alert">{reportError}</p>}
          </div>
        </Panel>
      )}
    </section>
  );
}

function ProgressDetail({
  row,
  badge,
  language,
}: {
  row: Row;
  badge: ReactNode;
  language: Language;
}) {
  const t = copy(language);
  const { send } = useStore();
  const { project, percent } = row;
  const updates = project.updates ?? [];
  const { files, setFiles, failed, loading } = useProgressEvidence(project.id);
  const [form, setForm] = useState<"update" | "evidence" | undefined>();
  const [editing, setEditing] = useState<ProjectUpdate>();
  const [attachTo, setAttachTo] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  const canEdit = project.status === "active" && !project.plan?.paused;
  const done = project.milestones.filter((milestone) => milestone.done).length;
  const date = (value?: string) =>
    value
      ? new Date(
          value.length === 10 ? value + "T12:00:00" : value,
        ).toLocaleDateString(language, { dateStyle: "medium" })
      : "—";
  function openUpdate(item?: ProjectUpdate) {
    setEditing(item);
    setForm("update");
    setFeedback(undefined);
  }
  function openEvidence(id?: string) {
    setAttachTo(id);
    setForm("evidence");
    setFeedback(undefined);
  }
  function save(
    command: Parameters<typeof send>[0],
    success: string,
    close = false,
  ) {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    send(
      command,
      (result) =>
        void result
          .then(() => {
            if (close) setForm(undefined);
            setFeedback({ text: success });
          })
          .catch(() => {
            setFeedback({
              text: t(
                "No se pudo guardar el cambio. Recarga el proyecto e inténtalo de nuevo.",
                "Could not save the change. Reload the project and try again.",
              ),
              error: true,
            });
          })
          .finally(() => setBusy(false)),
    );
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = projectUpdate.safeParse({
      percent: Number(data.get("percent")),
      note: data.get("note"),
      costCents: Math.round(Number(data.get("cost")) * 100),
    });
    if (!value.success) {
      setFeedback({
        text: t(
          "Revisa el porcentaje, la descripción y el costo.",
          "Check the percentage, description, and cost.",
        ),
        error: true,
      });
      return;
    }
    save(
      {
        type: "projectUpdate",
        projectId: project.id,
        updateId: editing?.id,
        value: value.data,
      },
      t("Avance guardado.", "Progress saved."),
      true,
    );
  }
  return (
    <>
      <Panel
        title={t("Detalle del avance", "Progress details")}
        icon={<PiChartBar />}
      >
        <div className="cp-flow">
          <div className="cp-info">
            <div>
              <div className="cp-detail-title">
                <Photo row={row} />
                <div>
                  <h3>{project.title}</h3>
                  <p>{row.customer}</p>
                  {badge}
                </div>
              </div>
              <dl className="cp-facts">
                <div>
                  <dt>{t("Inicio", "Start")}</dt>
                  <dd>{date(project.plan?.start)}</dd>
                </div>
                <div>
                  <dt>{t("Fin estimado", "Estimated end")}</dt>
                  <dd>{date(project.plan?.end)}</dd>
                </div>
                <div>
                  <dt>{t("Avance actual", "Current progress")}</dt>
                  <dd>{percent}%</dd>
                </div>
                <div>
                  <dt>{t("Hitos", "Milestones")}</dt>
                  <dd>
                    {done}/{project.milestones.length}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="cp-gauge">
              <div
                className="cp-ring"
                style={{
                  background: `conic-gradient(#379226 ${percent}%, #e0e4e7 0)`,
                }}
              >
                <b>{percent}%</b>
              </div>
              <small>{t("Avance acumulado", "Cumulative progress")}</small>
            </div>
          </div>
          <strong>{t("Hitos del proyecto", "Project milestones")}</strong>
          <ul className="cp-milestones pv-milestones">
            {project.milestones.map((milestone) => (
              <li key={milestone.id}>
                <label className="cp-check">
                  <input
                    type="checkbox"
                    checked={milestone.done}
                    disabled={!canEdit || busy}
                    onChange={() =>
                      save(
                        {
                          type: "milestone",
                          projectId: project.id,
                          milestoneId: milestone.id,
                        },
                        t("Hito actualizado.", "Milestone updated."),
                      )
                    }
                  />{" "}
                  {milestone.title[language]}
                </label>
                {milestone.due && <time>{date(milestone.due)}</time>}
              </li>
            ))}
          </ul>
          <div className="cp-actions">
            <button
              className="cp-button cp-primary"
              disabled={busy || !canEdit || updates.length >= 200}
              onClick={() => openUpdate()}
            >
              <PiPlus />
              {t("Registrar avance", "Record progress")}
            </button>
            <button className="cp-button" onClick={() => openEvidence()}>
              <PiImage />
              {t("Subir evidencias", "Upload evidence")}
            </button>
            <a
              className="cp-button"
              href={base + "/projects/" + project.id + "?section=schedule"}
            >
              <PiCalendarBlank />
              {t("Ver cronograma", "View schedule")}
            </a>
          </div>
          {feedback && (
            <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
          )}
          {form === "update" && (
            <form
              className="cp-form cp-flow"
              key={editing?.id ?? "new"}
              onSubmit={submit}
            >
              <fieldset className="cp-flow" disabled={busy || !canEdit}>
                <div className="cp-actions">
                  <label>
                    {t("Avance acumulado (%)", "Cumulative progress (%)")}
                    <input
                      name="percent"
                      type="number"
                      required
                      min="0"
                      max="100"
                      defaultValue={editing?.percent ?? percent}
                    />
                  </label>
                  <label>
                    {t("Costo del período (USD)", "Period cost (USD)")}
                    <input
                      name="cost"
                      type="number"
                      min="0"
                      max="1000000"
                      step=".01"
                      defaultValue={
                        editing?.costCents == null
                          ? ""
                          : editing.costCents / 100
                      }
                    />
                  </label>
                </div>
                <label>
                  {t("Descripción del avance", "Progress description")}
                  <textarea
                    name="note"
                    required
                    maxLength={1000}
                    defaultValue={editing?.note}
                  />
                </label>
                <div className="cp-actions">
                  <button type="submit" className="cp-button cp-primary">
                    {t("Guardar avance", "Save progress")}
                  </button>
                  <button
                    type="button"
                    className="cp-button"
                    onClick={() => setForm(undefined)}
                  >
                    {t("Cancelar", "Cancel")}
                  </button>
                </div>
              </fieldset>
            </form>
          )}
          {form === "evidence" && (
            <EvidenceUpload
              key={attachTo ?? "latest"}
              projectId={project.id}
              updates={updates}
              initialUpdate={attachTo}
              language={language}
              onSaved={(saved) =>
                setFiles((previous) => [
                  ...saved,
                  ...previous.filter(
                    (file) => !saved.some((value) => value.id === file.id),
                  ),
                ])
              }
            />
          )}
        </div>
      </Panel>
      <Panel
        title={t("Registro de avances", "Progress log") + " · " + project.title}
        icon={<PiFileText />}
      >
        {loading && (
          <p role="status">{t("Cargando evidencias…", "Loading evidence…")}</p>
        )}
        {failed && (
          <p role="alert">
            {t(
              "No se pudieron cargar las evidencias.",
              "Evidence could not be loaded.",
            )}
          </p>
        )}
        {!updates.length ? (
          <p>
            {t(
              "Aún no hay avances registrados.",
              "There are no progress updates yet.",
            )}
          </p>
        ) : (
          <div className="cp-scroll">
            <table className="cp-table pv-table">
              <thead>
                <tr>
                  {[
                    t("Fecha", "Date"),
                    t("Descripción", "Description"),
                    t("% acum.", "Cumulative %"),
                    t("Evidencias", "Evidence"),
                    t("Acciones", "Actions"),
                  ].map((heading) => (
                    <th scope="col" key={heading}>
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {updates.map((update) => (
                  <tr key={update.id}>
                    <td>
                      {date(update.at)}
                      {update.editedAt && (
                        <small className="pv-edited">
                          {t("Editado", "Edited")} {date(update.editedAt)}
                        </small>
                      )}
                    </td>
                    <td>
                      {update.note}
                      {update.costCents > 0 && (
                        <small className="pv-edited">
                          {money(update.costCents / 100, language, 2)}
                        </small>
                      )}
                    </td>
                    <td>
                      <b>{update.percent}%</b>
                    </td>
                    <td>
                      <EvidenceViewer
                        key={update.id}
                        language={language}
                        files={files.filter(
                          (file) => file.updateId === update.id,
                        )}
                      />
                    </td>
                    <td>
                      <div className="cp-actions pv-row-actions">
                        <button
                          className="cp-button"
                          disabled={!canEdit || busy}
                          aria-label={
                            t("Editar avance", "Edit progress") +
                            " · " +
                            update.note
                          }
                          onClick={() => openUpdate(update)}
                        >
                          <PiPencilSimple />
                        </button>
                        <button
                          className="cp-button"
                          aria-label={
                            t("Adjuntar evidencia", "Attach evidence") +
                            " · " +
                            update.note
                          }
                          onClick={() => openEvidence(update.id)}
                        >
                          <PiPlus />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </>
  );
}
