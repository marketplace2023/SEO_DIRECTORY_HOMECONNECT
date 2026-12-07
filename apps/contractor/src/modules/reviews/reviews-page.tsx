import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiClock,
  PiDownload,
  PiEye,
  PiFunnel,
  PiShareNetwork,
  PiStar,
  PiChatCircle,
  PiUserCircle,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { copy } from "@/components/ecosystem/primitives";
import type { MarketingPeriod } from "@/domain/marketing";
import {
  reviewCriteria,
  type ContractorReputation,
  type ContractorReview,
} from "@/domain/reputation";
import { useStore } from "@/domain/store";
import { normalize, type Language } from "@/domain/types";
import { isUsProfessional } from "@/domain/us-area";
import { downloadDocument, downloadPdf } from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";
import { portalHref } from "@/lib/portals";
import { useContractorLeads } from "../operations/use-contractor-leads";
import "../projects/projects-page.css";
import "./reviews-page.css";

const base = "#/workspace/contractor";
const ratings = [5, 4, 3, 2, 1];
const average = (values: number[]) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : null;

function Panel({
  title,
  icon,
  children,
  action,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="cp-panel rr-panel">
      <h2>
        {icon}
        {title}
        {action}
      </h2>
      <div className="cp-pad cp-flow">{children}</div>
    </section>
  );
}
function Stars({ rating }: { rating: number }) {
  return (
    <span className="rr-stars" aria-label={rating + "/5"}>
      <span aria-hidden="true">
        {"★".repeat(rating)}
        {"☆".repeat(5 - rating)}
      </span>{" "}
      <b>{rating.toFixed(1)}</b>
    </span>
  );
}

