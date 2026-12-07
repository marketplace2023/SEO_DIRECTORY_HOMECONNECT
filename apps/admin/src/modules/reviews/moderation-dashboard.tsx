import { useEffect, useState } from "react";
import {
  PiBell,
  PiChatText,
  PiClock,
  PiFlag,
  PiLink,
  PiShieldCheck,
  PiStar,
  PiStorefront,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import {
  reportKinds,
  reportSeverities,
  reportStatuses,
} from "@/domain/admin-operations";
import { platformAllows } from "@/domain/platform-roles";
import type { ModeratedReview } from "@/domain/reputation";
import type { SeoContent } from "@/domain/local-seo";
import type { SeoDirectoryDashboard } from "@/domain/seo-directory";
import { useStore } from "@/domain/store";
import { normalize } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { useAdminOperations } from "../operations/admin-provider";
import { exportDirectory } from "../operations/directory-tools";
import { ReputationSeo, citationSummary } from "./reputation-seo";
import {
  Evidence,
  ExternalReviewDetails,
  ReportDetails,
  ReviewDetails,
  dateLabel,
  reviewStatuses,
} from "./review-details";
import "./moderation-dashboard.css";

const number = new Intl.NumberFormat("es");
type Modal = { kind: "review" | "report" | "new"; id?: string };
function externalSource(host: string | undefined) {
  if (!host) return "Fuente externa";
  if (
    /(^|\.)(google\.com|g\.page|share\.google|maps\.app\.goo\.gl)$/.test(host)
  )
    return "Google";
  if (/(^|\.)(facebook\.com|instagram\.com|linkedin\.com)$/.test(host))
    return "Redes sociales";
  return host;
}

export function ModerationDashboard({
  initialQuery = "",
  initialReport = "",
  onlyOpen = false,
  professionalId = "",
}: {
  initialQuery?: string;
  initialReport?: string;
  onlyOpen?: boolean;
  professionalId?: string;
}) {
  const { user } = useAuth();
  const { state } = useStore();
  const ops = useAdminOperations();
  const canEdit = platformAllows(user?.platformAccess, "reviews", true);
  const seoAccess = platformAllows(user?.platformAccess, "seo");
  const localAccess = platformAllows(user?.platformAccess, "local-seo");
  const [reviews, setReviews] = useState<ModeratedReview[]>();
  const [seo, setSeo] = useState<SeoDirectoryDashboard>();
  const [query, setQuery] = useState(initialQuery);
  const [source, setSource] = useState("");
  const [rating, setRating] = useState("");
  const [reviewStatus, setReviewStatus] = useState("");
  const [reportStatus, setReportStatus] = useState(onlyOpen ? "active" : "");
  const [severity, setSeverity] = useState("");
  const [modal, setModal] = useState<Modal | undefined>(
    initialReport ? { kind: "report", id: initialReport } : undefined,
  );
  const [error, setError] = useState("");
  const [seoError, setSeoError] = useState("");
  const [notice, setNotice] = useState("");
  const [external, setExternal] = useState<{
    record: SeoContent;
    professionalId: string;
    source: string;
  }>();
  const [revision, setRevision] = useState(0);
  const [reviewPage, setReviewPage] = useState(0);
  const [reportPage, setReportPage] = useState(0);
  useEffect(() => {
    let active = true;
    apiRequest<{ reviews: ModeratedReview[] }>("/api/reviews?moderation=1")
      .then((result) => {
        if (active) setReviews(result.reviews);
      })
      .catch((cause: Error) => {
        if (active) setError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  useEffect(() => {
    if (!seoAccess) return;
    let active = true;
    apiRequest<SeoDirectoryDashboard>("/api/seo/directory-dashboard")
      .then((result) => {
        if (active) setSeo(result);
      })
      .catch((cause: Error) => {
        if (active) setSeoError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [seoAccess]);
  const companyName = (id: string) =>
    state.professionals.find((entry) => entry.id === id)?.name ?? id;
  const accountName = (id?: string) =>
    ops.data?.accounts.find((entry) => entry.id === id)?.name;
  const belongs = (entry: { professionalId: string }) =>
    !professionalId || entry.professionalId === professionalId;
  const search = normalize(query.trim());
  const match = (...parts: (string | undefined)[]) =>
    normalize(parts.filter(Boolean).join(" ")).includes(search);
  const inbox = [
    ...(reviews ?? []).filter(belongs).map((review) => ({
      ...review,
      source: "Home Connect",
      author: accountName(review.ownerId) || "Propietario",
      responded: Boolean(review.reply),
      external: false,
    })),
    ...(seo?.content ?? [])
      .filter((record) => record.type === "review" && belongs(record))
      .map((record) => ({
        id: record.id,
        professionalId: record.professionalId,
        author: record.author || "Autor sin registrar",
        source: externalSource(record.sourceHost),
        text: record.title,
        rating: record.rating,
        createdAt: record.updatedAt,
        responded: record.responded,
        status:
          record.status === "rejected"
            ? ("rejectedExternal" as const)
            : record.status,
        external: true,
      })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const reports = (ops.data?.reports ?? []).filter(belongs);
  const open = reports.filter(({ status }) => status !== "resolved");
  const measured = seo
    ? citationSummary({
        ...seo,
        companies: seo.companies.filter(
          (row) => !professionalId || row.id === professionalId,
        ),
        citations: seo.citations.filter(belongs),
      })
    : undefined;
  const metrics = [
    [PiChatText, "Reseñas recibidas", reviews ? inbox.length : undefined],
    [PiFlag, "Denuncias sin resolver", ops.data ? open.length : undefined],
    [
      PiClock,
      "Reseñas pendientes",
      reviews
        ? inbox.filter(({ status }) => status === "pending").length
        : undefined,
    ],
    [PiLink, "Citaciones auditadas", measured?.audited],
    [PiStorefront, "Perfiles GBP registrados", measured?.gbp],
    [
      PiBell,
      "Alertas de reputación",
      ops.data
        ? open.filter(
            (report) =>
              report.severity === "high" || report.status === "escalated",
          ).length
        : undefined,
    ],
  ] as const;
  const visibleReviews = inbox.filter(
    (entry) =>
      (!source || entry.source === source) &&
      (!rating || entry.rating === Number(rating)) &&
      (!reviewStatus || entry.status === reviewStatus) &&
      match(
        entry.id,
        entry.author,
        entry.source,
        entry.text,
        companyName(entry.professionalId),
      ),
  );
  const visibleReports = reports.filter((entry) => {
    const linked = reviews?.find(({ id }) => id === entry.reviewId);
    return (
      (!reportStatus ||
        (reportStatus === "active"
          ? entry.status !== "resolved"
          : reportStatus === entry.status)) &&
      (!severity || severity === entry.severity) &&
      match(
        entry.id,
        entry.reviewId,
        entry.reason,
        reportKinds[entry.kind ?? "review"],
        companyName(entry.professionalId),
        accountName(entry.reporterId),
        linked?.text,
      )
    );
  });
  const selectedReview = reviews?.find(({ id }) => id === modal?.id);
  const selectedReport = reports.find(({ id }) => id === modal?.id);
  const pageSize = 10;
  const reviewStart =
    Math.min(
      reviewPage,
      Math.max(0, Math.ceil(visibleReviews.length / pageSize) - 1),
    ) * pageSize;
  const reportStart =
    Math.min(
      reportPage,
      Math.max(0, Math.ceil(visibleReports.length / pageSize) - 1),
    ) * pageSize;
  function saved(message: string) {
    setModal(undefined);
    setNotice(message);
    setError("");
    setRevision((value) => value + 1);
  }
  function openReview(id: string) {
    if (reviews?.some((entry) => entry.id === id))
      setModal({ kind: "review", id });
    else setError("La reseña vinculada ya no está disponible.");
  }
  async function openExternal(id: string, source: string) {
    setError("");
    try {
      const detail = await apiRequest<{
        record: SeoContent;
        professionalId: string;
      }>("/api/seo/content?id=" + encodeURIComponent(id));
      setExternal({ ...detail, source });
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  async function download(format: "pdf" | "xlsx") {
    setError("");
    try {
      await exportDirectory({
        title: "Reseñas y denuncias",
        file: "resenas-y-denuncias",
        format,
        columns: [
          ["Tipo", 24],
          ["Contratista", 28],
          ["Origen / motivo", 50],
          ["Fecha", 19],
          ["Estado / valor", 27],
        ],
        rows: [
          ...metrics.map(([, label, value]) => [
            "Indicador",
            "",
            label,
            "",
            value === undefined ? "Sin datos" : String(value),
          ]),
          ...visibleReviews.map((entry) => [
            "Reseña",
            companyName(entry.professionalId),
            entry.source,
            dateLabel(entry.createdAt),
            `${reviewStatuses[entry.status]} · ${entry.rating ?? "Sin nota"}/5`,
          ]),
          ...visibleReports.map((entry) => [
            reportKinds[entry.kind ?? "review"],
            companyName(entry.professionalId),
            entry.reason,
            dateLabel(entry.createdAt),
            reportStatuses[entry.status],
          ]),
          ...(measured?.audited
            ? [
                [
                  "SEO local",
                  "",
                  "Consistencia de NAP",
                  "",
                  Math.round((measured.consistent * 100) / measured.audited) +
                    "%",
                ],
              ]
            : []),
        ],
      });
      setNotice("Reporte descargado.");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <section className="moderation-dashboard">
      <header className="moderation-heading">
        <div>
          <h1>
            <PiStar /> Reseñas y denuncias
          </h1>
          <p>
            Modera contenido, da seguimiento a incidencias y supervisa la
            reputación local.
          </p>
        </div>
        <div className="moderation-actions">
          {professionalId && (
            <a className="adm-button" href={linkTo("reviews")}>
              Ver todos los contratistas
            </a>
          )}
          <button
            className="adm-button"
            type="button"
            disabled={!reviews || !ops.data}
            onClick={() => void download("pdf")}
          >
            Descargar PDF
          </button>
          <button
            className="adm-button"
            type="button"
            disabled={!reviews || !ops.data}
            onClick={() => void download("xlsx")}
          >
            Descargar Excel
          </button>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!reviews && !error && <p role="status">Cargando reseñas…</p>}
      <div
        className="moderation-metrics"
        aria-label="Indicadores de reputación"
      >
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
            <strong>{value === undefined ? "—" : number.format(value)}</strong>
          </div>
        ))}
      </div>
      <label className="moderation-search">
        Buscar en reseñas y denuncias
        <input
          type="search"
          placeholder="Contratista, cliente, reseña o motivo…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setReviewPage(0);
            setReportPage(0);
          }}
        />
      </label>
      <div className="moderation-inboxes">
        <AdminPanel title="Bandeja de reseñas" icon={<PiChatText />}>
          <div className="moderation-filters">
            <label>
              Fuente
              <select
                value={source}
                onChange={(event) => {
                  setSource(event.target.value);
                  setReviewPage(0);
                }}
              >
                <option value="">Todas</option>
                {[...new Set(inbox.map((entry) => entry.source))]
                  .sort()
                  .map((entry) => (
                    <option key={entry}>{entry}</option>
                  ))}
              </select>
            </label>
            <label>
              Estado de reseña
              <select
                value={reviewStatus}
                onChange={(event) => {
                  setReviewStatus(event.target.value);
                  setReviewPage(0);
                }}
              >
                <option value="">Todos</option>
                {Object.entries(reviewStatuses).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Calificación
              <select
                value={rating}
                onChange={(event) => {
                  setRating(event.target.value);
                  setReviewPage(0);
                }}
              >
                <option value="">Todas</option>
                {[5, 4, 3, 2, 1].map((entry) => (
                  <option key={entry} value={entry}>
                    {entry} / 5
                  </option>
                ))}
              </select>
            </label>
          </div>
          <AdminTable
            headings={[
              "Cliente / contratista",
              "Fuente",
              "Nota",
              "Fecha",
              "Respuesta",
              "Estado",
              "Acción",
            ]}
            empty={
              reviews
                ? "No hay reseñas para esta selección."
                : "Las reseñas aún no se han cargado."
            }
            rows={visibleReviews
              .slice(reviewStart, reviewStart + pageSize)
              .map((entry) => [
                <div>
                  <strong>{entry.author}</strong>
                  <small>{companyName(entry.professionalId)}</small>
                </div>,
                entry.source,
                entry.rating == null ? (
                  "—"
                ) : (
                  <span className="moderation-score">
                    <PiStar aria-hidden="true" /> {entry.rating}/5
                  </span>
                ),
                dateLabel(entry.createdAt),
                entry.responded ? "Sí" : "Pendiente",
                <span className="moderation-status" data-tone={entry.status}>
                  {reviewStatuses[entry.status]}
                </span>,
                entry.external ? (
                  <button
                    type="button"
                    className="adm-button"
                    onClick={() => void openExternal(entry.id, entry.source)}
                  >
                    Ver registro SEO
                  </button>
                ) : (
                  <button
                    type="button"
                    className="adm-button"
                    onClick={() => openReview(entry.id)}
                  >
                    Ver reseña
                  </button>
                ),
              ])}
          />
          <Pagination
            total={visibleReviews.length}
            start={reviewStart}
            size={pageSize}
            setPage={setReviewPage}
            label="reseñas"
          />
        </AdminPanel>
        <AdminPanel
          title="Denuncias y moderación"
          icon={<PiFlag />}
          action={
            canEdit && (
              <button
                type="button"
                className="adm-button"
                onClick={() => setModal({ kind: "new" })}
              >
                Nueva denuncia
              </button>
            )
          }
        >
          <div className="moderation-filters">
            <label>
              Estado de la denuncia
              <select
                value={reportStatus}
                onChange={(event) => {
                  setReportStatus(event.target.value);
                  setReportPage(0);
                }}
              >
                <option value="">Todos</option>
                <option value="active">Sin resolver</option>
                {Object.entries(reportStatuses).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Severidad
              <select
                value={severity}
                onChange={(event) => {
                  setSeverity(event.target.value);
                  setReportPage(0);
                }}
              >
                <option value="">Todas</option>
                {Object.entries(reportSeverities).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {ops.error && <p role="alert">{ops.error}</p>}
          <AdminTable
            headings={[
              "Motivo / tipo",
              "Contratista / origen",
              "Severidad",
              "Evidencia",
              "Estado",
              "Acción",
            ]}
            empty={
              ops.data
                ? "No hay denuncias para esta selección."
                : "Las denuncias aún no se han cargado."
            }
            rows={visibleReports
              .slice(reportStart, reportStart + pageSize)
              .map((entry) => [
                <div>
                  <strong>{reportKinds[entry.kind ?? "review"]}</strong>
                  <small title={entry.reason}>{entry.reason}</small>
                </div>,
                <div>
                  {companyName(entry.professionalId)}
                  <small>
                    {entry.origin === "admin" ? "Administración" : "Comunidad"}
                  </small>
                </div>,
                entry.severity ? (
                  <span
                    className="moderation-status"
                    data-tone={entry.severity}
                  >
                    {reportSeverities[entry.severity]}
                  </span>
                ) : (
                  "Sin asignar"
                ),
                entry.evidenceUrl ? <Evidence href={entry.evidenceUrl} /> : "—",
                <span className="moderation-status" data-tone={entry.status}>
                  {reportStatuses[entry.status]}
                </span>,
                <button
                  type="button"
                  className="adm-button"
                  onClick={() => setModal({ kind: "report", id: entry.id })}
                >
                  Ver denuncia
                </button>,
              ])}
          />
          <Pagination
            total={visibleReports.length}
            start={reportStart}
            size={pageSize}
            setPage={setReportPage}
            label="denuncias"
          />
        </AdminPanel>
      </div>
      {seo && (
        <ReputationSeo
          data={seo}
          localAccess={localAccess}
          professionalId={professionalId}
        />
      )}
      {seoError && <p role="alert">{seoError}</p>}
      <AdminPanel title="Criterios de moderación" icon={<PiShieldCheck />}>
        <ul className="moderation-rules">
          <li>
            <strong>Imparcialidad</strong> Valida el motivo y la evidencia antes
            de decidir.
          </li>
          <li>
            <strong>Trazabilidad</strong> Registra una nota en cada decisión,
            escalamiento o resolución.
          </li>
          <li>
            <strong>Integridad</strong> Conserva la reseña y limita el
            ocultamiento a infracciones justificadas.
          </li>
        </ul>
      </AdminPanel>
      {external && (
        <ExternalReviewDetails
          record={external.record}
          provider={external.source}
          company={companyName(external.professionalId)}
          close={() => setExternal(undefined)}
          link={linkTo("seo", {
            q: external.record.title || external.record.author,
          })}
        />
      )}
      {modal?.kind === "review" && selectedReview && (
        <ReviewDetails
          key={selectedReview.id}
          review={selectedReview}
          company={companyName(selectedReview.professionalId)}
          author={accountName(selectedReview.ownerId) || "Propietario"}
          canEdit={canEdit}
          close={() => setModal(undefined)}
          saved={() => saved("Decisión de moderación guardada.")}
          createReport={() => setModal({ kind: "new", id: selectedReview.id })}
        />
      )}
      {(modal?.kind === "new" ||
        (modal?.kind === "report" && selectedReport)) && (
        <ReportDetails
          key={modal.id ?? "new"}
          report={modal.kind === "report" ? selectedReport : undefined}
          review={modal.kind === "new" ? selectedReview : undefined}
          company={
            selectedReport
              ? companyName(selectedReport.professionalId)
              : selectedReview
                ? companyName(selectedReview.professionalId)
                : ""
          }
          reporter={accountName(selectedReport?.reporterId)}
          companies={state.professionals.filter(
            ({ id }) => !professionalId || id === professionalId,
          )}
          canEdit={canEdit}
          close={() => setModal(undefined)}
          saved={() => saved("Denuncia actualizada.")}
          openReview={openReview}
        />
      )}
    </section>
  );
}

function Pagination({
  total,
  start,
  size,
  setPage,
  label,
}: {
  total: number;
  start: number;
  size: number;
  setPage: (page: number) => void;
  label: string;
}) {
  if (total <= size) return null;
  const page = Math.floor(start / size);
  return (
    <nav className="moderation-actions" aria-label={`Paginación de ${label}`}>
      <button
        type="button"
        className="adm-button"
        disabled={page === 0}
        onClick={() => setPage(page - 1)}
      >
        Anterior
      </button>
      <span>
        {start + 1}–{Math.min(start + size, total)} de {total}
      </span>
      <button
        type="button"
        className="adm-button"
        disabled={start + size >= total}
        onClick={() => setPage(page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}
