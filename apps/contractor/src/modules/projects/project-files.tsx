import { useEffect, useState, type FormEvent } from "react";
import { PiDownload, PiFolder, PiUpload } from "react-icons/pi";
import { readToken } from "@/auth/auth-client";
import { readFileData } from "@/components/ecosystem/attachments-panel";
import { copy } from "@/components/ecosystem/primitives";
import type { Language } from "@/domain/types";
import { apiEndpoint } from "@/lib/api";
import { downloadDocument } from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";

type ProjectFile = {
  id: string;
  name: string;
  category?: string;
  purpose: string;
};

export function ProjectFiles({
  projectId,
  requestId,
  language,
}: {
  projectId: string;
  requestId: string;
  language: Language;
}) {
  const t = copy(language);
  const groups = [
    ["contract", t("Contrato y alcance", "Contract and scope")],
    ["plan", t("Planos y especificaciones", "Plans and specifications")],
    ["estimate", t("APUs y cotizaciones", "Unit analyses and estimates")],
    ["progress", t("Avances e informes", "Progress and reports")],
    ["valuation", t("Valuaciones", "Valuations")],
    ["invoice", t("Facturas", "Invoices")],
    ["other", t("Otros documentos", "Other documents")],
  ] as const;
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState(false);
  const [remove, setRemove] = useState("");
  useEffect(() => {
    let live = true;
    setLoading(true);
    Promise.allSettled(
      [projectId, requestId].map((id) =>
        apiRequest<{ files: ProjectFile[] }>(
          "/api/files?" + new URLSearchParams({ target: id }),
        ),
      ),
    ).then((results) => {
      if (!live) return;
      setFiles(
        results.flatMap((result) =>
          result.status === "fulfilled" ? result.value.files : [],
        ),
      );
      if (results.some((result) => result.status === "rejected"))
        setError(
          t(
            "No se pudieron cargar todos los documentos.",
            "Some documents could not be loaded.",
          ),
        );
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [projectId, requestId, revision, language]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    if (busy || !(file instanceof File)) return;
    setError("");
    setNotice("");
    if (!file.size || file.size > 5 * 1024 * 1024) {
      setError(
        t("Selecciona un archivo de hasta 5 MB.", "Select a file up to 5 MB."),
      );
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/api/files", {
        name: String(data.get("name")).trim() || file.name,
        category: data.get("category"),
        targetId: projectId,
        purpose: "project",
        data: await readFileData(file),
      });
      setForm(false);
      setNotice(
        t(
          "Documento compartido con el cliente.",
          "Document shared with the customer.",
        ),
      );
      setRevision((previous) => previous + 1);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function download(file: ProjectFile) {
    try {
      const response = await fetch(apiEndpoint("/media/" + file.id), {
        headers: { Authorization: "Bearer " + readToken() },
      });
      if (!response.ok)
        throw Error(t("Archivo no disponible.", "File unavailable."));
      downloadDocument(await response.blob(), file.name);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  async function deleteFile(id: string) {
    setBusy(true);
    setError("");
    try {
      await apiRequest("/api/files/manage", { action: "delete", id });
      setRemove("");
      setNotice(t("Documento eliminado.", "Document deleted."));
      setRevision((previous) => previous + 1);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cp-flow">
      <button
        type="button"
        className="cp-button"
        aria-expanded={form}
        onClick={() => setForm(!form)}
      >
        <PiUpload />{" "}
        {t("Subir y compartir documento", "Upload and share document")}
      </button>
      {form && (
        <form onSubmit={(event) => void upload(event)} className="cp-flow">
          <label>
            {t("Nombre del archivo (opcional)", "Filename (optional)")}
            <input name="name" maxLength={120} />
          </label>
          <label>
            {t("Carpeta", "Folder")}
            <select name="category">
              {groups.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t(
              "Archivo (PDF o imagen, hasta 5 MB)",
              "File (PDF or image, up to 5 MB)",
            )}
            <input
              type="file"
              name="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              required
            />
          </label>
          <button className="cp-button cp-primary" disabled={busy}>
            {t("Compartir con el cliente", "Share with the customer")}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {loading && (
        <p role="status">{t("Cargando documentos…", "Loading documents…")}</p>
      )}
      {!loading &&
        groups.map(([key, label]) => {
          const entries = files.filter(
            (file) => (file.category ?? "other") === key,
          );
          return (
            <details className="cp-folder" key={key}>
              <summary>
                <PiFolder aria-hidden="true" /> {label} ({entries.length})
              </summary>
              {!entries.length && <p>{t("Carpeta vacía.", "Empty folder.")}</p>}
              {entries.map((file) => (
                <div className="cp-file" key={file.id}>
                  <button
                    className="cp-button"
                    type="button"
                    onClick={() => void download(file)}
                  >
                    <PiDownload /> {file.name}
                  </button>
                  {file.purpose === "project" &&
                    (remove === file.id ? (
                      <div className="cp-actions">
                        <button
                          className="cp-button"
                          type="button"
                          disabled={busy}
                          onClick={() => void deleteFile(file.id)}
                        >
                          {t("Confirmar eliminación", "Confirm deletion")}
                        </button>
                        <button
                          className="cp-button"
                          type="button"
                          onClick={() => setRemove("")}
                        >
                          {t("Cancelar", "Cancel")}
                        </button>
                      </div>
                    ) : (
                      <button
                        className="cp-button"
                        type="button"
                        onClick={() => setRemove(file.id)}
                      >
                        {t("Eliminar", "Delete")}
                      </button>
                    ))}
                </div>
              ))}
            </details>
          );
        })}
    </div>
  );
}
