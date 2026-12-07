import { useState, type FormEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { apiRequest } from "@/lib/http";
import type { SeoContent, SeoDirectory } from "@/domain/local-seo";
import type { SeoBacklink, SeoDirectoryBusiness } from "@/domain/seo-directory";

export const directoryTypes = {
  directory: "Directorio",
  maps: "Mapa local",
  social: "Red social",
  profile: "Perfil comercial",
  community: "Comunidad",
};
export const contentTypes = {
  post: "Posts",
  review: "Reseñas",
  news: "Noticias",
  update: "Actualizaciones",
};
export const contentStatuses = {
  draft: "Borrador",
  pending: "En revisión",
  published: "Publicado",
  rejected: "Rechazado",
  archived: "Archivado",
};
export type DirectoryEditorState =
  | { kind: "directory"; record?: SeoDirectory }
  | { kind: "content"; professionalId?: string; record?: SeoContent }
  | { kind: "backlink"; record?: SeoBacklink };

export function DirectoryEditor({
  editor,
  companies,
  close,
  saved,
}: {
  editor: DirectoryEditorState;
  companies: SeoDirectoryBusiness[];
  close: () => void;
  saved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const content = editor.kind === "content" ? editor.record : undefined;
  const [type, setType] = useState<string>(content?.type ?? "post");
  const [status, setStatus] = useState<string>(content?.status ?? "pending");
  const directory = editor.kind === "directory" ? editor.record : undefined;
  const backlink = editor.kind === "backlink" ? editor.record : undefined;
  const title = {
    directory: directory ? "Editar fuente local" : "Nueva fuente local",
    backlink: backlink ? "Editar backlink" : "Registrar backlink",
    content: content ? "Editar contenido final" : "Registrar contenido final",
  }[editor.kind];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const professionalId =
      editor.kind === "content" && content
        ? editor.professionalId!
        : value("professionalId");
    const path = "/api/seo/" + editor.kind;
    setError("");
    setBusy(true);
    try {
      if (editor.kind === "directory") {
        await apiRequest(path, {
          id: directory?.id,
          name: value("name"),
          url: value("url"),
          type: value("directoryType"),
          description: value("description"),
          active: fields.has("active"),
        });
      } else if (editor.kind === "backlink") {
        await apiRequest(path, {
          id: backlink?.id,
          professionalId,
          sourceUrl: value("sourceUrl"),
          targetUrl: value("targetUrl"),
          active: fields.has("active"),
        });
      } else {
        await apiRequest(
          path + "?professional=" + encodeURIComponent(professionalId),
          {
            id: content?.id,
            type,
            status,
            title: value("title"),
            body: value("body"),
            sourceUrl: value("sourceUrl"),
            evidence: value("evidence"),
            author:
              value("author") ||
              (type !== "review" ? (content?.author ?? "") : ""),
            publishedAt: value("publishedAt")
              ? new Date(value("publishedAt")).toISOString()
              : (content?.publishedAt ?? ""),
            rating: value("rating") ? Number(value("rating")) : null,
            image: content?.image ?? "",
            targetUrl: content?.targetUrl ?? "",
            reply: content?.reply ?? "",
            keywordIds: content?.keywordIds ?? [],
          },
        );
      }
      saved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent className="seo-directory-dialog">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {editor.kind === "content"
            ? "Registra el contenido preparado por el cliente y conserva la evidencia de su publicación manual."
            : editor.kind === "directory"
              ? "Configura una fuente para el seguimiento de fichas y citaciones."
              : "Registra la página que enlaza al sitio del contratista y su destino."}
        </DialogDescription>
        <form className="seo-directory-form" onSubmit={submit}>
          {editor.kind === "directory" ? (
            <>
              <label>
                Nombre
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={300}
                  defaultValue={directory?.name}
                />
              </label>
              <label>
                Tipo de fuente
                <select
                  name="directoryType"
                  defaultValue={directory?.type ?? "directory"}
                >
                  {Object.entries(directoryTypes).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                URL de la fuente
                <input
                  name="url"
                  type="url"
                  required
                  defaultValue={directory?.url}
                  placeholder="https://"
                />
              </label>
              <label>
                Descripción
                <textarea
                  name="description"
                  defaultValue={directory?.description}
                  maxLength={2000}
                  rows={2}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Cliente / contratista
                <select
                  name="professionalId"
                  defaultValue={
                    editor.kind === "content"
                      ? (editor.professionalId ?? "")
                      : (backlink?.professionalId ?? "")
                  }
                  disabled={Boolean(content)}
                  required
                >
                  <option value="" disabled>
                    Selecciona un contratista
                  </option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name} · {company.city}
                    </option>
                  ))}
                </select>
              </label>
              {editor.kind === "content" && (
                <>
                  <label>
                    Tipo de contenido
                    <select
                      value={type}
                      disabled={Boolean(content)}
                      onChange={(event) => setType(event.target.value)}
                    >
                      {Object.entries(contentTypes).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Estado
                    <select
                      value={status}
                      onChange={(event) => setStatus(event.target.value)}
                    >
                      {Object.entries(contentStatuses).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Título
                    <input
                      name="title"
                      required={type !== "review"}
                      maxLength={300}
                      defaultValue={content?.title}
                    />
                  </label>
                  <label>
                    Contenido final
                    <textarea
                      name="body"
                      required
                      rows={4}
                      maxLength={15000}
                      defaultValue={content?.body}
                      readOnly={content?.type === "review"}
                    />
                  </label>
                  {type === "review" && (
                    <>
                      <label>
                        Autor de la reseña
                        <input
                          name="author"
                          required
                          maxLength={300}
                          defaultValue={content?.author}
                          readOnly={Boolean(content)}
                        />
                      </label>
                      <label>
                        Calificación
                        <input
                          name="rating"
                          type="number"
                          min={1}
                          max={5}
                          defaultValue={content?.rating ?? undefined}
                          readOnly={Boolean(content)}
                        />
                      </label>
                    </>
                  )}
                </>
              )}
              <label>
                URL de origen
                <input
                  name="sourceUrl"
                  type="url"
                  defaultValue={backlink?.sourceUrl ?? content?.sourceUrl}
                  readOnly={content?.type === "review"}
                  required={
                    editor.kind === "backlink" ||
                    type === "review" ||
                    status === "published"
                  }
                  placeholder="https://"
                />
              </label>
              {editor.kind === "backlink" ? (
                <label>
                  URL de destino
                  <input
                    name="targetUrl"
                    type="url"
                    defaultValue={backlink?.targetUrl}
                    required
                    placeholder="https://"
                  />
                </label>
              ) : (
                <>
                  <label>
                    Evidencia
                    <textarea
                      name="evidence"
                      rows={2}
                      maxLength={2000}
                      defaultValue={content?.evidence}
                      required={type === "review" || status === "published"}
                    />
                  </label>
                  {status === "published" && (
                    <label>
                      Fecha y hora de publicación
                      <input
                        name="publishedAt"
                        type="datetime-local"
                        defaultValue={localPublicationTime(
                          content?.publishedAt,
                        )}
                        required
                      />
                    </label>
                  )}
                </>
              )}
            </>
          )}
          {editor.kind !== "content" && (
            <label className="seo-directory-check">
              <input
                name="active"
                type="checkbox"
                defaultChecked={directory?.active ?? backlink?.active ?? true}
              />{" "}
              Activo
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="seo-directory-actions">
            <button
              type="button"
              className="adm-button"
              disabled={busy}
              onClick={close}
            >
              Cancelar
            </button>
            <button
              className="adm-button seo-directory-primary"
              disabled={busy}
              type="submit"
            >
              {busy ? "Guardando…" : "Guardar registro"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function localPublicationTime(value?: string) {
  if (!value) return "";
  const timestamp = Date.parse(value);
  return new Date(timestamp - new Date(timestamp).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
