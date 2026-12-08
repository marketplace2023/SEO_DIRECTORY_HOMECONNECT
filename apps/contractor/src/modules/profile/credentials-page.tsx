import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  PiCalendarBlank,
  PiCheckCircle,
  PiClock,
  PiFileText,
  PiFunnel,
  PiPlus,
  PiSealCheck,
  PiShieldCheck,
  PiWarningCircle,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { CredentialBadgeIcon } from "@/components/credential-badge-icon";
import { readFileData } from "@/components/ecosystem/attachments-panel";
import { CredentialFile } from "@/components/ecosystem/credential-file";
import { copy, EvidenceBadge } from "@/components/ecosystem/primitives";
import {
  credentialAlerts,
  credentialDecisionLabel,
  defaultCredentialAlertDays,
  credentialIsVerified,
  credentialKinds,
  credentialValidity,
  verificationBadgeKinds,
  verificationBadgeNames,
  verifiedBadgeKinds,
  type Credential,
  type VerificationBadgeKind,
} from "@/domain/credentials";
import { useStore } from "@/domain/store";
import { normalize, type Language } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import "../projects/projects-page.css";
import "./credentials-page.css";

const endpoint = "/api/files/credentials";
const base = "#/workspace/contractor/credentials";
type PrivateFile = { id: string; name: string; purpose: string };
type Editor = { id: string; document?: Credential };
type Validity = ReturnType<typeof credentialValidity>["status"];
const tones = {
  current: "#2f853b",
  expiring: "#e7af24",
  expired: "#c52830",
  upcoming: "#3678b5",
  unknown: "#cdd3db",
};

function Panel({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="cp-panel">
      <h2>
        {icon}
        {title}
      </h2>
      <div className="cp-pad cp-flow">{children}</div>
    </section>
  );
}

