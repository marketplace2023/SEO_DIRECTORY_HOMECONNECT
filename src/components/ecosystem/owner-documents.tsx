import { useEffect, useState, type FormEvent } from "react";
import {
  PiFolder,
  PiFileText,
  PiFilePdf,
  PiImage,
  PiUpload,
  PiDownload,
  PiEye,
  PiPencilSimple,
  PiTrash,
  PiList,
  PiSquaresFour,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import { normalize, type Language } from "@/domain/types";
import { useAuth } from "@/auth/auth-provider";
import { readToken } from "@/auth/auth-client";
import { apiEndpoint } from "@/lib/api";
import { apiRequest } from "@/lib/http";
import { downloadDocument } from "@/lib/contractor-documents";
import { readFileData } from "./attachments-panel";
import { copy } from "./primitives";
import "./owner-documents.css";

const kinds = [
  "contract",
  "plan",
  "estimate",
  "invoice",
  "progress",
  "valuation",
  "other",
] as const;
type Kind = (typeof kinds)[number];
type Doc = {
  id: string;
  name: string;
  targetId: string;
  category?: Kind;
  purpose: string;
  mime: string;
  size: number;
  createdAt: string;
};
async function retrieve(id: string, signal?: AbortSignal) {
  const r = await fetch(apiEndpoint("/media/" + encodeURIComponent(id)), {
    headers: { Authorization: "Bearer " + readToken() },
    signal,
  });
  if (!r.ok) throw Error();
  return r.blob();
}
function Preview({ doc, language }: { doc: Doc; language: Language }) {
  const [url, setUrl] = useState(""),
    [failed, setFailed] = useState(false),
    t = copy(language);
  useEffect(() => {
    const controller = new AbortController();
    let object = "";
    retrieve(doc.id, controller.signal)
      .then((b) => {
        if (!controller.signal.aborted) {
          object = URL.createObjectURL(b);
          setUrl(object);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (object) URL.revokeObjectURL(object);
    };
  }, [doc.id]);
  return !url ? (
    <p role="status">
      {failed
        ? t("Vista previa no disponible.", "Preview unavailable.")
        : t("Cargando vista previa…", "Loading preview…")}
    </p>
  ) : doc.mime === "application/pdf" ? (
    <iframe src={url} title={doc.name} />
  ) : doc.mime.startsWith("video/") ? (
    <video controls src={url} aria-label={doc.name} />
  ) : (
    <img src={url} alt={doc.name} />
  );
}

export function OwnerDocuments({ language }: { language: Language }) {
  const { state } = useStore(),
    { user } = useAuth(),
    t = copy(language);
  const labels = {
    contract: t("Contratos", "Contracts"),
    plan: t("Planos", "Plans"),
    estimate: t("Presupuestos", "Estimates"),
    invoice: t("Facturas", "Invoices"),
    progress: t("Avances e informes", "Progress and reports"),
    valuation: t("Valuaciones", "Valuations"),
    other: t("Otros", "Other"),
  };
  const requests = state.requests,
    ids = JSON.stringify([
      ...requests.map((r) => r.id),
      ...state.projects.map((p) => p.id),
    ]),
    projectRequests = new Map(state.projects.map((p) => [p.id, p.requestId])),
    project = (id: string) =>
      requests.find((r) => r.id === (projectRequests.get(id) ?? id))?.title ??
      id;
  const [docs, setDocs] = useState<Doc[]>([]),
    [revision, setRevision] = useState(0),
    [loading, setLoading] = useState(true),
    [partial, setPartial] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [mode, setMode] = useState<"upload" | "edit" | "delete" | null>(null);
  const [kind, setKind] = useState<Kind | "all">("all"),
    [scope, setScope] = useState(""),
    [query, setQuery] = useState(""),
    [date, setDate] = useState(""),
    [view, setView] = useState("list"),
    [selected, setSelected] = useState("");
  useEffect(() => {
    let live = true;
    setLoading(true);
    Promise.allSettled(
      (JSON.parse(ids) as string[]).map((id) =>
        apiRequest<{ files: Doc[] }>(
          "/api/files?target=" + encodeURIComponent(id),
        ),
      ),
    ).then((rs) => {
      if (!live) return;
      setDocs(
        rs
          .flatMap((r) => (r.status === "fulfilled" ? r.value.files : []))
          .filter((f) =>
            ["request", "reference", "project", "invoice-receipt"].includes(f.purpose),
          )
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
      setPartial(rs.some((r) => r.status === "rejected"));
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [ids, revision]);
  const day = (v: string) =>
    new Intl.DateTimeFormat("sv-SE").format(new Date(v));
  const base = docs.filter(
    (d) =>
      (!scope || scope === (projectRequests.get(d.targetId) ?? d.targetId)) &&
      (!date || date === day(d.createdAt)) &&
      normalize(d.name + " " + project(d.targetId)).includes(
        normalize(query.trim()),
      ),
  );
  const visible = base.filter(
      (d) => kind === "all" || (d.category ?? "other") === kind,
    ),
    active = visible.find((d) => d.id === selected) ?? visible[0];
  const size = (v: number) =>
    v >= 1048576
      ? (v / 1048576).toFixed(1) + " MB"
      : Math.max(1, Math.ceil(v / 1024)) + " KB";
  function open(m: typeof mode) {
    setError("");
    setMode(m);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      if (mode === "upload") {
        const file = data.get("file") as File;
        if (!file?.size || file.size > 5 * 1024 * 1024)
          throw Error(
            t("Elige un archivo de hasta 5 MB.", "Choose a file up to 5 MB."),
          );
        const result = await apiRequest("/api/files", {
          name: String(data.get("name") || file.name).trim() || file.name,
          purpose: "request",
          targetId: data.get("target"),
          category: data.get("category"),
          data: await readFileData(file),
        });
        setScope(String(data.get("target")));
        setSelected(result.id);
        setKind("all");
        setDate("");
        setQuery("");
      } else if (active) {
        await apiRequest("/api/files/manage", {
          action: mode,
          id: active.id,
          name: data.get("name"),
          category: data.get("category"),
        });
        if (mode === "edit") setKind("all");
      }
      setMode(null);
      setRevision((v) => v + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("No se pudo guardar.", "Could not save."),
      );
    } finally {
      setBusy(false);
    }
  }
  async function download(d: Doc) {
    try {
      downloadDocument(await retrieve(d.id), d.name);
    } catch {
      setError(
        t("No se pudo descargar el documento.", "Could not download document."),
      );
    }
  }
  const catSelect = (val: Kind) => (
    <select name="category" defaultValue={val}>
      {kinds.map((k) => (
        <option key={k} value={k}>
          {labels[k]}
        </option>
      ))}
    </select>
  );
  return (
    <section className="owner-docs">
      <header className="od-head">
        <div>
          <h2>
            <PiFolder />
            {t("Documentos", "Documents")}
          </h2>
          <p>
            {t(
              "Consulta y organiza los archivos de tus proyectos.",
              "Browse and organize your project files.",
            )}
          </p>
        </div>
        <div className="od-metrics">
          {(["all", "contract", "plan", "invoice", "other"] as const).map(
            (k) => (
              <div key={k}>
                <PiFileText />
                <span>
                  <b>
                    {k === "all"
                      ? docs.length
                      : docs.filter((d) => (d.category ?? "other") === k)
                          .length}
                  </b>
                  {k === "all"
                    ? t("Documentos totales", "Total documents")
                    : labels[k]}
                </span>
              </div>
            ),
          )}
        </div>
      </header>
      <div className="od-controls">
        <input
          aria-label={t("Buscar documento", "Search documents")}
          placeholder={t(
            "Buscar documento o proyecto…",
            "Search documents or projects…",
          )}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setMode(null);
          }}
        />
        <select
          aria-label={t("Proyecto", "Project")}
          value={scope}
          onChange={(e) => {
            setScope(e.target.value);
            setMode(null);
          }}
        >
          <option value="">{t("Todos los proyectos", "All projects")}</option>
          {requests.map((r) => (
            <option key={r.id} value={r.id}>
              {r.title}
            </option>
          ))}
        </select>
        <input
          type="date"
          aria-label={t("Fecha de carga", "Upload date")}
          value={date}
          onChange={(e) => {
            setDate(e.target.value);
            setMode(null);
          }}
        />
        {requests.length > 0 ? (
          <button className="od-primary" onClick={() => open("upload")}>
            <PiUpload />
            {t("Subir documento", "Upload document")}
          </button>
        ) : (
          <a href="#/workspace/owner/requests?new=1">{t("Crear solicitud", "Create request")}</a>
        )}
      </div>
      {mode === "upload" && (
        <form className="od-form" onSubmit={submit}>
          <label>
            {t("Proyecto", "Project")}
            <select name="target" defaultValue={scope || requests[0]?.id}>
              {requests.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Tipo", "Type")}
            {catSelect(kind === "all" ? "other" : kind)}
          </label>
          <label>
            {t("Nombre opcional", "Optional name")}
            <input name="name" maxLength={120} />
          </label>
          <label>
            {t("Archivo", "File")}
            <input
              type="file"
              name="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              required
            />
          </label>
          <p>
            {t(
              "PDF, JPEG, PNG o WebP de hasta 5 MB. Se comparte con los profesionales elegibles para esta solicitud.",
              "PDF, JPEG, PNG or WebP up to 5 MB. Shared with eligible contractors for this request.",
            )}
          </p>
          <button disabled={busy || !user?.emailVerified}>
            {t("Guardar archivo", "Save file")}
          </button>
          <button type="button" disabled={busy} onClick={() => open(null)}>
            {t("Cancelar", "Cancel")}
          </button>
          {!user?.emailVerified && (
            <small>
              {t(
                "Verifica tu correo para subir archivos.",
                "Verify your email to upload files.",
              )}
            </small>
          )}
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {partial && (
        <p role="alert">
          {t(
            "Algunos archivos no se pudieron cargar.",
            "Some files could not be loaded.",
          )}{" "}
          <button onClick={() => setRevision((v) => v + 1)}>
            {t("Reintentar", "Retry")}
          </button>
        </p>
      )}
      <div className="od-toolbar">
        <div>
          {(["all", ...kinds] as const).map((k) => (
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k);
                setMode(null);
              }}
            >
              {k === "all" ? t("Todos", "All") : labels[k]} (
              {k === "all"
                ? base.length
                : base.filter((d) => (d.category ?? "other") === k).length}
              )
            </button>
          ))}
        </div>
        <div>
          {(
            [
              ["list", PiList, t("Lista", "List")],
              ["cards", PiSquaresFour, t("Tarjetas", "Cards")],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </div>
      {visible.length ? (
        <div className="od-list" data-view={view}>
          {view === "list" && (
            <div className="od-row od-labels">
              {[
                t("Documento", "Document"),
                t("Proyecto", "Project"),
                t("Tipo", "Type"),
                t("Tamaño", "Size"),
                t("Fecha", "Date"),
                t("Acciones", "Actions"),
              ].map((x) => (
                <strong key={x}>{x}</strong>
              ))}
            </div>
          )}
          {visible.map((d) => (
            <article
              key={d.id}
              className="od-row"
              data-active={d.id === active?.id}
            >
              <button
                className="od-title"
                onClick={() => {
                  setSelected(d.id);
                  open(null);
                }}
              >
                {d.mime === "application/pdf" ? <PiFilePdf /> : <PiImage />}
                {d.name}
              </button>
              <span>{project(d.targetId)}</span>
              <span className="od-kind">{labels[d.category ?? "other"]}</span>
              <small>{size(d.size)}</small>
              <small>
                {new Date(d.createdAt).toLocaleDateString(language)}
              </small>
              <div className="od-actions">
                {(
                  [
                    [PiEye, t("Vista previa", "Preview"), null],
                    [PiPencilSimple, t("Editar", "Edit"), "edit"],
                    [PiTrash, t("Eliminar", "Delete"), "delete"],
                  ] as const
                )
                  .filter(([, , m]) => !m || (d.purpose !== "project" && d.purpose !== "invoice-receipt"))
                  .map(([Icon, label, m]) => (
                    <button
                      key={label}
                      aria-label={label + " · " + d.name}
                      title={label}
                      onClick={() => {
                        setSelected(d.id);
                        open(m);
                        document
                          .getElementById("od-preview")
                          ?.scrollIntoView({ block: "nearest" });
                      }}
                    >
                      <Icon />
                    </button>
                  ))}
                <button
                  aria-label={t("Descargar", "Download") + " · " + d.name}
                  title={t("Descargar", "Download")}
                  onClick={() => void download(d)}
                >
                  <PiDownload />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p role="status">
          {loading
            ? t("Cargando documentos…", "Loading documents…")
            : docs.length
              ? t(
                  "Sin documentos para estos filtros.",
                  "No matching documents.",
                )
              : t(
                  "Aún no hay archivos en tus solicitudes.",
                  "Your requests have no files yet.",
                )}
        </p>
      )}
      <div className="od-bottom">
        <section id="od-preview">
          <h3>
            <PiEye />
            {t("Vista previa del documento", "Document preview")}
          </h3>
          {active ? (
            <>
              <strong>{active.name}</strong>
              <small>
                {project(active.targetId)} · {size(active.size)}
              </small>
              {mode === "edit" || mode === "delete" ? (
                <form
                  key={active.id + mode}
                  className="od-form"
                  onSubmit={submit}
                >
                  {mode === "edit" ? (
                    <>
                      <label>
                        {t("Nombre", "Name")}
                        <input
                          required
                          name="name"
                          defaultValue={active.name}
                          maxLength={120}
                        />
                      </label>
                      <label>
                        {t("Categoría", "Category")}
                        {catSelect(active.category ?? "other")}
                      </label>
                    </>
                  ) : (
                    <p>
                      {t(
                        "¿Eliminar este archivo de la solicitud?",
                        "Delete this file from the request?",
                      )}
                    </p>
                  )}
                  <button disabled={busy}>
                    {mode === "edit"
                      ? t("Guardar cambios", "Save changes")
                      : t("Confirmar eliminación", "Confirm deletion")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => open(null)}
                  >
                    {t("Cancelar", "Cancel")}
                  </button>
                </form>
              ) : (
                <Preview key={active.id} doc={active} language={language} />
              )}
            </>
          ) : (
            <p>
              {t(
                "Selecciona un archivo para visualizarlo.",
                "Select a file to preview it.",
              )}
            </p>
          )}
        </section>
        <section>
          <h3>
            <PiFolder />
            {t("Organización por proyecto", "Project folders")}
          </h3>
          {requests.map((r) => (
            <button
              className="od-folder"
              key={r.id}
              aria-pressed={scope === r.id}
              onClick={() => {
                setScope(scope === r.id ? "" : r.id);
                setKind("all");
                setQuery("");
                setDate("");
                open(null);
              }}
            >
              <PiFolder />
              {r.title} (
              {
                docs.filter(
                  (d) =>
                    (projectRequests.get(d.targetId) ?? d.targetId) === r.id,
                ).length
              }
              )
            </button>
          ))}
        </section>
      </div>
    </section>
  );
}