export function ReviewsPage({ language }: { language: Language }) {
  const t = copy(language);
  const { user } = useAuth();
  const { state, professionalId, send } = useStore();
  const allowed = Boolean(
    user?.professionalId && user.professionalId === professionalId,
  );
  const { data: leads } = useContractorLeads(professionalId);
  const person = state.professionals.find(
    (entry) => entry.id === professionalId,
  );
  const [data, setData] = useState<ContractorReputation>();
  const [stats, setStats] = useState<MarketingPeriod>();
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState("");
  const [score, setScore] = useState("");
  const [project, setProject] = useState("");
  const [period, setPeriod] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("recent");
  const [detail, setDetail] = useState("");
  const [editing, setEditing] = useState("");
  const [removing, setRemoving] = useState("");
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [share, setShare] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const date = (value: string, time = false) =>
    new Intl.DateTimeFormat(language, {
      dateStyle: "medium",
      ...(time ? { timeStyle: "short" } : {}),
    }).format(new Date(value));
  useEffect(() => {
    if (!allowed) return;
    let live = true;
    setLoadError("");
    apiRequest<ContractorReputation>("/api/reviews/manage")
      .then((value) => {
        if (live) setData(value);
      })
      .catch((cause: Error) => {
        if (live) setLoadError(cause.message);
      });
    apiRequest<MarketingPeriod>(
      "/api/local-seo/analytics?" +
        new URLSearchParams({ professional: professionalId, days: "30" }),
    )
      .then((value) => {
        if (live) setStats(value);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [allowed, professionalId, retry]);
  if (!allowed)
    return (
      <p>
        {t(
          "Selecciona el perfil vinculado a tu cuenta para gestionar sus reseñas.",
          "Choose the profile linked to your account to manage reviews.",
        )}
      </p>
    );

  const reviews = data?.reviews ?? [];
  const projects = state.projects.filter(
    (entry) => entry.professionalId === professionalId,
  );
  const projectFor = (id: string) => projects.find((entry) => entry.id === id);
  const projectTitle = (id: string) =>
    projectFor(id)?.title || t("Proyecto registrado", "Recorded project");
  function customerName(id: string) {
    const request = state.requests.find(
      (entry) => entry.id === projectFor(id)?.requestId,
    );
    if (!request) return t("Cliente verificado", "Verified customer");
    return (
      leads?.contacts.find((contact) => contact.ownerId === request.ownerId)
        ?.name ||
      leads?.owners[request.id] ||
      request.guestContact?.name ||
      (request.ownerId === "demo-owner"
        ? "Carolina Mendoza"
        : t("Cliente verificado", "Verified customer"))
    );
  }
  const start = new Date();
  if (period) start.setDate(start.getDate() - Number(period));
  const filtered = reviews
    .filter(
      (review) =>
        (!score || review.rating === Number(score)) &&
        (!project || review.projectId === project) &&
        (!period || Date.parse(review.createdAt) >= start.getTime()) &&
        (!status ||
          (status === "featured"
            ? review.featured
            : Boolean(review.reply) === (status === "answered"))) &&
        normalize(
          [
            customerName(review.projectId),
            projectTitle(review.projectId),
            review.text,
            review.reply,
          ].join(" "),
        ).includes(normalize(query.trim())),
    )
    .sort((a, b) =>
      sort === "oldest"
        ? a.createdAt.localeCompare(b.createdAt)
        : sort === "high"
          ? b.rating - a.rating || b.createdAt.localeCompare(a.createdAt)
          : sort === "low"
            ? a.rating - b.rating || b.createdAt.localeCompare(a.createdAt)
            : b.createdAt.localeCompare(a.createdAt),
    );
  const rating = average(reviews.map((review) => review.rating));
  const answered = reviews.filter((review) => review.reply);
  const replyHours = average(
    answered.flatMap((review) =>
      review.repliedAt &&
      Date.parse(review.repliedAt) >= Date.parse(review.createdAt)
        ? [
            (Date.parse(review.repliedAt) - Date.parse(review.createdAt)) /
              3600000,
          ]
        : [],
    ),
  );
  const percent = (part: number) =>
    reviews.length ? Math.round((100 * part) / reviews.length) + "%" : "—";
  const metrics = [
    [
      PiStar,
      t("Calificación promedio", "Average rating"),
      rating === null ? "—" : number.format(rating) + "/5",
    ],
    [
      PiChatCircle,
      t("Reseñas totales", "Total reviews"),
      data ? String(reviews.length) : "—",
    ],
    [
      PiCheckCircle,
      t("Tasa de respuesta", "Reply rate"),
      percent(answered.length),
    ],
    [
      PiClock,
      t("Tiempo medio de respuesta", "Average response time"),
      replyHours === null
        ? "—"
        : replyHours < 1
          ? number.format(Math.round(replyHours * 60)) + " min"
          : replyHours < 24
            ? number.format(replyHours) + " h"
            : number.format(replyHours / 24) + " d",
    ],
    [
      PiCheckCircle,
      t("Reseñas verificadas", "Verified reviews"),
      percent(reviews.filter((review) => review.verifiedInteraction).length),
    ],
  ] as const;
  const months = Array.from({ length: 6 }, (_, index) => {
    const current = new Date();
    const month = new Date(
      current.getFullYear(),
      current.getMonth() - 5 + index,
      1,
    );
    const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    const observed = reviews.filter(
      (review) =>
        Date.parse(review.createdAt) >= +month &&
        Date.parse(review.createdAt) < +next,
    );
    return {
      key: month.toISOString(),
      title: month.toLocaleDateString(language, { month: "short" }),
      score: average(observed.map((review) => review.rating)),
    };
  });
  const traffic = stats?.points.reduce(
    (totals, point) => ({
      views: totals.views + (point.views ?? 0),
      clicks: totals.clicks + (point.contacts ?? 0),
      requests: totals.requests + point.requests,
    }),
    { views: 0, clicks: 0, requests: 0 },
  );
  const publicHref =
    person && person.publication === "published" && isUsProfessional(person)
      ? portalHref(
          "web",
          "/professionals/" + encodeURIComponent(professionalId),
        )
      : "";
  const invitations = data?.invitations ?? [];
  const eligible = invitations.filter((entry) => !entry.sentAt);

  async function changeReview(
    id: string,
    body: Record<string, unknown>,
    message: string,
  ) {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      const { review } = await apiRequest<{ review: ContractorReview }>(
        "/api/reviews/reply",
        { id, ...body },
      );
      setData(
        (old) =>
          old && {
            ...old,
            reviews: old.reviews.map((item) =>
              item.id === id ? review : item,
            ),
          },
      );
      setEditing("");
      setRemoving("");
      setFeedback({ error: false, text: message });
    } catch (cause) {
      setFeedback({ error: true, text: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }
  function sendInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const projectId = String(new FormData(event.currentTarget).get("project"));
    if (!eligible.some((entry) => entry.projectId === projectId)) return;
    setBusy(true);
    setFeedback(undefined);
    send(
      { type: "reviewInvite", projectId, language },
      (result) =>
        void result
          .then((stateAfter) => {
            const sent = stateAfter.messages.find(
              (message) => message.reviewProjectId === projectId,
            );
            setData(
              (old) =>
                old && {
                  ...old,
                  invitations: old.invitations.map((entry) =>
                    entry.projectId === projectId
                      ? {
                          ...entry,
                          sentAt: sent?.createdAt ?? new Date().toISOString(),
                        }
                      : entry,
                  ),
                },
            );
            setFeedback({
              error: false,
              text: t(
                "Invitación enviada al cliente por Mensajes.",
                "Invitation sent to the customer in Messages.",
              ),
            });
          })
          .catch(() => {
            setRetry((value) => value + 1);
            setFeedback({
              error: true,
              text: t(
                "No se pudo enviar. Comprueba si el proyecto sigue disponible para solicitar una reseña.",
                "Could not send. Check whether the project remains eligible.",
              ),
            });
          })
          .finally(() => setBusy(false)),
    );
  }
  async function shareProfile() {
    if (!publicHref) return;
    setShare(true);
    setFeedback(undefined);
    try {
      await navigator.clipboard.writeText(publicHref);
      setFeedback({ error: false, text: t("Enlace copiado.", "Link copied.") });
    } catch {
      setFeedback({
        error: false,
        text: t(
          "Selecciona el enlace para copiarlo.",
          "Select the link to copy it.",
        ),
      });
    }
  }
  async function exportReviews(format: "pdf" | "csv") {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    const rows = filtered.map((review) => [
      date(review.createdAt),
      customerName(review.projectId),
      projectTitle(review.projectId),
      review.rating,
      review.text,
      review.reply ?? "",
      review.replyUpdatedAt ? date(review.replyUpdatedAt, true) : "",
    ]);
    try {
      if (format === "pdf") {
        await downloadPdf(
          "home-connect-resenas",
          t("Reporte de reseñas", "Reviews report"),
          rows.flatMap(([stamp, customer, title, rating, text, reply]) => [
            `${stamp} · ${customer} · ${title} · ${rating}/5`,
            String(text),
            ...(reply ? [t("Respuesta", "Reply") + " · " + reply] : []),
          ]),
        );
      } else {
        const { default: Papa } = await import("papaparse");
        const header = [
          t("Fecha", "Date"),
          t("Cliente", "Customer"),
          t("Proyecto", "Project"),
          t("Calificación", "Rating"),
          t("Reseña", "Review"),
          t("Respuesta", "Reply"),
          t("Última respuesta", "Last reply"),
        ];
        downloadDocument(
          new Blob(
            [
              "\uFEFF",
              Papa.unparse([header, ...rows], { escapeFormulae: true }),
            ],
            { type: "text/csv;charset=utf-8" },
          ),
          "home-connect-resenas.csv",
        );
      }
    } catch (cause) {
      setFeedback({ error: true, text: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cp-page rr-page">
      <header className="cp-title">
        <PiStar aria-hidden="true" />
        <h1>{t("Reseñas", "Reviews")}</h1>
      </header>
      {feedback && (
        <p className="rr-feedback" role={feedback.error ? "alert" : "status"}>
          {feedback.text}
        </p>
      )}
      {loadError && (
        <p role="alert">
          {loadError}{" "}
          <button className="cp-button" onClick={() => setRetry(retry + 1)}>
            {t("Reintentar", "Retry")}
          </button>
        </p>
      )}
      <div className="cp-metrics rr-metrics">
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>
              <strong>{value}</strong>
              {label}
            </span>
          </div>
        ))}
      </div>
      <div className="rr-grid">
        <Panel
          title={t("Mis reseñas", "My reviews") + ` (${filtered.length})`}
          icon={<PiChatCircle aria-hidden="true" />}
          action={
            <label className="rr-sort">
              <span>{t("Ordenar por", "Sort by")}</span>
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value)}
              >
                <option value="recent">
                  {t("Más recientes", "Most recent")}
                </option>
                <option value="oldest">{t("Más antiguas", "Oldest")}</option>
                <option value="high">
                  {t("Mayor calificación", "Highest rated")}
                </option>
                <option value="low">
                  {t("Menor calificación", "Lowest rated")}
                </option>
              </select>
            </label>
          }
        >
          {!data && !loadError && (
            <p role="status">{t("Cargando reseñas…", "Loading reviews…")}</p>
          )}
          {data && !filtered.length && (
            <p>
              {reviews.length
                ? t(
                    "No hay reseñas para estos filtros.",
                    "No reviews match these filters.",
                  )
                : t(
                    "Aún no tienes reseñas publicadas.",
                    "You have no published reviews yet.",
                  )}
            </p>
          )}
          {filtered.map((review) => {
            const name = customerName(review.projectId);
            const expanded = detail === review.id;
            return (
              <article key={review.id} className="rr-review">
                <header>
                  <span className="rr-avatar" aria-hidden="true">
                    {name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join("")}
                  </span>
                  <div>
                    <strong>{name}</strong>
                    <Stars rating={review.rating} />
                  </div>
                  <div>
                    <a
                      href={
                        base +
                        "/projects/" +
                        encodeURIComponent(review.projectId)
                      }
                      className="cp-link"
                    >
                      {projectTitle(review.projectId)}
                    </a>
                    <time dateTime={review.createdAt}>
                      {date(review.createdAt)}
                    </time>
                  </div>
                  <div className="rr-badges">
                    {review.verifiedInteraction && (
                      <span data-phase="completed" className="cp-badge">
                        {t("Verificada", "Verified")}
                      </span>
                    )}
                    <span
                      className="cp-badge"
                      data-phase={review.reply ? "completed" : "paused"}
                    >
                      {review.reply
                        ? t("Respondida", "Answered")
                        : t("Pendiente", "Pending")}
                    </span>
                    {review.featured && (
                      <span className="cp-badge" data-phase="progress">
                        {t("Destacada", "Featured")}
                      </span>
                    )}
                  </div>
                </header>
                <p className="rr-text">{review.text}</p>
                <div className="cp-actions">
                  <button
                    className="cp-button"
                    aria-expanded={expanded}
                    onClick={() => setDetail(expanded ? "" : review.id)}
                  >
                    {expanded
                      ? t("Cerrar detalle", "Close details")
                      : t("Ver detalle", "View details")}
                  </button>
                  {!review.reply && editing !== review.id && (
                    <button
                      className="cp-button cp-primary"
                      onClick={() => setEditing(review.id)}
                      disabled={busy}
                    >
                      {t("Responder", "Reply")}
                    </button>
                  )}
                </div>
                {expanded && (
                  <div className="cp-flow rr-detail">
                    <dl className="cp-facts">
                      {reviewCriteria.flatMap(([key, es, en]) =>
                        review.aspects?.[key] === undefined
                          ? []
                          : [
                              <div key={key}>
                                <dt>{t(es, en)}</dt>
                                <dd>{review.aspects[key]}/5</dd>
                              </div>,
                            ],
                      )}
                    </dl>
                    <button
                      className="cp-button"
                      disabled={busy}
                      onClick={() =>
                        void changeReview(
                          review.id,
                          { action: "feature", featured: !review.featured },
                          review.featured
                            ? t(
                                "Reseña retirada de destacadas.",
                                "Review unfeatured.",
                              )
                            : t("Reseña destacada.", "Review featured."),
                        )
                      }
                    >
                      {review.featured
                        ? t("Quitar destacada", "Unfeature review")
                        : t("Destacar reseña", "Feature review")}
                    </button>
                    {Boolean(review.replyHistory?.length) && (
                      <details>
                        <summary>
                          {t("Historial de respuestas", "Reply history")} (
                          {review.replyHistory?.length})
                        </summary>
                        <ul>
                          {review.replyHistory?.map((item, index) => (
                            <li key={item.at + index}>
                              <time>{date(item.at, true)}</time> ·{" "}
                              {item.action === "delete"
                                ? t("Eliminada", "Deleted")
                                : t("Guardada", "Saved")}
                              <p>{item.text}</p>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                )}
                {review.reply && (
                  <div className="rr-reply cp-flow">
                    <header>
                      <b>{t("Tu respuesta", "Your reply")}</b>
                      {review.replyUpdatedAt && (
                        <time>{date(review.replyUpdatedAt, true)}</time>
                      )}
                    </header>
                    <p className="rr-text">{review.reply}</p>
                    <div className="cp-actions">
                      <button
                        className="cp-button"
                        disabled={busy}
                        onClick={() => {
                          setEditing(review.id);
                          setRemoving("");
                        }}
                      >
                        {t("Editar respuesta", "Edit reply")}
                      </button>
                      <button
                        className="cp-button"
                        disabled={busy}
                        onClick={() => {
                          setRemoving(review.id);
                          setEditing("");
                        }}
                      >
                        {t("Eliminar respuesta", "Delete reply")}
                      </button>
                    </div>
                    {removing === review.id && (
                      <div className="cp-actions">
                        <p>
                          {t(
                            "¿Eliminar tu respuesta de la ficha pública?",
                            "Remove your reply from the public listing?",
                          )}
                        </p>
                        <button
                          className="cp-button cp-primary"
                          disabled={busy}
                          onClick={() =>
                            void changeReview(
                              review.id,
                              { action: "delete" },
                              t("Respuesta eliminada.", "Reply deleted."),
                            )
                          }
                        >
                          {t("Confirmar eliminación", "Confirm deletion")}
                        </button>
                        <button
                          className="cp-button"
                          onClick={() => setRemoving("")}
                        >
                          {t("Cancelar", "Cancel")}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {editing === review.id && (
                  <form
                    className="cp-flow cp-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const reply = String(
                        new FormData(event.currentTarget).get("reply") ?? "",
                      ).trim();
                      if (reply.length < 5) {
                        setFeedback({
                          error: true,
                          text: t(
                            "Escribe una respuesta de al menos cinco caracteres.",
                            "Write a reply of at least five characters.",
                          ),
                        });
                        return;
                      }
                      void changeReview(
                        review.id,
                        { action: "reply", reply },
                        t("Respuesta guardada.", "Reply saved."),
                      );
                    }}
                  >
                    <label>
                      {t("Respuesta pública", "Public reply")}
                      <textarea
                        name="reply"
                        required
                        minLength={5}
                        maxLength={1500}
                        rows={3}
                        autoFocus
                        defaultValue={review.reply}
                      />
                    </label>
                    <div className="cp-actions">
                      <button className="cp-button cp-primary" disabled={busy}>
                        {t("Guardar respuesta", "Save reply")}
                      </button>
                      <button
                        type="button"
                        className="cp-button"
                        onClick={() => setEditing("")}
                      >
                        {t("Cancelar", "Cancel")}
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })}
        </Panel>
        <Panel
          title={t("Análisis de reputación", "Reputation analysis")}
          icon={<PiChartBar aria-hidden="true" />}
        >
          <h3>{t("Distribución por estrellas", "Rating distribution")}</h3>
          <ul className="rr-bars">
            {ratings.map((value) => {
              const count = reviews.filter(
                (review) => review.rating === value,
              ).length;
              return (
                <li key={value}>
                  <b>{value} ★</b>
                  <progress
                    value={count}
                    max={reviews.length || 1}
                    aria-label={value + " " + t("estrellas", "stars")}
                  />
                  <span>
                    {reviews.length ? percent(count) : "0%"} ({count})
                  </span>
                </li>
              );
            })}
          </ul>
          <h3>{t("Evaluación por criterio", "Rating by criterion")}</h3>
          <dl className="cp-facts">
            {reviewCriteria.map(([key, es, en]) => {
              const values = reviews.flatMap((review) =>
                review.aspects?.[key] === undefined
                  ? []
                  : [review.aspects[key]],
              );
              const mean = average(values);
              return (
                <div key={key}>
                  <dt>{t(es, en)}</dt>
                  <dd>{mean === null ? "—" : number.format(mean) + "/5"}</dd>
                </div>
              );
            })}
          </dl>
          <h3>{t("Tendencia mensual", "Monthly trend")}</h3>
          <div className="rr-months">
            {months.map((month) => (
              <div
                key={month.key}
                aria-label={
                  month.title +
                  " · " +
                  (month.score === null
                    ? t("Sin reseñas", "No reviews")
                    : number.format(month.score) + "/5")
                }
              >
                <b>{month.score === null ? "—" : number.format(month.score)}</b>
                <div>
                  <i style={{ height: ((month.score ?? 0) / 5) * 100 + "%" }} />
                </div>
                <small>{month.title}</small>
              </div>
            ))}
          </div>
        </Panel>
        <aside className="cp-flow rr-side">
          <Panel
            title={t("Filtros y acciones", "Filters and actions")}
            icon={<PiFunnel aria-hidden="true" />}
          >
            <div className="rr-filters">
              <label>
                {t("Buscar reseña", "Search reviews")}
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <label>
                {t("Calificación", "Rating")}
                <select
                  value={score}
                  onChange={(event) => setScore(event.target.value)}
                >
                  <option value="">{t("Todas", "All")}</option>
                  {ratings.map((value) => (
                    <option key={value} value={value}>
                      {value}/5
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Proyecto", "Project")}
                <select
                  value={project}
                  onChange={(event) => setProject(event.target.value)}
                >
                  <option value="">{t("Todos", "All")}</option>
                  {projects.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("Fecha", "Date")}
                <select
                  value={period}
                  onChange={(event) => setPeriod(event.target.value)}
                >
                  <option value="">{t("Todas las fechas", "All dates")}</option>
                  <option value="30">
                    {t("Últimos 30 días", "Last 30 days")}
                  </option>
                  <option value="180">
                    {t("Últimos 6 meses", "Last 6 months")}
                  </option>
                  <option value="365">{t("Último año", "Last year")}</option>
                </select>
              </label>
              <label>
                {t("Estado", "Status")}
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="">{t("Todos", "All")}</option>
                  <option value="answered">
                    {t("Respondidas", "Answered")}
                  </option>
                  <option value="pending">{t("Pendientes", "Pending")}</option>
                  <option value="featured">
                    {t("Destacadas", "Featured")}
                  </option>
                </select>
              </label>
            </div>
            <div className="cp-actions rr-quick">
              <button
                type="button"
                className="cp-button cp-primary"
                aria-expanded={inviting}
                disabled={!data}
                onClick={() => setInviting(!inviting)}
              >
                {t("Solicitar reseña", "Request review")}
              </button>
              <button
                className="cp-button"
                disabled={!publicHref}
                onClick={() => void shareProfile()}
              >
                <PiShareNetwork aria-hidden="true" />{" "}
                {t("Compartir perfil", "Share profile")}
              </button>
              {publicHref && (
                <a
                  className="cp-button"
                  href={publicHref}
                  target="_blank"
                  rel="noreferrer"
                >
                  <PiUserCircle aria-hidden="true" />{" "}
                  {t("Ver perfil público", "View public profile")}
                </a>
              )}
              <button
                className="cp-button"
                disabled={!filtered.length || busy}
                onClick={() => void exportReviews("pdf")}
              >
                <PiDownload aria-hidden="true" /> PDF
              </button>
              <button
                className="cp-button"
                disabled={!filtered.length || busy}
                onClick={() => void exportReviews("csv")}
              >
                <PiDownload aria-hidden="true" /> CSV
              </button>
            </div>
            {share && publicHref && (
              <label>
                {t("Enlace público", "Public link")}
                <input
                  readOnly
                  value={publicHref}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
            )}
            {inviting && (
              <div className="cp-flow">
                {eligible.length ? (
                  <form className="cp-flow cp-form" onSubmit={sendInvite}>
                    <label>
                      {t("Proyecto finalizado", "Completed project")}
                      <select name="project" defaultValue="" required>
                        <option value="">{t("Seleccionar", "Select")}</option>
                        {eligible.map((entry) => (
                          <option value={entry.projectId} key={entry.projectId}>
                            {entry.title} · {customerName(entry.projectId)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="cp-button cp-primary" disabled={busy}>
                      {t("Enviar por Mensajes", "Send in Messages")}
                    </button>
                  </form>
                ) : (
                  <p>
                    {t(
                      "No hay proyectos finalizados disponibles para invitar.",
                      "There are no completed projects eligible for an invitation.",
                    )}
                  </p>
                )}
                {invitations
                  .filter((entry) => entry.sentAt)
                  .map((entry) => (
                    <small key={entry.projectId}>
                      {entry.title} · {t("Enviada", "Sent")}{" "}
                      {date(entry.sentAt!)}
                    </small>
                  ))}
              </div>
            )}
          </Panel>
          <Panel
            title={t("Actividad del negocio", "Business activity")}
            icon={<PiEye aria-hidden="true" />}
          >
            <small>
              {t(
                "Perfil público · últimos 30 días",
                "Public profile · last 30 days",
              )}
            </small>
            <dl className="cp-facts">
              {[
                [t("Visitas al perfil", "Profile visits"), traffic?.views],
                [t("Clics en contacto", "Contact clicks"), traffic?.clicks],
                [
                  t("Solicitudes recibidas", "Requests received"),
                  traffic?.requests,
                ],
                [
                  t(
                    "Solicitudes por cada 100 visitas",
                    "Requests per 100 visits",
                  ),
                  traffic?.views
                    ? (traffic.requests / traffic.views) * 100
                    : undefined,
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {typeof value === "number" ? number.format(value) : "—"}
                  </dd>
                </div>
              ))}
            </dl>
            <a className="cp-link" href={base + "/local-seo"}>
              {t("Abrir Marketing / SEO local", "Open Marketing / Local SEO")}
            </a>
          </Panel>
        </aside>
      </div>
    </section>
  );
}
