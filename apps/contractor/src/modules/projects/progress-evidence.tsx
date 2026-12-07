import { useEffect, useState, type FormEvent } from "react";
import { PiDownload, PiEye, PiPaperclip } from "react-icons/pi";
import { readToken } from "@/auth/auth-client";
import { readFileData } from "@/components/ecosystem/attachments-panel";
import { copy } from "@/components/ecosystem/primitives";
import type { ProjectUpdate } from "@/domain/project-tracking";
import type { Language } from "@/domain/types";
import { apiEndpoint } from "@/lib/api";
import { apiRequest } from "@/lib/http";

export type EvidenceFile = {
  id: string;
  name: string;
  mime: string;
  updateId?: string;
};

export function useProgressEvidence(projectId: string) {
  const [files, setFiles] = useState<EvidenceFile[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(Boolean(projectId));
  useEffect(() => {
    if (!projectId) return;
    let active = true;
    apiRequest<{ files: EvidenceFile[] }>(
      "/api/files?" + new URLSearchParams({ target: projectId }),
    )
      .then((result) => {
        if (active) setFiles(result.files.filter((file) => file.updateId));
      })
      .catch(() => {
        if (active) setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);
  return { files, setFiles, failed, loading };
}

export function EvidenceUpload({
  projectId,
  updates,
  initialUpdate,
  language,
  onSaved,
}: {
  projectId: string;
  updates: ProjectUpdate[];
  initialUpdate?: string;
  language: Language;
  onSaved: (files: EvidenceFile[]) => void;
}) {
  const t = copy(language);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const updateId = String(data.get("update"));
    const files = data
      .getAll("files")
      .filter((file): file is File => file instanceof File && file.size > 0);
    setError("");
    setNotice("");
    if (
      !files.length ||
      files.length > 5 ||
      files.some((file) => file.size > 5 * 1024 * 1024)
    ) {
      setError(
        t(
          "Elige hasta cinco archivos de hasta 5 MB cada uno.",
          "Choose up to five files of up to 5 MB each.",
        ),
      );
      return;
    }
    setBusy(true);
    const saved: EvidenceFile[] = [];
    try {
      for (const file of files) {
        const result = await apiRequest<{ id: string; file?: EvidenceFile }>(
          "/api/files",
          {
            name: file.name.slice(0, 120),
            data: await readFileData(file),
            purpose: "project",
            category: "progress",
            targetId: projectId,
            updateId,
          },
        );
        saved.push(
          result.file ?? {
            id: result.id,
            name: file.name.slice(0, 120),
            mime: file.type,
            updateId,
          },
        );
      }
      form.reset();
    } catch (cause) {
      setError((cause as Error).message);
      const picker = form.elements.namedItem("files");
      if (picker instanceof HTMLInputElement) picker.value = "";
    } finally {
      if (saved.length) {
        onSaved(saved);
        setNotice(
          t("Archivos compartidos: ", "Shared files: ") +
            saved.length +
            "/" +
            files.length,
        );
      }
      setBusy(false);
    }
  }
  if (!updates.length)
    return (
      <p>
        {t(
          "Registra un avance para adjuntar sus evidencias.",
          "Record a progress update before attaching evidence.",
        )}
      </p>
    );
  return (
    <form onSubmit={(event) => void submit(event)} className="cp-form cp-flow">
      <fieldset disabled={busy} className="cp-flow">
        <label>
          {t("Avance al que pertenece", "Related progress update")}
          <select name="update" defaultValue={initialUpdate ?? updates[0].id}>
            {updates.map((update) => (
              <option value={update.id} key={update.id}>
                {new Date(update.at).toLocaleDateString(language)} ·{" "}
                {update.percent}% · {update.note.slice(0, 60)}
              </option>
            ))}
          </select>
        </label>
        <label className="pv-drop">
          <PiPaperclip aria-hidden="true" />{" "}
          {t(
            "Selecciona fotos, videos o PDF",
            "Select photos, videos, or PDFs",
          )}
          <input
            type="file"
            name="files"
            multiple
            required
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,application/pdf"
          />
          <small>
            {t(
              "Hasta 5 MB por archivo. Se compartirán con el cliente del proyecto.",
              "Up to 5 MB per file. Files will be shared with the project customer.",
            )}
          </small>
        </label>
        <button className="cp-button cp-primary" type="submit">
          {t("Compartir evidencias", "Share evidence")}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </form>
  );
}

export function EvidenceViewer({
  files,
  language,
}: {
  files: EvidenceFile[];
  language: Language;
}) {
  const t = copy(language);
  const [selected, setSelected] = useState<EvidenceFile>();
  const [error, setError] = useState("");
  const [object, setObject] = useState("");
  useEffect(() => {
    setObject("");
    setError("");
    if (!selected) return;
    const controller = new AbortController();
    let url = "";
    fetch(apiEndpoint("/media/" + selected.id), {
      headers: { Authorization: "Bearer " + readToken() },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw Error();
        return response.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setObject(url);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            t("No se pudo abrir la evidencia.", "Could not open evidence."),
          );
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [selected, language]);
  if (!files.length) return <span>—</span>;
  return (
    <div className="pv-files">
      {files.map((file) => (
        <button
          className="cp-button"
          type="button"
          title={file.name}
          aria-label={t("Ver evidencia: ", "View evidence: ") + file.name}
          key={file.id}
          onClick={() => setSelected(file)}
        >
          <PiEye aria-hidden="true" /> <span>{file.name}</span>
        </button>
      ))}
      {selected && (
        <dialog
          className="pv-preview"
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          onClose={() => setSelected(undefined)}
          aria-label={selected.name}
        >
          <div className="cp-flow">
            <strong>{selected.name}</strong>
            {error && <p role="alert">{error}</p>}
            {!object && !error && (
              <p role="status">
                {t("Cargando evidencia…", "Loading evidence…")}
              </p>
            )}
            {object &&
              (selected.mime.startsWith("video/") ? (
                <video src={object} controls />
              ) : selected.mime.startsWith("image/") ? (
                <img src={object} alt={selected.name} />
              ) : (
                <iframe title={selected.name} src={object} />
              ))}
            <div className="cp-actions">
              {object && (
                <a className="cp-button" download={selected.name} href={object}>
                  <PiDownload aria-hidden="true" /> {t("Descargar", "Download")}
                </a>
              )}
              <button
                className="cp-button"
                onClick={() => setSelected(undefined)}
              >
                {t("Cerrar", "Close")}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
