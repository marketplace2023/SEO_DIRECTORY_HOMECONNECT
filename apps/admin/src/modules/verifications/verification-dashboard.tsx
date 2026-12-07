import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  PiArrowsClockwise,
  PiCalendar,
  PiCheckCircle,
  PiClock,
  PiDownloadSimple,
  PiFileText,
  PiFunnel,
  PiStack,
  PiWarningCircle,
  PiXCircle,
} from "react-icons/pi";
import { CredentialFile } from "@/components/ecosystem/credential-file";
import { useAuth } from "@/auth/auth-provider";
import {
  credentialDate,
  credentialDecisionLabel,
  credentialValidity,
  defaultCredentialAlertDays,
  type Credential,
  type CredentialDecision,
  type CredentialReviewRecord,
} from "@/domain/credentials";
import { platformAllows } from "@/domain/platform-roles";
import { useStore } from "@/domain/store";
import { normalize, type Language, type Professional } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { exportDirectory } from "../operations/directory-tools";
import { Donut, executiveColors } from "../overview/executive-charts";
import "../operations/owner-directory.css";
import "./verification-dashboard.css";

const endpoint = "/api/admin/credentials";
const types = {
  "business-registration": { name: "Registros empresariales", singular: "Registro empresarial", color: "#8151ad" },
  license: { name: "Licencias", singular: "Licencia", color: "#388524" },
  insurance: { name: "Seguros", singular: "Seguro", color: "#156eaf" },
  permit: { name: "Permisos", singular: "Permiso", color: "#a36e06" },
  other: { name: "Otros", singular: "Otro", color: "#8151ad" },
} as const;
const statuses = {
  approved: {
    label: "Aprobados",
    badge: "Aprobado",
    tone: "ok",
    color: executiveColors.green,
    icon: PiCheckCircle,
  },
  pending: {
    label: "En revisión",
    badge: "En revisión",
    tone: "wait",
    color: executiveColors.amber,
    icon: PiClock,
  },
  rejected: {
    label: "Rechazados",
    badge: "Rechazado",
    tone: "warn",
    color: executiveColors.red,
    icon: PiXCircle,
  },
  expired: {
    label: "Vencidos",
    badge: "Vencido",
    tone: "warn",
    color: executiveColors.muted,
    icon: PiWarningCircle,
  },
  action: {
    label: "Por actualizar",
    badge: "Por actualizar",
    tone: "wait",
    color: "#8151ad",
    icon: PiArrowsClockwise,
  },
} as const;
type Status = keyof typeof statuses;
type DocType = keyof typeof types;
const statusKeys = Object.keys(statuses) as Status[];
const typeKeys = Object.keys(types) as DocType[];
const number = new Intl.NumberFormat("es-US");
const ratio = new Intl.NumberFormat("es-US", {
  style: "percent",
  maximumFractionDigits: 1,
});
const datetime = new Intl.DateTimeFormat("es-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/New_York",
});
const pageSize = 12;
const maxBatch = 50;
type Target = {
  professionalId: string;
  credentialId: string;
  revision?: string;
};
type Row = {
  id: string;
  person: Professional;
  document: Credential;
  title: string;
  type: DocType;
  status: Status;
  validity: ReturnType<typeof credentialValidity>;
};
function statusOf(document: Credential, validity: Row["validity"]): Status {
  if (document.status === "pending") return "pending";
  if (document.status === "rejected")
    return document.review?.decision === "correction" ? "action" : "rejected";
  if (validity.status === "expired") return "expired";
  if (validity.status === "expiring") return "action";
  return document.status === "verified" ? "approved" : "action";
}
function targetOf(row: Row): Target {
  return {
    professionalId: row.person.id,
    credentialId: row.document.id,
    revision: row.document.details?.revision,
  };
}
function StatusBadge({ row }: { row: Row }) {
  return (
    <span className="adm-badge" data-status={statuses[row.status].tone}>
      {row.document.review?.decision === "correction"
        ? "Corrección solicitada"
        : statuses[row.status].badge}
    </span>
  );
}