export function CredentialsPage({
  language,
  initialId,
  today,
}: {
  language: Language;
  initialId?: string;
  today: string;
}) {
  const t = copy(language);
  const { state, professionalId, send } = useStore();
  const { user } = useAuth();
  const person = state.professionals.find(
    (entry) => entry.id === professionalId,
  );
  const canManage =
    user?.professionalId === professionalId && user.emailVerified;
  const documents = person?.credentials ?? [];
  const horizon = state.credentialAlertDays ?? defaultCredentialAlertDays;
  const [kind, setKind] = useState("");
  const [filter, setFilter] = useState("");
  const [review, setReview] = useState("");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState(initialId ?? "");
  const [editor, setEditor] = useState<Editor>();
  const [editorKind, setEditorKind] = useState("");
  const documentDetail = useRef<HTMLDivElement>(null);
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [files, setFiles] = useState<PrivateFile[]>([]);
  const [filesError, setFilesError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!canManage) return;
    let active = true;
    setFilesError("");
    void apiRequest<{ files: PrivateFile[] }>(
      "/api/files?" + new URLSearchParams({ target: professionalId }),
    )
      .then((data) => {
        if (active)
          setFiles(data.files.filter((file) => file.purpose === "credential"));
      })
      .catch(() => {
        if (active)
          setFilesError(
            copy(language)(
              "No se pudo cargar la lista de archivos.",
              "Could not load the file list.",
            ),
          );
      });
    return () => {
      active = false;
    };
  }, [canManage, professionalId, version, language]);

  const kinds = {
    "business-registration": t("Registro empresarial", "Business registration"),
    license: t("Licencia", "License"),
    insurance: t("Seguro", "Insurance"),
    permit: t("Permiso", "Permit"),
  };
  const sections = [
    ["", t("Mis documentos", "My documents")],
    [
      "business-registration",
      t("Registros empresariales", "Business registrations"),
    ],
    ["license", t("Licencias", "Licenses")],
    ["insurance", t("Seguros", "Insurance")],
    ["permit", t("Permisos", "Permits")],
  ] as const;
  const statuses = {
    current: t("Vigente", "Current"),
    expiring: t("Por vencer", "Expiring soon"),
    expired: t("Vencido", "Expired"),
    upcoming: t("Por iniciar", "Not yet effective"),
    unknown: t("Sin fechas", "No dates"),
  };
  function kindOf(document: Credential) {
    if (document.details) return document.details.kind;
    const label = normalize(document.name.es + " " + document.name.en);
    if (/seguro|insurance/.test(label)) return "insurance";
    if (/licencia|license/.test(label)) return "license";
    if (/permiso|permit/.test(label)) return "permit";
    return undefined;
  }
  function kindLabel(document: Credential) {
    const value = kindOf(document);
    return value ? kinds[value] : t("Credencial", "Credential");
  }
  const date = (value?: string) =>
    value
      ? new Intl.DateTimeFormat(language, {
          dateStyle: "medium",
          timeZone: "UTC",
        }).format(new Date(value))
      : "—";
  const rows = documents.filter(
    (document) =>
      (!kind || kindOf(document) === kind) &&
      (!filter ||
        credentialValidity(document, today, horizon).status === filter) &&
      (!review || document.status === review) &&
      normalize(
        [
          document.name[language],
          document.reference,
          document.details?.issuer,
          kindLabel(document),
        ].join(" "),
      ).includes(normalize(query.trim())),
  );
  const active = rows.find((document) => document.id === selected) ?? rows[0];
  const alerts = credentialAlerts(documents, today, horizon);
  const counts = {
    current: 0,
    expiring: 0,
    expired: 0,
    upcoming: 0,
    unknown: 0,
  };
  for (const document of documents)
    counts[credentialValidity(document, today, horizon).status]++;
  const dated = documents.length - counts.unknown;
  const percentage = dated
    ? Math.round(((counts.current + counts.expiring) / dated) * 100)
    : undefined;
  const verified = documents.filter((document) =>
    credentialIsVerified(document, today),
  ).length;
  const verifiedBadges = verifiedBadgeKinds(documents, today);
  const listed =
    verifiedBadges.length > 0 && person?.publication === "published";
  const file = files.find((item) => item.id === active?.details?.fileId);
  const loose = files.filter(
    (item) =>
      !documents.some((document) => document.details?.fileId === item.id),
  );

  function badge(document: Credential) {
    const validity = credentialValidity(document, today, horizon).status;
    return (
      <span className="cp-badge lc-badge" data-validity={validity}>
        {statuses[validity]}
      </span>
    );
  }
  function edit(document?: Credential, badgeKind?: VerificationBadgeKind) {
    setError("");
    setNotice("");
    setRemove(false);
    setEditorKind(badgeKind ?? (document && kindOf(document)) ?? "");
    setEditor({ id: document?.id ?? crypto.randomUUID(), document });
  }
  function choose(id: string) {
    setSelected(id);
    setRemove(false);
    setEditor(undefined);
  }
  function resetFilters() {
    setKind("");
    setFilter("");
    setReview("");
    setQuery("");
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const input = new FormData(event.currentTarget);
    const file = input.get("file");
    const issuedOn = String(input.get("issuedOn"));
    const expiresOn = String(input.get("expiresOn") || "");
    if (
      (expiresOn && issuedOn > expiresOn) ||
      (file instanceof File && file.size > 5 * 1024 * 1024)
    ) {
      setError(
        expiresOn && issuedOn > expiresOn
          ? t(
              "El vencimiento debe ser igual o posterior a la emisión.",
              "The expiry must be on or after the issue date.",
            )
          : t("Elige un archivo de hasta 5 MB.", "Choose a file up to 5 MB."),
      );
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(endpoint, {
        action: "save",
        id: editor.id,
        revision: editor.document?.details?.revision,
        kind: input.get("kind"),
        title: input.get("title"),
        reference: input.get("reference"),
        issuer: input.get("issuer"),
        issuedOn,
        expiresOn: expiresOn || undefined,
        ...(file instanceof File && file.size
          ? {
              file: {
                name: file.name.slice(0, 120),
                data: await readFileData(file),
              },
            }
          : {}),
      });
      resetFilters();
      choose(editor.id);
      setVersion((value) => value + 1);
      setNotice(
        t(
          "Documento guardado y enviado a revisión.",
          "Document saved and submitted for review.",
        ),
      );
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function deleteDocument(document: Credential) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiRequest(endpoint, {
        action: "delete",
        id: document.id,
        revision: document.details?.revision,
      });
      choose("");
      setVersion((value) => value + 1);
      setNotice(t("Documento eliminado.", "Document deleted."));
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const metrics = [
    [
      PiFileText,
      t("Documentos totales", "Total documents"),
      documents.length,
      "unknown",
    ],
    [
      PiCheckCircle,
      t(
        `Vigentes · más de ${horizon} días`,
        `Current · more than ${horizon} days`,
      ),
      counts.current,
      "current",
    ],
    [
      PiClock,
      t(
        `Por vencer · hasta ${horizon} días`,
        `Expiring · within ${horizon} days`,
      ),
      counts.expiring,
      "expiring",
    ],
    [PiWarningCircle, t("Vencidos", "Expired"), counts.expired, "expired"],
    [
      PiShieldCheck,
      t("Vigencia documental", "Document validity"),
      percentage === undefined ? "—" : percentage + "%",
      "current",
    ],
    [
      PiSealCheck,
      t("Credenciales verificadas", "Verified credentials"),
      verified,
      "upcoming",
    ],
  ] as const;
  let edge = 0;
  const slices = (Object.keys(tones) as Validity[])
    .filter((value) => value !== "unknown" && counts[value])
    .map((value) => {
      const start = edge;
      edge += (counts[value] / dated) * 100;
      return tones[value] + " " + start + "% " + edge + "%";
    });
  const registered = editor?.document;
  const editorBadgeKind = verificationBadgeKinds.find(
    (key) => key === editorKind,
  );
  return (
    <section className="cp-page lc-page">
      <header className="cp-title">
        <PiShieldCheck aria-hidden="true" />
        <h1>{t("Licencias y seguros", "Licenses and insurance")}</h1>
        {canManage && (
          <button
            className="cp-button"
            type="button"
            disabled={busy}
            onClick={() => edit()}
          >
            <PiPlus aria-hidden="true" />
            {t("Registrar documento", "Register document")}
          </button>
        )}
      </header>
      <p>
        {t(
          "Gestiona tu registro empresarial, seguros, licencias y permisos. Adjunta los documentos que quieras enviar a verificación.",
          "Manage your business registration, insurance, licenses and permits. Attach the documents you want to submit for verification.",
        )}
      </p>
      {!canManage && (
        <p>
          {t(
            "Selecciona el perfil vinculado a tu cuenta con correo confirmado para gestionar archivos.",
            "Select your verified account's linked profile to manage files.",
          )}
        </p>
      )}
      {notice && (
        <p role="status" className="lc-notice">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="lc-notice">
          {error}
        </p>
      )}
      {filesError && (
        <p role="alert">
          {filesError}{" "}
          <button className="cp-button" onClick={() => setVersion(version + 1)}>
            {t("Reintentar", "Retry")}
          </button>
        </p>
      )}
      <div className="cp-metrics lc-metrics">
        {metrics.map(([Icon, label, value, color]) => (
          <div key={label} data-validity={color}>
            <Icon aria-hidden="true" />
            <span>
              <strong>{value}</strong>
              {label}
            </span>
          </div>
        ))}
      </div>
      <Panel
        title={t(
          "Documentos para insignias de verificación",
          "Documents for verification badges",
        )}
        icon={<PiSealCheck aria-hidden="true" />}
      >
        <ul className="lc-verification-grid">
          {verificationBadgeKinds.map((key) => {
            const related = documents.filter(
              (document) => document.details?.kind === key,
            );
            const approved = verifiedBadges.includes(key);
            const pending = related.find(
              (document) => document.status === "pending",
            );
            const document =
              pending ??
              related.find((item) =>
                verifiedBadgeKinds([item], today).includes(key),
              ) ??
              related.at(-1);
            const name = verificationBadgeNames[key][language];
            const status = approved
              ? t("Verificado", "Verified")
              : pending
                ? t("En revisión", "Under review")
                : document
                  ? t("Sin verificar", "Unverified")
                  : t("Sin documento", "No document");
            return (
              <li key={key} data-verified={approved}>
                <strong>
                  <CredentialBadgeIcon kind={key} /> {name}
                </strong>
                <span>{status}</span>
                {document ? (
                  <button
                    type="button"
                    className="cp-link"
                    onClick={() => {
                      resetFilters();
                      choose(document.id);
                      requestAnimationFrame(() =>
                        documentDetail.current?.scrollIntoView({
                          block: "nearest",
                        }),
                      );
                    }}
                  >
                    {t(`Ver documento de ${name}`, `View ${name} document`)}
                  </button>
                ) : (
                  canManage && (
                    <button
                      type="button"
                      className="cp-button"
                      disabled={busy}
                      onClick={() => edit(undefined, key)}
                    >
                      {t(`Cargar ${name}`, `Upload ${name}`)}
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      </Panel>
      {canManage && editor && (
        <Panel
          title={
            registered
              ? t("Actualizar documento", "Update document")
              : t("Nuevo documento", "New document")
          }
          icon={<PiFileText aria-hidden="true" />}
        >
          <form
            key={editor.id}
            className="cp-flow cp-form lc-editor"
            onSubmit={(event) => void save(event)}
          >
            <label>
              {t("Nombre del documento", "Document name")}
              <input
                autoFocus
                name="title"
                defaultValue={
                  registered?.name[language] ??
                  (editorBadgeKind && kinds[editorBadgeKind])
                }
                required
                minLength={2}
                maxLength={120}
              />
            </label>
            <label>
              {t("Tipo", "Type")}
              <select
                name="kind"
                value={editorKind}
                onChange={(event) => setEditorKind(event.currentTarget.value)}
                required
              >
                <option value="">
                  {t("Selecciona un tipo", "Choose a type")}
                </option>
                {credentialKinds.map((key) => (
                  <option key={key} value={key}>
                    {kinds[key]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Número o folio", "Number or reference")}
              <input
                name="reference"
                defaultValue={registered?.reference}
                required
                maxLength={150}
              />
            </label>
            <label>
              {t("Entidad emisora", "Issuer")}
              <input
                name="issuer"
                defaultValue={registered?.details?.issuer}
                required
                minLength={2}
                maxLength={120}
              />
            </label>
            <label>
              {t("Fecha de emisión", "Issue date")}
              <input
                type="date"
                name="issuedOn"
                defaultValue={registered?.details?.issuedOn}
                required
              />
            </label>
            <label>
              {editorKind === "business-registration"
                ? t("Fecha de vencimiento (opcional)", "Expiry date (optional)")
                : t("Fecha de vencimiento", "Expiry date")}
              <input
                type="date"
                name="expiresOn"
                defaultValue={registered?.details?.expiresOn}
                required={editorKind !== "business-registration"}
              />
            </label>
            <label>
              {registered?.details
                ? t("Reemplazar archivo", "Replace file")
                : t("Archivo del documento", "Document file")}
              <input
                type="file"
                name="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                required={!registered?.details}
              />
              <small>
                {t(
                  "PDF, JPEG, PNG o WebP · Hasta 5 MB · Acceso privado",
                  "PDF, JPEG, PNG or WebP · Up to 5 MB · Private access",
                )}
              </small>
            </label>
            <div className="cp-actions">
              <button className="cp-button cp-primary" disabled={busy}>
                {t("Guardar y enviar a revisión", "Save and submit for review")}
              </button>
              <button
                type="button"
                className="cp-button"
                disabled={busy}
                onClick={() => {
                  setEditor(undefined);
                  setError("");
                }}
              >
                {t("Cancelar", "Cancel")}
              </button>
            </div>
          </form>
        </Panel>
      )}
      <div className="cp-actions">
        {sections.map(([value, label]) => (
          <button
            type="button"
            key={label}
            className="cp-button"
            aria-pressed={kind === value}
            disabled={busy}
            onClick={() => {
              setKind(value);
              setRemove(false);
            }}
          >
            {label} (
            {value
              ? documents.filter((document) => kindOf(document) === value)
                  .length
              : documents.length}
            )
          </button>
        ))}
        <label className="cp-search">
          <input
            aria-label={t("Buscar documento", "Search documents")}
            placeholder={t(
              "Documento, folio o entidad…",
              "Document, number or issuer…",
            )}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setRemove(false);
            }}
          />
        </label>
        <button
          type="button"
          className="cp-button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <PiFunnel aria-hidden="true" />
          {t("Filtros", "Filters")}
        </button>
      </div>
      {expanded && (
        <div className="cp-actions lc-filters">
          <label>
            {t("Vigencia", "Validity")}{" "}
            <select
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
                setRemove(false);
              }}
            >
              <option value="">{t("Todas", "All")}</option>
              {Object.entries(statuses).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Revisión", "Review")}{" "}
            <select
              value={review}
              onChange={(event) => {
                setReview(event.target.value);
                setRemove(false);
              }}
            >
              <option value="">{t("Todos los estados", "All statuses")}</option>
              <option value="pending">
                {t("En revisión", "Under review")}
              </option>
              <option value="verified">{t("Verificado", "Verified")}</option>
              <option value="rejected">
                {t("Requiere cambios", "Needs changes")}
              </option>
              <option value="declared">{t("Declarado", "Declared")}</option>
            </select>
          </label>
          <button
            type="button"
            className="cp-button"
            onClick={() => {
              resetFilters();
              setRemove(false);
            }}
          >
            {t("Limpiar filtros", "Clear filters")}
          </button>
        </div>
      )}
      <div className="cp-main lc-main">
        <Panel
          title={t(
            "Listado de licencias, permisos y seguros",
            "Licenses, permits and insurance",
          )}
          icon={<PiFileText aria-hidden="true" />}
        >
          {rows.length ? (
            <div className="cp-scroll">
              <table className="cp-table lc-table">
                <thead>
                  <tr>
                    {[
                      t("Documento", "Document"),
                      t("Tipo", "Type"),
                      t("Folio", "Number"),
                      t("Vence", "Expires"),
                      t("Estado", "Status"),
                    ].map((label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((document) => (
                    <tr
                      key={document.id}
                      data-selected={active?.id === document.id}
                    >
                      <td>
                        <button
                          type="button"
                          className="cp-link"
                          aria-pressed={active?.id === document.id}
                          disabled={busy}
                          onClick={() => choose(document.id)}
                        >
                          {document.name[language]}
                        </button>
                      </td>
                      <td>{kindLabel(document)}</td>
                      <td>{document.reference || "—"}</td>
                      <td>{date(document.details?.expiresOn)}</td>
                      <td>{badge(document)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>
              {t(
                "No hay documentos para esta selección.",
                "No documents for this selection.",
              )}
            </p>
          )}
        </Panel>
        <Panel
          title={t("Detalle del documento", "Document details")}
          icon={<PiShieldCheck aria-hidden="true" />}
        >
          {active ? (
            <div className="cp-flow" key={active.id} ref={documentDetail}>
              <div className="cp-detail-title lc-detail">
                <h3>{active.name[language]}</h3>
                {badge(active)}
              </div>
              <dl className="cp-facts">
                {[
                  [t("Tipo", "Type"), kindLabel(active)],
                  [
                    t("Número o folio", "Number or reference"),
                    active.reference || "—",
                  ],
                  [
                    t("Entidad emisora", "Issuer"),
                    active.details?.issuer || "—",
                  ],
                  [
                    t("Fecha de emisión", "Issue date"),
                    date(active.details?.issuedOn),
                  ],
                  [
                    t("Fecha de vencimiento", "Expiry date"),
                    date(active.details?.expiresOn),
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
                <div>
                  <dt>{t("Revisión", "Review")}</dt>
                  <dd>
                    <EvidenceBadge language={language} status={active.status} />
                    {active.review && (
                      <small>
                        {" "}
                        {credentialDecisionLabel(
                          active.review.decision,
                          language,
                        )}
                      </small>
                    )}
                  </dd>
                </div>
              </dl>
              {active.note && <p className="lc-notice">{active.note}</p>}
              {active.details && canManage && (
                <CredentialFile
                  key={active.details.fileId}
                  id={active.details.fileId}
                  title={active.name[language]}
                  name={file?.name}
                  language={language}
                />
              )}
              {canManage && (
                <div className="cp-actions">
                  <button
                    className="cp-button cp-primary"
                    type="button"
                    disabled={busy}
                    onClick={() => edit(active)}
                  >
                    {t("Actualizar documento", "Update document")}
                  </button>
                  <button
                    className="cp-button"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRemove(!remove);
                      setEditor(undefined);
                    }}
                  >
                    {t("Eliminar", "Delete")}
                  </button>
                </div>
              )}
              {canManage && remove && (
                <div
                  className="cp-flow lc-confirm"
                  role="group"
                  aria-label={t("Confirmar eliminación", "Confirm deletion")}
                >
                  <p>
                    {t(
                      "Se eliminará el registro y su archivo adjunto.",
                      "The record and its attached file will be deleted.",
                    )}
                  </p>
                  <div className="cp-actions">
                    <button
                      className="cp-button cp-primary"
                      type="button"
                      disabled={busy}
                      onClick={() => void deleteDocument(active)}
                    >
                      {t("Eliminar documento", "Delete document")}
                    </button>
                    <button
                      type="button"
                      className="cp-button"
                      disabled={busy}
                      onClick={() => setRemove(false)}
                    >
                      {t("Conservar", "Keep")}
                    </button>
                  </div>
                </div>
              )}
              {!active.details && (
                <form
                  className="credential-editor cp-form cp-flow"
                  onSubmit={(event) => {
                    event.preventDefault();
                    send({
                      type: "credential",
                      credentialId: active.id,
                      reference: String(
                        new FormData(event.currentTarget).get("reference"),
                      ).trim(),
                    });
                  }}
                >
                  <h3>{active.name[language]}</h3>
                  <EvidenceBadge language={language} status={active.status} />
                  <label>
                    {t("Referencia del documento", "Document reference")}
                    <input
                      name="reference"
                      required
                      maxLength={150}
                      defaultValue={active.reference}
                    />
                  </label>
                  <button
                    className="cp-button"
                    disabled={active.status === "pending"}
                  >
                    {t("Enviar a revisión", "Submit for review")}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <p>
              {t(
                "Selecciona un documento para ver sus datos y su archivo.",
                "Select a document to view its details and file.",
              )}
            </p>
          )}
        </Panel>
      </div>
      <div className="cp-bottom lc-bottom">
        <Panel
          title={t("Vigencia documental", "Document validity")}
          icon={<PiCheckCircle aria-hidden="true" />}
        >
          <div className="cp-distribution">
            <div
              className="cp-ring"
              style={{
                background: slices.length
                  ? `conic-gradient(${slices.join(",")})`
                  : tones.unknown,
              }}
            >
              <b>{percentage === undefined ? "—" : percentage + "%"}</b>
            </div>
            <ul>
              {(Object.keys(tones) as Validity[]).map((value) => (
                <li key={value}>
                  <i style={{ background: tones[value] }} />
                  {statuses[value]}
                  <b>{counts[value]}</b>
                </li>
              ))}
            </ul>
          </div>
          <p>
            {t(
              "El porcentaje indica cuántos documentos con fechas están vigentes, incluidos los próximos a vencer.",
              "The percentage counts dated documents that are still valid, including those expiring soon.",
            )}
          </p>
        </Panel>
        <Panel
          title={t("Alertas de vencimiento", "Expiry alerts")}
          icon={<PiCalendarBlank aria-hidden="true" />}
        >
          {alerts.length ? (
            <ul className="lc-alerts">
              {alerts.map((document) => {
                const days = credentialValidity(document, today).days!;
                return (
                  <li key={document.id}>
                    <div>
                      <a
                        className="cp-link"
                        href={
                          base +
                          "?" +
                          new URLSearchParams({ document: document.id })
                        }
                        onClick={() => {
                          resetFilters();
                          choose(document.id);
                        }}
                      >
                        {document.name[language]}
                      </a>
                      <small>{date(document.details?.expiresOn)}</small>
                    </div>
                    <span
                      className="cp-badge lc-badge"
                      data-validity={days < 0 ? "expired" : "expiring"}
                    >
                      {days < 0
                        ? t("Vencido", "Expired")
                        : days === 0
                          ? t("Vence hoy", "Expires today")
                          : new Intl.RelativeTimeFormat(language).format(
                              days,
                              "day",
                            )}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p>
              {t(
                `No hay documentos vencidos o por vencer en los próximos ${horizon} días.`,
                `No documents are expired or due in the next ${horizon} days.`,
              )}
            </p>
          )}
        </Panel>
        <Panel
          title={t("Estado de la ficha pública", "Public profile status")}
          icon={<PiSealCheck aria-hidden="true" />}
        >
          <strong>
            {listed
              ? t(
                  "Credenciales verificadas visibles",
                  "Verified credentials visible",
                )
              : t(
                  "Sin credenciales verificadas visibles",
                  "No visible verified credentials",
                )}
          </strong>
          <p>
            {listed
              ? t(
                  "La ficha muestra los distintivos de las credenciales verificadas vigentes.",
                  "The listing shows badges for verified, current credentials.",
                )
              : t(
                  "La ficha debe estar publicada y contar con una credencial verificada vigente para mostrar este distintivo.",
                  "A published profile and a current verified credential are needed to display a badge.",
                )}
          </p>
          <a className="cp-link" href="#/workspace/contractor/profile">
            {t("Abrir perfil público", "Open public profile")}
          </a>
        </Panel>
      </div>
      {canManage && !!loose.length && (
        <Panel
          title={t("Archivos anteriores sin vincular", "Older unlinked files")}
          icon={<PiFileText aria-hidden="true" />}
        >
          {loose.map((file) => (
            <CredentialFile
              key={file.id}
              id={file.id}
              title={file.name}
              name={file.name}
              language={language}
            />
          ))}
        </Panel>
      )}
    </section>
  );
}
