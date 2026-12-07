import { useEffect, useRef, useState } from "react";
import { readToken } from "@/auth/auth-client";
import type { Language } from "@/domain/types";
import { apiEndpoint } from "@/lib/api";
import { downloadDocument } from "@/lib/contractor-documents";
import { copy } from "./primitives";

export function CredentialFile({
  id,
  title,
  name,
  language,
}: {
  id: string;
  title: string;
  name?: string;
  language: Language;
}) {
  const t = copy(language);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blob, setBlob] = useState<Blob>();
  const [image, setImage] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);

  async function getFile() {
    if (blob) return blob;
    const response = await fetch(apiEndpoint("/media/" + id), {
      headers: { Authorization: "Bearer " + readToken() },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error();
    const bytes = await response.blob();
    setBlob(bytes);
    return bytes;
  }
  async function access(mode: "view" | "download") {
    if (mode === "view" && open) {
      setOpen(false);
      return;
    }
    setError("");
    setBusy(true);
    try {
      const bytes = await getFile();
      if (mode === "view") setOpen(true);
      else
        downloadDocument(
          bytes,
          name ||
            title +
              (bytes.type === "application/pdf"
                ? ".pdf"
                : "." + bytes.type.split("/")[1]),
        );
    } catch {
      setError(t("No se pudo abrir el archivo.", "Could not open the file."));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!open || !blob) return;
    if (blob.type.startsWith("image/")) {
      const url = URL.createObjectURL(blob);
      setImage(url);
      return () => URL.revokeObjectURL(url);
    }
    let active = true;
    let dispose: (() => Promise<void>) | undefined;
    const target = canvas.current;
    async function renderPdf() {
      if (!target || !blob) return;
      const [pdfjs, worker, bytes] = await Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        blob.arrayBuffer(),
      ]);
      if (!active) return;
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const task = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        isEvalSupported: false,
      });
      dispose = () => task.destroy();
      const pdf = await task.promise;
      if (!active) return;
      setPages(pdf.numPages);
      const sheet = await pdf.getPage(page);
      if (!active) return;
      const dimensions = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({
        scale: 1000 / Math.max(dimensions.width, dimensions.height),
      });
      target.width = Math.ceil(viewport.width);
      target.height = Math.ceil(viewport.height);
      await sheet.render({ canvas: target, viewport }).promise;
    }
    void renderPdf().catch(() => {
      if (active)
        setError(
          copy(language)(
            "No se pudo generar la vista previa. Puedes descargar el archivo.",
            "Preview failed. You can download the file.",
          ),
        );
    });
    return () => {
      active = false;
      void dispose?.().catch(() => {});
    };
  }, [open, blob, page, language]);
  return (
    <div className="credential-file space-y-2">
      {name && <p className="break-all text-sm">{name}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          className="cp-button rounded-md border px-2 py-1"
          type="button"
          aria-expanded={open}
          disabled={busy}
          onClick={() => void access("view")}
        >
          {open
            ? t("Cerrar vista previa", "Close preview")
            : t("Ver archivo", "View file")}
        </button>
        <button
          className="cp-button rounded-md border px-2 py-1"
          type="button"
          disabled={busy}
          onClick={() => void access("download")}
        >
          {t("Descargar archivo", "Download file")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {open &&
        (blob?.type.startsWith("image/") ? (
          image && (
            <img
              className="max-h-72 max-w-full object-contain"
              alt={title}
              src={image}
            />
          )
        ) : (
          <>
            <canvas
              ref={canvas}
              role="img"
              aria-label={t("Vista previa del PDF", "PDF preview")}
              className="mx-auto max-h-72 max-w-full object-contain"
            />
            {pages > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
                <button
                  className="cp-button rounded-md border px-2 py-1"
                  type="button"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  {t("Anterior", "Previous")}
                </button>
                <span>
                  {page} / {pages}
                </span>
                <button
                  className="cp-button rounded-md border px-2 py-1"
                  type="button"
                  disabled={page === pages}
                  onClick={() => setPage(page + 1)}
                >
                  {t("Siguiente", "Next")}
                </button>
              </div>
            )}
          </>
        ))}
    </div>
  );
}