function DecisionForm({
  review,
  busy,
  children,
}: {
  review: (decision: CredentialDecision, note: string) => void;
  busy: boolean;
  children?: React.ReactNode;
}) {
  const { user } = useAuth();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    if (action !== "approve" && action !== "reject" && action !== "correction")
      return;
    const input = event.currentTarget.elements.namedItem(
      "note",
    ) as HTMLTextAreaElement;
    if (action !== "approve" && !input.value.trim()) {
      input.setCustomValidity("Indica el motivo para el contratista.");
      input.reportValidity();
      return;
    }
    review(action, input.value.trim());
  }
  return (
    <form className="review-card verification-decision" onSubmit={submit}>
      {children}
      <label>
        Observación de la revisión{" "}
        <textarea
          name="note"
          maxLength={500}
          rows={2}
          placeholder="Indica el motivo al rechazar o solicitar correcciones."
          onInput={(event) => event.currentTarget.setCustomValidity("")}
        />
      </label>
      <div className="adm-actions">
        <button
          className="adm-button verify-approve"
          value="approve"
          disabled={busy}
          onClick={(event) =>
            (
              event.currentTarget.form?.elements.namedItem(
                "note",
              ) as HTMLTextAreaElement
            )?.setCustomValidity("")
          }
        >
          {user?.demo ? "Aprobar en demo" : "Aprobar documento"}
        </button>
        <button className="adm-button primary" value="reject" disabled={busy}>
          Rechazar
        </button>
        <button className="adm-button" value="correction" disabled={busy}>
          Solicitar cambios
        </button>
      </div>
    </form>
  );
}

function Detail({
  row,
  language,
  mayReview,
  busy,
  review,
}: {
  row: Row;
  language: Language;
  mayReview: boolean;
  busy: boolean;
  review: (
    decision: CredentialDecision,
    note: string,
    targets: Target[],
  ) => void;
}) {
  const document = row.document;
  const summary = (
    <>
      <div className="owner-detail-heading">
        <strong>{row.title}</strong>
        <StatusBadge row={row} />
      </div>
      <dl className="owner-detail">
        <dt>Folio</dt>
        <dd>{document.reference || "—"}</dd>
        <dt>Contratista</dt>
        <dd>{row.person.name}</dd>
        <dt>Tipo</dt>
        <dd>{types[row.type].singular}</dd>
        <dt>Entidad emisora</dt>
        <dd>{document.details?.issuer || "—"}</dd>
        <dt>Emisión</dt>
        <dd>{document.details?.issuedOn || "—"}</dd>
        <dt>Vencimiento</dt>
        <dd>{document.details?.expiresOn || "—"}</dd>
        {document.review && (
          <>
            <dt>Última decisión</dt>
            <dd>
              {credentialDecisionLabel(document.review.decision, language)} ·{" "}
              {datetime.format(new Date(document.review.at))}
            </dd>
          </>
        )}
      </dl>
      {row.status !== "pending" && document.note && (
        <p className="verify-note">{document.note}</p>
      )}
      {document.details ? (
        <CredentialFile
          id={document.details.fileId}
          title={row.title}
          language={language}
        />
      ) : (
        <p className="verify-note">
          El registro contiene la referencia declarada.
        </p>
      )}
    </>
  );
  return mayReview && row.status === "pending" ? (
    <DecisionForm
      busy={busy}
      review={(decision, note) => review(decision, note, [targetOf(row)])}
    >
      {summary}
    </DecisionForm>
  ) : (
    summary
  );
}

