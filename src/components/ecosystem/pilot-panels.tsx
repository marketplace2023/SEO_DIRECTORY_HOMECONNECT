import { useEffect, useRef, useState, type FormEvent } from "react";
import { Panel, Field, copy } from "./primitives";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/http";
import { useAuth } from "@/auth/auth-provider";
import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { ContactAccountDialog } from "./contact-account-dialog";
import { reviewCriteria, type PublicReview } from "@/domain/reputation";
import { PiStarFill } from "react-icons/pi";
export function ProjectFeedback({ projectId }: { projectId: string }) {
  const [message, setMessage] = useState(""),
    [error, setError] = useState("");
  async function act(path: string, body: any) {
    setError("");
    try {
      await apiRequest(path, body);
      setMessage(
        path.includes("confirm")
          ? "Entrega confirmada por el cliente. Ya puedes reseñar."
          : "Reseña enviada a moderación.",
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <Panel title="Entrega y reseña">
      <p>
        Confirma que recibiste el trabajo antes de publicar una reseña. No se
        efectúa ningún cobro.
      </p>
      <Button
        variant="outline"
        onClick={() => void act("/api/projects/confirm", { projectId })}
      >
        Confirmar entrega del proyecto
      </Button>
      <form
        className="eco-form"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void act("/api/reviews", {
            projectId,
            rating: Number(data.get("rating")),
            text: data.get("text"),
            aspects: Object.fromEntries(
              reviewCriteria.flatMap(([key]) =>
                data.get(key) ? [[key, Number(data.get(key))]] : [],
              ),
            ),
          });
        }}
      >
        <p className="eco-note">Al publicarse, la reseña mostrará el nombre de tu cuenta.</p>
        <Field label="Calificación">
          <select name="rating">
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} / 5
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tu experiencia">
          <Textarea name="text" required minLength={20} maxLength={2000} />
        </Field>
        <details>
          <summary>Calificar por criterio (opcional)</summary>
          <div className="eco-form-grid">
            {reviewCriteria.map(([key, label]) => (
              <Field key={key} label={label}>
                <select name={key}>
                  <option value="">Sin calificar</option>
                  {[5, 4, 3, 2, 1].map((rating) => (
                    <option key={rating}>{rating}</option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
        </details>
        <Button>Enviar reseña a moderación</Button>
      </form>
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="eco-error">
          {error}
        </p>
      )}
    </Panel>
  );
}
export function PublicReviews({
  professionalId,
  language = "es",
  resumeReview = false,
}: {
  professionalId: string;
  language?: Language;
  resumeReview?: boolean;
}) {
  const { user, checking } = useAuth();
  const { state } = useStore();
  const t = copy(language);
  const [reviewIntent, setReviewIntent] = useState(false);
  const [accountPrompt, setAccountPrompt] = useState(false);
  const reviewSection = useRef<HTMLElement>(null);
  const completed =
    user?.role === "owner"
      ? state.projects.filter(
          (project) =>
            project.professionalId === professionalId &&
            project.status === "completed" &&
            state.requests.some(
              (request) =>
                request.id === project.requestId && request.ownerId === user.id,
            ),
        )
      : [];
  useEffect(() => {
    if (resumeReview) reviewSection.current?.scrollIntoView({ block: "start" });
  }, [resumeReview]);
  const [reviews, setReviews] = useState<PublicReview[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    apiRequest<{ reviews: PublicReview[] }>(
      "/api/reviews?professional=" + encodeURIComponent(professionalId),
    )
      .then((result) => {
        if (active) setReviews(result.reviews);
      })
      .catch(() => {
        if (active) setError(t("No se pudieron consultar las reseñas.", "Reviews could not be loaded."));
      });
    return () => {
      active = false;
    };
  }, [professionalId]);
  return (
    <section
      ref={reviewSection}
      className="scroll-mt-48"
      aria-label={t("Reseñas de clientes", "Customer reviews")}
    >
      <Panel
        title={t("Reseñas de clientes", "Customer reviews")}
        action={
          (!user || user.role === "owner") && (
            <Button
              variant="outline"
              size="sm"
              disabled={checking}
              onClick={() =>
                user ? setReviewIntent(true) : setAccountPrompt(true)
              }
            >
              {t("Dejar una reseña", "Leave a review")}
            </Button>
          )
        }
      >
        {accountPrompt && !user && (
          <ContactAccountDialog
            review
            language={language}
            next={`/professionals/${professionalId}?review=1`}
            onDismiss={() => setAccountPrompt(false)}
          />
        )}
        {user?.role === "owner" && (reviewIntent || resumeReview) && (
          <div className="eco-notice">
            {completed.length ? (
              <>
                <p>
                  {t(
                    "Elige un proyecto completado para confirmar la entrega y dejar tu reseña.",
                    "Choose a completed project to confirm delivery and leave your review.",
                  )}
                </p>
                <ul>
                  {completed.map((project) => (
                    <li key={project.id}>
                      <a
                        className="text-link"
                        href={`#/workspace/owner/projects/${project.id}`}
                      >
                        {project.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p role="status">
                {t(
                  "Para dejar una reseña, debes tener un proyecto completado con este contratista.",
                  "You need a completed project with this contractor to leave a review.",
                )}
              </p>
            )}
          </div>
        )}
        {!!reviews?.length && (
          <div className="public-review-summary">
            <PiStarFill aria-hidden="true" />
            <strong>{(reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1)} / 5</strong>
            <span>{reviews.length} {reviews.length === 1 ? t("reseña publicada", "published review") : t("reseñas publicadas", "published reviews")}</span>
            {reviews.some((review) => review.sample) && <small>{t("Incluye opiniones ficticias de la demostración.", "Includes fictional demo reviews.")}</small>}
          </div>
        )}
        {reviews?.length ? (
          reviews.map((review) => (
            <article className="eco-record" key={review.id}>
              <div>
                <div className="public-review-meta">
                  <strong>{review.authorName || t("Cliente de Home Connect", "Home Connect customer")}</strong>
                  <span>{review.rating}/5</span>
                  {review.sample ? <span className="eco-badge">{t("Reseña de muestra", "Sample review")}</span> :
                    review.verifiedInteraction && <span className="eco-badge">{t("Interacción documentada", "Documented interaction")}</span>}
                  <time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString(language, { dateStyle: "medium" })}</time>
                </div>
                {review.featured && (
                  <span className="eco-badge">
                    {t("Destacada", "Featured")}
                  </span>
                )}
                <p>{review.text}</p>
                {review.reply && (
                  <p>
                    <strong>Respuesta del negocio: </strong>
                    {review.reply}
                  </p>
                )}
                {!review.sample && user?.role === "contractor" &&
                  user.professionalId === professionalId && (
                    <form
                      className="eco-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const reply = String(
                          new FormData(event.currentTarget).get("reply"),
                        );
                        void apiRequest("/api/reviews/reply", {
                          id: review.id,
                          reply,
                        })
                          .then(() =>
                            setReviews((current) =>
                              current?.map((row) =>
                                row.id === review.id ? { ...row, reply } : row,
                              ),
                            ),
                          )
                          .catch((e) => setError(e.message));
                      }}
                    >
                      <Field label="Respuesta del negocio">
                        <Textarea
                          name="reply"
                          defaultValue={review.reply}
                          required
                          minLength={5}
                          maxLength={1500}
                        />
                      </Field>
                      <Button>Guardar respuesta</Button>
                    </form>
                  )}
                {!review.sample && user?.emailVerified && ["owner","contractor"].includes(user.role) && <ReviewReportForm id={review.id} language={language}/>}
              </div>
            </article>
          ))
        ) : !error ? (
          <p>{reviews ? t("Todavía no hay reseñas publicadas para este contratista.", "There are no published reviews for this contractor yet.") : t("Consultando reseñas…", "Loading reviews…")}</p>
        ) : null}
        {error && <p role="alert">{error}</p>}
      </Panel>
    </section>
  );
}
export { SupportPanel } from "./support-panel";
function ReviewReportForm({ id, language }: { id: string; language: Language }) {
  const t=copy(language);
  const [message,setMessage]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  return <details className="my-2"><summary>{t("Denunciar reseña","Report review")}</summary>
    {message ? <p role="status">{message}</p> : <form className="eco-form" onSubmit={(event)=>{
      event.preventDefault();
      if (busy) return;
      setBusy(true);setError("");
      const fields = new FormData(event.currentTarget);
      void apiRequest("/api/reviews/report",{id,reason: fields.get("reason"),evidenceUrl: fields.get("evidenceUrl")}).then(()=>setMessage(t("Denuncia registrada.","Report submitted.")))
        .catch((cause:Error)=>setError(cause.message)).finally(()=>setBusy(false));
    }}>
      <Field label={t("Motivo de la denuncia","Reason for reporting")}><Textarea name="reason" minLength={8} maxLength={500} required /></Field>
      <Field label={t("Enlace de evidencia (opcional)", "Evidence link (optional)")}><Input name="evidenceUrl" type="url" placeholder="https://" /></Field>
      <Button variant="outline" disabled={busy}>{t("Enviar denuncia","Submit report")}</Button>
      {error && <p role="alert">{error}</p>}
    </form>}
  </details>;
}
