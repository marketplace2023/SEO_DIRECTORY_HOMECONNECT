import { useEffect, useState, type FormEvent } from "react";
import {
  PiStar,
  PiUsers,
  PiChartBar,
  PiChatText,
  PiCaretRight,
  PiCheckCircle,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import { useAuth } from "@/auth/auth-provider";
import type { Language } from "@/domain/types";
import { reviewCriteria, type ReviewScores } from "@/domain/reputation";
import { apiRequest } from "@/lib/http";
import { copy } from "./primitives";
import "./owner-approvals.css";
import "./owner-reviews.css";
type Scores = ReviewScores;
type Review = {
  id: string;
  projectId: string;
  professionalId: string;
  rating: number;
  text: string;
  createdAt: string;
  status: "pending" | "published" | "rejected";
  reply?: string;
  aspects?: Scores;
  moderationNote?: string;
};
export function OwnerReviews({ language }: { language: Language }) {
  const { state } = useStore(),
    { user } = useAuth(),
    t = copy(language);
  const [reviews, setReviews] = useState<Review[]>([]),
    [loaded, setLoaded] = useState(false),
    [refresh, setRefresh] = useState(0),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [scope, setScope] = useState(""),
    [rating, setRating] = useState(""),
    [tab, setTab] = useState("mine"),
    [pick, setPick] = useState(""),
    [mode, setMode] = useState<"edit" | "delete" | null>(null);
  useEffect(() => {
    let live = true;
    apiRequest<{ reviews: Review[] }>("/api/reviews/mine")
      .then((r) => {
        if (live) {
          setReviews(r.reviews);
          setLoaded(true);
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  const projects = state.projects.filter((p) => !scope || p.id === scope),
    finished = projects.filter((p) => p.status === "completed");
  const mine = reviews.filter((r) => !scope || scope === r.projectId),
    rated = mine.filter((r) => !rating || r.rating === Number(rating)),
    replies = rated.filter((r) => r.reply),
    pending = finished.filter((p) => !mine.some((r) => r.projectId === p.id));
  const rows =
    tab === "pending"
      ? pending.map((p) => ({
          id: p.id,
          pid: p.professionalId,
          review: undefined as Review | undefined,
        }))
      : (tab === "mine" ? rated : replies).map((review) => ({
          id: review.projectId,
          pid: review.professionalId,
          review,
        }));
  const row = rows.find((r) => r.id === pick) ?? rows[0],
    r = row?.review,
    project = projects.find((p) => p.id === row?.id),
    person = state.professionals.find((p) => p.id === row?.pid);
  const aspects = reviewCriteria.map(
    ([key, es, en]) => [key, t(es, en)] as const,
  );
  const status = (v: Review["status"]) =>
    v === "published"
      ? t("Publicada", "Published")
      : v === "rejected"
        ? t("Rechazada", "Rejected")
        : t("En moderación", "In moderation");
  function reset() {
    setMode(null);
    setNotice("");
    setError("");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!row || busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (mode === "delete" && r) {
        await apiRequest("/api/reviews/mine", { action: "delete", id: r.id });
        setReviews((list) => list.filter((x) => x.id !== r.id));
        setNotice(t("Reseña eliminada.", "Review deleted."));
      } else {
        const body = {
          rating: Number(data.get("rating")),
          text: String(data.get("text")),
          aspects: Object.fromEntries(
            aspects.flatMap(([key]) =>
              data.get(key) ? [[key, Number(data.get(key))]] : [],
            ),
          ),
        };
        if (r)
          await apiRequest("/api/reviews/mine", {
            action: "edit",
            id: r.id,
            ...body,
          });
        else {
          await apiRequest("/api/projects/confirm", { projectId: row.id });
          await apiRequest("/api/reviews", { projectId: row.id, ...body });
        }
        setReviews(
          (await apiRequest<{ reviews: Review[] }>("/api/reviews/mine"))
            .reviews,
        );
        setPick(row.id);
        setRating("");
        setTab("mine");
        setNotice(
          t("Reseña enviada a moderación.", "Review sent for moderation."),
        );
      }
      setMode(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function share() {
    if (!r || r.status !== "published") return;
    try {
      await navigator.clipboard.writeText(
        [
          person?.name,
          r.rating + "/5",
          r.text,
          location.origin +
            location.pathname +
            "#/professionals/" +
            encodeURIComponent(r.professionalId),
        ].join("\n"),
      );
      setNotice(
        t(
          "Reseña y enlace al perfil copiados.",
          "Review and profile link copied.",
        ),
      );
    } catch {
      setError(t("No se pudo copiar la reseña.", "Could not copy review."));
    }
  }
  const metrics = [
    [PiChatText, t("Mis reseñas", "My reviews"), mine.length],
    [
      PiUsers,
      t("Contratistas reseñados", "Contractors reviewed"),
      new Set(mine.map((x) => x.professionalId)).size,
    ],
    [
      PiStar,
      t("Calificación promedio", "Average rating"),
      mine.length
        ? (mine.reduce((a, x) => a + x.rating, 0) / mine.length).toFixed(1)
        : "—",
    ],
    [
      PiChartBar,
      t("Proyectos finalizados calificados", "Completed projects reviewed"),
      finished.length
        ? Math.round(
            (100 * (finished.length - pending.length)) / finished.length,
          ) + "%"
        : "—",
    ],
  ] as const;
  return (
    <section className="owner-approvals owner-reviews">
      <h2 className="rv-bar">
        <PiStar />
        {t("Reseñas", "Reviews")}
      </h2>
      <header className="ap-head">
        <p>
          {t(
            "Consulta y califica el trabajo de los contratistas de tus proyectos.",
            "Review and rate the work of your project contractors.",
          )}
        </p>
        <div className="ap-metrics">
          {metrics.map(([Icon, label, value]) => (
            <div key={label}>
              <Icon />
              <span>
                <b>{loaded ? value : "—"}</b>
                {label}
              </span>
            </div>
          ))}
        </div>
      </header>
      <div className="rv-tools">
        <div className="ap-tabs">
          {(
            [
              ["mine", t("Mis reseñas", "My reviews"), rated.length],
              [
                "replies",
                t("Respuestas recibidas", "Replies received"),
                replies.length,
              ],
              ["pending", t("Pendientes", "Pending"), pending.length],
            ] as const
          ).map(([id, label, n]) => (
            <button
              disabled={busy}
              key={id}
              aria-pressed={tab === id}
              onClick={() => {
                reset();
                setTab(id);
              }}
            >
              {label} ({loaded ? n : "—"})
            </button>
          ))}
        </div>
        <select
          disabled={busy}
          aria-label={t("Proyecto", "Project")}
          value={scope}
          onChange={(e) => {
            reset();
            setScope(e.target.value);
          }}
        >
          <option value="">{t("Todos mis proyectos", "All projects")}</option>
          {state.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        {tab !== "pending" && (
          <select
            disabled={busy}
            aria-label={t("Calificación", "Rating")}
            value={rating}
            onChange={(e) => {
              reset();
              setRating(e.target.value);
            }}
          >
            <option value="">
              {t("Todas las calificaciones", "All ratings")}
            </option>
            {[5, 4, 3, 2, 1].map((v) => (
              <option key={v} value={v}>
                {v} ★
              </option>
            ))}
          </select>
        )}
      </div>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            onClick={() => {
              setError("");
              setRefresh((v) => v + 1);
            }}
          >
            {t("Actualizar", "Refresh")}
          </button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="ap-grid">
        <aside>
          {loaded &&
            rows.map((item) => {
              const pro = state.professionals.find((p) => p.id === item.pid);
              return (
                <button
                  disabled={busy}
                  className="ap-record"
                  key={item.id}
                  aria-pressed={row?.id === item.id}
                  onClick={() => {
                    reset();
                    setPick(item.id);
                  }}
                >
                  {pro && <img alt="" src={pro.img} />}
                  <span>
                    <strong>{pro?.name}</strong>
                    <small>
                      {projects.find((p) => p.id === item.id)?.title}
                    </small>
                    {item.review && (
                      <small className="rv-stars">
                        {"★".repeat(item.review.rating)} · {item.review.rating}
                        /5
                      </small>
                    )}
                  </span>
                  <PiCaretRight />
                </button>
              );
            })}
          {(!loaded || !rows.length) && (
            <p>
              {!loaded
                ? t("Cargando reseñas…", "Loading reviews…")
                : tab === "pending"
                  ? t(
                      "No hay proyectos finalizados pendientes de calificar.",
                      "No completed projects awaiting a review.",
                    )
                  : tab === "replies"
                    ? t(
                        "Aún no hay respuestas para esta selección.",
                        "No replies for this selection yet.",
                      )
                    : t(
                        "Sin reseñas para esta selección.",
                        "No reviews for this selection.",
                      )}
            </p>
          )}
          {loaded && tab === "mine" && !rows.length && pending.length > 0 && (
            <button
              className="rv-link"
              onClick={() => {
                reset();
                setTab("pending");
              }}
            >
              {t("Calificar un proyecto", "Rate a project")} →
            </button>
          )}
        </aside>
        <section className="ap-detail">
          <h3>{t("Detalle de la reseña", "Review details")}</h3>
          {loaded && row ? (
            <>
              <header>
                {person && <img src={person.img} alt="" />}
                <div>
                  <h4>{person?.name}</h4>
                  {person?.credentials.some((c) => c.status === "verified") && (
                    <small>
                      <PiCheckCircle />
                      {t("Credencial verificada", "Verified credential")}
                    </small>
                  )}
                  <strong>{project?.title}</strong>
                </div>
              </header>
              {mode ? (
                <form key={row.id + mode} className="rv-form" onSubmit={save}>
                  {mode === "delete" ? (
                    <p>
                      {t(
                        "¿Eliminar definitivamente tu reseña de este proyecto?",
                        "Permanently delete your review for this project?",
                      )}
                    </p>
                  ) : (
                    <>
                      <div className="rv-scores">
                        {(
                          [
                            [
                              "rating",
                              t("Calificación general", "Overall rating"),
                            ],
                            ...aspects,
                          ] as const
                        ).map(([k, label]) => (
                          <label key={k}>
                            {label}
                            <select
                              name={k}
                              required={
                                k === "rating" ||
                                k === "quality" ||
                                k === "timing" ||
                                k === "communication"
                              }
                              defaultValue={
                                k === "rating"
                                  ? (r?.rating ?? "")
                                  : (r?.aspects?.[k] ?? "")
                              }
                            >
                              <option value="">
                                {t("Seleccionar", "Select")}
                              </option>
                              {[5, 4, 3, 2, 1].map((n) => (
                                <option key={n}>{n}</option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                      <label>
                        {t("Comentario", "Comment")}
                        <textarea
                          name="text"
                          required
                          minLength={20}
                          maxLength={2000}
                          defaultValue={r?.text}
                          placeholder={t(
                            "Describe tu experiencia (mínimo 20 caracteres).",
                            "Describe your experience (at least 20 characters).",
                          )}
                        />
                      </label>
                      {!r && (
                        <label>
                          <input type="checkbox" required />{" "}
                          {t(
                            "Confirmo que recibí el trabajo de este proyecto.",
                            "I confirm delivery of this project.",
                          )}
                        </label>
                      )}
                    </>
                  )}
                  <div className="ap-actions">
                    <button disabled={busy}>
                      {mode === "delete"
                        ? t("Confirmar eliminación", "Confirm deletion")
                        : t("Enviar a moderación", "Submit for moderation")}
                    </button>
                    <button type="button" disabled={busy} onClick={reset}>
                      {t("Cancelar", "Cancel")}
                    </button>
                  </div>
                </form>
              ) : r ? (
                <>
                  <dl>
                    <dt>{t("Calificación", "Rating")}</dt>
                    <dd className="rv-stars">
                      {"★".repeat(r.rating)} · {r.rating}/5
                    </dd>
                    <dt>{t("Fecha", "Date")}</dt>
                    <dd>
                      {new Date(r.createdAt).toLocaleDateString(language)}
                    </dd>
                    <dt>{t("Estado", "Status")}</dt>
                    <dd>{status(r.status)}</dd>
                    {r.aspects &&
                      aspects
                        .filter(([key]) => r.aspects?.[key] !== undefined)
                        .map(([key, label]) => (
                          <div className="rv-aspect" key={key}>
                            <dt>{label}</dt>
                            <dd className="rv-stars">
                              {"★".repeat(r.aspects?.[key] ?? 0)} ·{" "}
                              {r.aspects?.[key]}/5
                            </dd>
                          </div>
                        ))}
                  </dl>
                  <blockquote>{r.text}</blockquote>
                  {r.reply && (
                    <p>
                      <b>
                        {t("Respuesta del contratista", "Contractor reply")}
                      </b>{" "}
                      · {r.reply}
                    </p>
                  )}
                  {r.status === "rejected" && r.moderationNote && (
                    <p>{r.moderationNote}</p>
                  )}
                  <div className="ap-actions">
                    <button
                      onClick={() => {
                        reset();
                        setMode("edit");
                      }}
                    >
                      {t("Editar reseña", "Edit review")}
                    </button>
                    <button
                      onClick={() => {
                        reset();
                        setMode("delete");
                      }}
                    >
                      {t("Eliminar", "Delete")}
                    </button>
                    {r.status === "published" && (
                      <button onClick={() => void share()}>
                        {t("Compartir", "Share")}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <button
                  className="rv-link"
                  disabled={!user?.emailVerified}
                  onClick={() => {
                    reset();
                    setMode("edit");
                  }}
                >
                  {user?.emailVerified
                    ? t("Escribir reseña", "Write review")
                    : t(
                        "Verifica tu correo para reseñar",
                        "Verify your email to review",
                      )}
                </button>
              )}
            </>
          ) : (
            <p>
              {t(
                "Selecciona una reseña o un proyecto pendiente para ver su detalle.",
                "Choose a review or a project awaiting feedback to see details.",
              )}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