export function VerificationDashboard({
  language,
  expiryView = false,
  professionalId = "",
  documentId = "",
}: {
  language: Language;
  expiryView?: boolean;
  professionalId?: string;
  documentId?: string;
}) {
  const { state } = useStore();
  const { user } = useAuth();
  const mayReview = platformAllows(user?.platformAccess, "verifications", true);
  const horizon = state.credentialAlertDays ?? defaultCredentialAlertDays;
  const [windowDays, setWindowDays] = useState("");
  const [tab, setTab] = useState<"documents" | "history">("documents");
  const [type, setType] = useState<"" | DocType>(expiryView ? "license" : "");
  const [status, setStatus] = useState<"" | Status>(
    expiryView ? "" : "pending",
  );
  const [selectedDays, setDays] = useState<number>();
  const days = selectedDays ?? (expiryView ? horizon : 0);
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(false);
  const [selected, setSelected] = useState(
    professionalId && documentId ? JSON.stringify([professionalId, documentId]) : "",
  );
  const [page, setPage] = useState(0);
  const [batch, setBatch] = useState(false);
  const [checked, setChecked] = useState<Record<string, Target>>({});
  const [history, setHistory] = useState<CredentialReviewRecord[]>();
  const [historyError, setHistoryError] = useState("");
  const [historyVersion, setHistoryVersion] = useState(0);
  const [historySearch, setHistorySearch] = useState("");
  const [settings, setSettings] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const today = credentialDate();

  useEffect(() => {
    if (tab !== "history") return;
    let current = true;
    setHistoryError("");
    const query = professionalId
      ? "?" + new URLSearchParams({ professional: professionalId })
      : "";
    void apiRequest<{ history: CredentialReviewRecord[] }>(endpoint + query)
      .then((result) => {
        if (current) setHistory(result.history);
      })
      .catch((cause: Error) => {
        if (current) setHistoryError(cause.message);
      });
    return () => {
      current = false;
    };
  }, [tab, professionalId, historyVersion]);

  const rows = useMemo(
    () =>
      state.professionals
        .filter((person) => !professionalId || person.id === professionalId)
        .flatMap((person) =>
          person.credentials.map((document): Row => {
            const validity = credentialValidity(document, today, horizon);
            return {
              id: JSON.stringify([person.id, document.id]),
              person,
              document,
              title: document.name[language],
              validity,
              type: document.details?.kind ?? "other",
              status: statusOf(document, validity),
            };
          }),
        ),
    [state.professionals, professionalId, today, horizon, language],
  );
  const byStatus = {
    approved: 0,
    pending: 0,
    rejected: 0,
    expired: 0,
    action: 0,
  };
  const byType = { "business-registration": 0, license: 0, insurance: 0, permit: 0, other: 0 };
  for (const row of rows) {
    byStatus[row.status]++;
    byType[row.type]++;
  }
  const normalized = normalize(search);
  const within = (row: Row, span: number) =>
    row.validity.days !== undefined &&
    row.validity.days >= 0 &&
    row.validity.days <= span;
  const filtered = rows
    .filter(
      (row) =>
        (!type || row.type === type) &&
        (!status || row.status === status) &&
        (!days || within(row, days)) &&
        normalize(
          [
            row.title,
            row.document.reference,
            row.person.name,
            row.person.fur,
            row.document.details?.issuer,
          ].join(" "),
        ).includes(normalized),
    )
    .sort(
      (a, b) =>
        Number(b.document.id === documentId) - Number(a.document.id === documentId) ||
        (a.validity.days ?? Infinity) - (b.validity.days ?? Infinity) ||
        a.title.localeCompare(b.title, "es"),
    );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize);
  const picked = visible.find((row) => row.id === selected) ?? visible[0];
  const targets = Object.values(checked);
  const historyRows =
    history?.filter((row) =>
      normalize(
        [
          row.title,
          row.reference,
          row.professional,
          row.reviewer,
          row.note,
          credentialDecisionLabel(row.decision, language),
        ].join(" "),
      ).includes(normalize(historySearch)),
    ) ?? [];

  function clearSelection() {
    setPage(0);
    setChecked({});
  }
  function setExpiry(span: number) {
    setTab("documents");
    setType("");
    setStatus("");
    setDays(span);
    setFilters(true);
    clearSelection();
  }
  async function run(body: Record<string, unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await apiRequest(endpoint, body);
      setNotice(message);
      setHistoryVersion((version) => version + 1);
      if (body.action === "review") setChecked({});
      if (body.action === "alerts") {
        setSettings(false);
        setWindowDays("");
      }
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function review(
    decision: CredentialDecision,
    note: string,
    documents: Target[],
  ) {
    void run(
      { action: "review", decision, note, documents },
      documents.length === 1
        ? credentialDecisionLabel(decision, language) + "."
        : "Decisión registrada y comunicada en el panel para " +
            documents.length +
            " documentos.",
    );
  }
  function download(format: "pdf" | "xlsx") {
    setExporting(true);
    setError("");
    const reports = tab === "history";
    void exportDirectory({
      title: reports ? "Bitácora documental" : "Verificación documental",
      file: reports
        ? "home-connect-bitacora-documental"
        : "home-connect-documentos",
      format,
      columns: reports
        ? [
            ["Fecha", 22],
            ["Documento", 30],
            ["Folio", 18],
            ["Contratista", 27],
            ["Revisor", 22],
            ["Decisión", 25],
            ["Observación", 35],
          ]
        : [
            ["Folio", 18],
            ["Contratista", 28],
            ["Documento", 32],
            ["Tipo", 16],
            ["Vencimiento", 17],
            ["Estado", 23],
          ],
      rows: reports
        ? historyRows.map((row) => [
            datetime.format(new Date(row.at)),
            row.title,
            row.reference,
            row.professional,
            row.reviewer,
            credentialDecisionLabel(row.decision, language),
            row.note,
          ])
        : filtered.map((row) => [
            row.document.reference,
            row.person.name,
            row.title,
            types[row.type].singular,
            row.document.details?.expiresOn ?? "—",
            row.document.review?.decision === "correction"
              ? "Corrección solicitada"
              : statuses[row.status].badge,
          ]),
    })
      .catch(() => setError("No se pudo generar el reporte."))
      .finally(() => setExporting(false));
  }

  return (
    <div className="owner-admin verification-dashboard">
      <h1 className="owner-admin-title">
        <PiFileText /> Verificación documental
      </h1>
      <p className="owner-intro">
        Revisa licencias, seguros, permisos y otros documentos registrados en el
        directorio.
      </p>
      {professionalId && (
        <a
          className="adm-button verify-clear-scope"
          href={linkTo("verifications")}
        >
          Ver todos los contratistas
        </a>
      )}
      {expiryView && (
        <p className="verify-note">
          Licencias por vencer dentro de {horizon} días.
        </p>
      )}
      <div className="adm-metrics exec-metrics">
        <div className="adm-metric" data-color="blue">
          <PiFileText />
          <strong>{number.format(rows.length)}</strong>
          <span>Documentos totales</span>
        </div>
        {statusKeys.map((key) => {
          const Icon = statuses[key].icon;
          return (
            <button
              className="adm-metric"
              type="button"
              key={key}
              data-color={
                {
                  approved: "green",
                  pending: "gold",
                  rejected: "red",
                  expired: "muted",
                  action: "purple",
                }[key]
              }
              aria-pressed={status === key && tab === "documents"}
              onClick={() => {
                setTab("documents");
                setStatus(status === key ? "" : key);
                clearSelection();
              }}
            >
              <Icon />
              <strong>{number.format(byStatus[key])}</strong>
              <span>{statuses[key].label}</span>
            </button>
          );
        })}
      </div>
      <div className="owner-toolbar">
        <div
          className="owner-tabs"
          role="group"
          aria-label="Secciones de verificación"
        >
          <button
            className="adm-button"
            aria-pressed={tab === "documents"}
            onClick={() => setTab("documents")}
          >
            Documentos
          </button>
          <button
            className="adm-button"
            aria-pressed={tab === "history"}
            onClick={() => setTab("history")}
          >
            Bitácora
          </button>
        </div>
        <div className="owner-controls">
          <input
            type="search"
            aria-label={
              tab === "documents" ? "Buscar documento" : "Buscar en la bitácora"
            }
            placeholder={
              tab === "documents"
                ? "Documento, contratista o folio…"
                : "Contratista, decisión o folio…"
            }
            value={tab === "documents" ? search : historySearch}
            onChange={(event) => {
              if (tab === "history") setHistorySearch(event.target.value);
              else {
                setSearch(event.target.value);
                clearSelection();
              }
            }}
          />
          {tab === "documents" && (
            <button
              className="adm-button"
              aria-controls="verification-filters"
              aria-expanded={filters}
              onClick={() => setFilters(!filters)}
            >
              <PiFunnel /> Filtros
            </button>
          )}
        </div>
      </div>
      {tab === "documents" && (
        <>
          <div
            className="owner-tabs"
            role="group"
            aria-label="Tipo de documento"
          >
            <button
              className="adm-button"
              aria-pressed={!type}
              onClick={() => {
                setType("");
                clearSelection();
              }}
            >
              Todos ({number.format(rows.length)})
            </button>
            {typeKeys.map((key) => (
              <button
                className="adm-button"
                key={key}
                aria-pressed={type === key}
                onClick={() => {
                  setType(key);
                  clearSelection();
                }}
              >
                {types[key].name} ({number.format(byType[key])})
              </button>
            ))}
          </div>
          <div
            className="adm-filters owner-filters"
            hidden={!filters}
            id="verification-filters"
          >
            <label>
              Estado
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as Status | "");
                  clearSelection();
                }}
              >
                <option value="">Todos los estados</option>
                {statusKeys.map((key) => (
                  <option key={key} value={key}>
                    {statuses[key].label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Vencimiento
              <select
                value={days}
                onChange={(event) => {
                  setDays(Number(event.target.value));
                  clearSelection();
                }}
              >
                <option value={0}>Cualquier fecha</option>
                {[...new Set([7, 30, 60, horizon])]
                  .sort((a, b) => a - b)
                  .map((value) => (
                    <option key={value} value={value}>
                      Próximos {value} días
                    </option>
                  ))}
              </select>
            </label>
            <button
              className="adm-button"
              onClick={() => {
                setType("");
                setStatus("");
                setDays(0);
                setSearch("");
                clearSelection();
              }}
            >
              Limpiar filtros
            </button>
          </div>
        </>
      )}
      <div className="owner-shortcuts">
        {tab === "documents" && mayReview && (
          <>
            <button
              className="adm-button"
              aria-pressed={batch}
              onClick={() => {
                setBatch(!batch);
                setChecked({});
              }}
            >
              <PiStack /> {batch ? "Cerrar revisión masiva" : "Revisión masiva"}
            </button>
            <button
              className="adm-button"
              aria-expanded={settings}
              onClick={() => setSettings(!settings)}
            >
              <PiCalendar /> Configurar alertas
            </button>
          </>
        )}
        <button
          className="adm-button"
          disabled={
            exporting ||
            !(tab === "history" ? historyRows.length : filtered.length)
          }
          onClick={() => download("xlsx")}
        >
          <PiDownloadSimple /> Exportar Excel
        </button>
        <button
          className="adm-button"
          disabled={
            exporting ||
            !(tab === "history" ? historyRows.length : filtered.length)
          }
          onClick={() => download("pdf")}
        >
          <PiDownloadSimple /> Exportar PDF
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {tab === "documents" && settings && mayReview && (
        <AdminPanel title="Alertas de vencimiento" icon={<PiCalendar />}>
          <form
            className="adm-form"
            onSubmit={(event) => {
              event.preventDefault();
              void run(
                { action: "alerts", days: Number(windowDays || horizon) },
                "Plazo de alertas actualizado.",
              );
            }}
          >
            <label>
              Días de anticipación
              <input
                required
                type="number"
                min={1}
                max={90}
                value={windowDays || horizon}
                onChange={(event) => setWindowDays(event.target.value)}
              />
            </label>
            <p>El plazo se aplica a las alertas en el panel del contratista.</p>
            <div className="adm-form-actions">
              <button className="adm-button primary" disabled={busy}>
                Guardar alertas
              </button>
            </div>
          </form>
        </AdminPanel>
      )}
      {tab === "documents" && batch && mayReview && (
        <AdminPanel title="Revisión masiva de documentos" icon={<PiStack />}>
          <p>
            Selecciona hasta {maxBatch} documentos en revisión para aplicarles
            la misma decisión.
          </p>
          {targets.length ? (
            <DecisionForm
              busy={busy}
              review={(decision, note) => review(decision, note, targets)}
            >
              <strong>{targets.length} seleccionados</strong>
            </DecisionForm>
          ) : null}
        </AdminPanel>
      )}
      {tab === "documents" && (
        <div className="verification-main">
          <AdminPanel
            title={
              status === "pending"
                ? "Documentos en revisión"
                : "Listado de documentos"
            }
            icon={<PiFileText />}
          >
            <AdminTable
              headings={[
                ...(batch && mayReview ? ["Selección"] : []),
                "Folio",
                "Contratista",
                "Documento",
                "Vencimiento",
                "Estado",
                "Acciones",
              ]}
              empty="No hay documentos para esta selección."
              rows={visible.map((row) => [
                ...(batch && mayReview
                  ? [
                      row.status === "pending" ? (
                        <input
                          type="checkbox"
                          aria-label={"Seleccionar " + row.title}
                          checked={Boolean(checked[row.id])}
                          disabled={
                            busy ||
                            (!checked[row.id] && targets.length >= maxBatch)
                          }
                          onChange={(event) => {
                            const add = event.target.checked;
                            setChecked((previous) => {
                              const next = { ...previous };
                              if (add) next[row.id] = targetOf(row);
                              else delete next[row.id];
                              return next;
                            });
                          }}
                        />
                      ) : (
                        "—"
                      ),
                    ]
                  : []),
                row.document.reference || "—",
                row.person.name,
                <button
                  className="verify-row-title"
                  aria-pressed={picked?.id === row.id}
                  onClick={() => setSelected(row.id)}
                >
                  {row.title}
                  <small>{types[row.type].singular}</small>
                </button>,
                row.document.details?.expiresOn || "—",
                <StatusBadge row={row} />,
                <button
                  className="adm-button"
                  aria-label={"Ver detalle de " + row.title}
                  onClick={() => {
                    setSelected(row.id);
                    document.getElementById("verification-detail")?.focus();
                  }}
                >
                  Ver detalle
                </button>,
              ])}
            />
            {filtered.length > 0 && (
              <div className="owner-pagination">
                <span aria-live="polite">
                  {current * pageSize + 1}–
                  {Math.min((current + 1) * pageSize, filtered.length)} de{" "}
                  {number.format(filtered.length)}
                </span>
                <button
                  className="adm-button"
                  disabled={!current}
                  onClick={() => setPage(current - 1)}
                >
                  Anterior
                </button>
                <button
                  className="adm-button"
                  disabled={current >= pages - 1}
                  onClick={() => setPage(current + 1)}
                >
                  Siguiente
                </button>
              </div>
            )}
          </AdminPanel>
          <div id="verification-detail" tabIndex={-1}>
            <AdminPanel title="Detalle del documento" icon={<PiFileText />}>
              {picked ? (
                <Detail
                  key={
                    picked.id + ":" + (picked.document.details?.revision ?? "")
                  }
                  row={picked}
                  language={language}
                  mayReview={mayReview}
                  busy={busy}
                  review={review}
                />
              ) : (
                <p>Selecciona un documento para ver sus datos.</p>
              )}
            </AdminPanel>
          </div>
        </div>
      )}
      {tab === "history" && (
        <AdminPanel title="Bitácora de decisiones" icon={<PiClock />}>
          {historyError && (
            <p role="alert">
              {historyError}{" "}
              <button
                className="adm-button"
                onClick={() => setHistoryVersion((version) => version + 1)}
              >
                Reintentar
              </button>
            </p>
          )}
          {!history && !historyError && (
            <p role="status">Cargando decisiones…</p>
          )}
          {history && (
            <>
              <p>Últimas 300 decisiones registradas.</p>
              <AdminTable
                headings={[
                  "Fecha y hora",
                  "Contratista / documento",
                  "Folio",
                  "Revisor",
                  "Decisión",
                  "Observación",
                ]}
                empty="No hay decisiones para esta búsqueda."
                rows={historyRows.map((row) => [
                  datetime.format(new Date(row.at)),
                  <>
                    <b>{row.professional}</b>
                    <small>{row.title}</small>
                  </>,
                  row.reference || "—",
                  row.reviewer,
                  credentialDecisionLabel(row.decision, language),
                  row.note || "—",
                ])}
              />
            </>
          )}
        </AdminPanel>
      )}
      <div className="owner-analytics">
        <AdminPanel title="Estado de la documentación" icon={<PiStack />}>
          <Donut
            total={rows.length}
            caption="Documentos"
            segments={statusKeys.map((key) => ({
              label: statuses[key].label,
              count: byStatus[key],
              color: statuses[key].color,
            }))}
            language={language}
          />
        </AdminPanel>
        <AdminPanel title="Documentos por tipo" icon={<PiFileText />}>
          <ul className="verify-breakdown">
            {typeKeys.map((key) => (
              <li key={key}>
                <span>{types[key].name}</span>
                <progress
                  max={Math.max(1, rows.length)}
                  value={byType[key]}
                  style={{ accentColor: types[key].color }}
                  aria-label={types[key].name}
                />
                <b>
                  {ratio.format(rows.length ? byType[key] / rows.length : 0)}
                </b>
              </li>
            ))}
          </ul>
        </AdminPanel>
        <AdminPanel title="Vencimientos próximos" icon={<PiCalendar />}>
          <ul className="verify-due">
            {[7, 30, 60].map((value) => (
              <li key={value}>
                <button
                  type="button"
                  className="adm-button"
                  onClick={() => setExpiry(value)}
                >
                  <PiCalendar />{" "}
                  {number.format(
                    rows.filter((row) => within(row, value)).length,
                  )}{" "}
                  en {value} días
                </button>
              </li>
            ))}
          </ul>
          <small>Los plazos incluyen los documentos que vencen hoy.</small>
        </AdminPanel>
      </div>
    </div>
  );
}
