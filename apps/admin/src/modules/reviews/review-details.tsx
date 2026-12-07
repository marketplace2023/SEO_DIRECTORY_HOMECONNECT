import { useState, type FormEvent, type ReactNode } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  reportKinds,
  reportSeverities,
  reportStatuses,
  type ReviewReport,
} from "@/domain/admin-operations";
import type { ModeratedReview } from "@/domain/reputation";
import type { SeoContent } from "@/domain/local-seo";
import { apiRequest } from "@/lib/http";
import { useAdminOperations } from "../operations/admin-provider";

const reasons: Record<string, string> = {
  abuse: "Acoso o lenguaje abusivo",
  spam: "Spam o publicidad no autorizada",
  privacy: "Datos personales o confidenciales",
  unrelated: "Contenido ajeno al servicio",
  fraud: "Manipulación o suplantación",
};
export const reviewStatuses = {
  pending: "Pendiente",
  published: "Publicada",
  rejected: "Oculta",
  draft: "Borrador",
  archived: "Archivada",
  rejectedExternal: "Rechazada en registro SEO",
};
export const dateLabel = (value: string) =>
  Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat("es", { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";

function Form({
  action,
  done,
  children,
  button,
}: {
  action: (fields: FormData) => Promise<unknown>;
  done: () => void;
  children: ReactNode;
  button: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await action(fields);
      done();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="moderation-form" onSubmit={(event) => void save(event)}>
      <fieldset disabled={busy}>
        {children}
        {error && <p role="alert">{error}</p>}
        <button type="submit" className="adm-button primary">
          {busy ? "Guardando…" : button}
        </button>
      </fieldset>
    </form>
  );
}

export function Details({
  title,
  description,
  close,
  children,
}: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="moderation-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function ReviewDetails({
  review,
  company,
  author,
  canEdit,
  close,
  saved,
  createReport,
}: {
  review: ModeratedReview;
  company: string;
  author: string;
  canEdit: boolean;
  close: () => void;
  saved: () => void;
  createReport: () => void;
}) {
  const [decision, setDecision] = useState(
    review.status === "rejected" ? "rejected" : "published",
  );
  return (
    <Details
      title="Detalle de la reseña"
      description={`${author} · ${company} · ${dateLabel(review.createdAt)}`}
      close={close}
    >
      <div className="moderation-evidence">
        <strong>
          {review.rating}/5 · {reviewStatuses[review.status]}
        </strong>
        <blockquote>{review.text}</blockquote>
        <p>
          <strong>Respuesta del contratista</strong>
        </p>
        <p>{review.reply || "Pendiente de respuesta."}</p>
      </div>
      {canEdit && (
        <>
          <Form
            button="Guardar decisión"
            done={saved}
            action={(fields) =>
              apiRequest("/api/reviews/moderate", {
                id: review.id,
                status: decision,
                reason: fields.get("reason"),
                note: fields.get("note"),
                evidenceUrl: fields.get("evidenceUrl"),
              })
            }
          >
            <label>
              Decisión
              <select
                value={decision}
                onChange={(event) => setDecision(event.target.value)}
              >
                <option value="published">Publicar</option>
                <option value="rejected">Ocultar por infracción</option>
              </select>
            </label>
            {decision === "rejected" && (
              <label>
                Infracción
                <select
                  name="reason"
                  required
                  defaultValue={review.moderationReason ?? ""}
                >
                  <option value="">Selecciona una infracción</option>
                  {Object.entries(reasons).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Motivo de moderación
              <textarea
                name="note"
                required
                minLength={5}
                maxLength={1000}
                rows={2}
              />
            </label>
            <label>
              Enlace de evidencia
              <input name="evidenceUrl" type="url" placeholder="https://" />
            </label>
          </Form>
          <button type="button" className="adm-button" onClick={createReport}>
            Abrir caso de moderación
          </button>
        </>
      )}
      {review.moderationHistory?.length ? (
        <ul className="moderation-history" aria-label="Historial de moderación">
          {review.moderationHistory.map((entry, index) => (
            <li key={index}>
              <strong>
                {reviewStatuses[entry.status]} · {entry.actor} ·{" "}
                {dateLabel(entry.at)}
              </strong>
              <p>
                {entry.reason && reasons[entry.reason]
                  ? reasons[entry.reason] + " · "
                  : ""}
                {entry.note}
              </p>
              {entry.evidenceUrl && <Evidence href={entry.evidenceUrl} />}
            </li>
          ))}
        </ul>
      ) : (
        review.moderationNote && (
          <p>Última decisión registrada · {review.moderationNote}</p>
        )
      )}
    </Details>
  );
}

export function Evidence({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      Abrir evidencia ↗
    </a>
  );
}

export function ExternalReviewDetails({
  record,
  provider,
  company,
  close,
  link,
}: {
  record: SeoContent;
  provider: string;
  company: string;
  close: () => void;
  link: string;
}) {
  return (
    <Details
      title="Reseña externa registrada"
      description={`${provider} · ${company}`}
      close={close}
    >
      <div className="moderation-evidence">
        <strong>
          {record.author || "Autor sin registrar"} ·{" "}
          {record.rating ? `${record.rating}/5` : "Sin calificación"}
        </strong>
        <blockquote>{record.body}</blockquote>
        {record.reply && (
          <p>
            <strong>Respuesta registrada</strong> {record.reply}
          </p>
        )}
        {record.evidence && (
          <p>
            <strong>Evidencia</strong> {record.evidence}
          </p>
        )}
        {record.sourceUrl && <Evidence href={record.sourceUrl} />}
      </div>
      <a className="adm-button" href={link}>
        Ir al registro SEO
      </a>
    </Details>
  );
}

export function ReportDetails({
  report,
  review,
  company,
  reporter,
  companies,
  canEdit,
  close,
  saved,
  openReview,
}: {
  report?: ReviewReport;
  review?: ModeratedReview;
  company: string;
  reporter?: string;
  companies: { id: string; name: string }[];
  canEdit: boolean;
  close: () => void;
  saved: () => void;
  openReview: (id: string) => void;
}) {
  const { mutate } = useAdminOperations();
  return (
    <Details
      title={report ? "Detalle de la denuncia" : "Nueva denuncia"}
      description={
        company || "Registra un caso con su motivo y la evidencia disponible."
      }
      close={close}
    >
      {report && (
        <div className="moderation-evidence">
          <strong>
            {reportStatuses[report.status]} ·{" "}
            {reporter || "Remitente no disponible"}
          </strong>
          <p>{report.reason}</p>
          {report.evidenceUrl && <Evidence href={report.evidenceUrl} />}
          {report.reviewId && (
            <button
              type="button"
              className="adm-button"
              onClick={() => openReview(report.reviewId)}
            >
              Ver reseña vinculada
            </button>
          )}
          {report.resolution && (
            <p>
              <strong>Resolución</strong> {report.resolution}
            </p>
          )}
        </div>
      )}
      {canEdit && report?.status !== "resolved" && (
        <Form
          button={report ? "Registrar seguimiento" : "Registrar denuncia"}
          done={saved}
          action={(fields) => {
            const details = {
              kind: fields.get("kind"),
              severity: fields.get("severity"),
              evidenceUrl: fields.get("evidenceUrl"),
            };
            return mutate(
              report
                ? {
                    action: "triage-report",
                    id: report.id,
                    status: fields.get("status"),
                    note: fields.get("note"),
                    ...details,
                  }
                : {
                    action: "create-report",
                    professionalId:
                      review?.professionalId ?? fields.get("professionalId"),
                    reviewId: review?.id,
                    reason: fields.get("note"),
                    ...details,
                  },
            );
          }}
        >
          {!report && !review && (
            <label>
              Contratista
              <select name="professionalId" defaultValue="" required>
                <option value="" disabled>
                  Selecciona un contratista
                </option>
                {companies.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Tipo de denuncia
            <select name="kind" defaultValue={report?.kind ?? "review"}>
              {Object.entries(reportKinds).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Severidad
            <select name="severity" defaultValue={report?.severity ?? "medium"}>
              {Object.entries(reportSeverities).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {report && (
            <label>
              Estado de la denuncia
              <select name="status" defaultValue={report.status}>
                {Object.entries(reportStatuses).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {report
              ? "Nota de seguimiento o resolución"
              : "Motivo de la denuncia"}
            <textarea
              name="note"
              minLength={8}
              maxLength={500}
              required
              rows={3}
            />
          </label>
          <label>
            Enlace de evidencia
            <input
              type="url"
              name="evidenceUrl"
              defaultValue={report?.evidenceUrl}
              placeholder="https://"
            />
          </label>
        </Form>
      )}
      {Boolean(report?.history?.length) && (
        <ul
          className="moderation-history"
          aria-label="Historial de la denuncia"
        >
          {report?.history?.map((entry, index) => (
            <li key={index}>
              <strong>
                {reportStatuses[entry.status]} · {entry.actor} ·{" "}
                {dateLabel(entry.at)}
              </strong>
              <p>{entry.note}</p>
              {entry.evidenceUrl && <Evidence href={entry.evidenceUrl} />}
            </li>
          ))}
        </ul>
      )}
    </Details>
  );
}
