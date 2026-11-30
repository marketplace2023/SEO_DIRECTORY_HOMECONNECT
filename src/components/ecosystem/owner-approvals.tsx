import { useEffect, useState } from "react";
import {
  PiShieldCheck,
  PiClipboardText,
  PiCheckCircle,
  PiXCircle,
  PiCalendarBlank,
  PiCaretRight,
  PiFolder,
  PiChatCircleDots,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import { money, type Language } from "@/domain/types";
import type { ClientEstimate } from "@/domain/contractor-estimates";
import { categories } from "@/data/catalog";
import { apiRequest } from "@/lib/http";
import { copy } from "./primitives";
import "./owner-approvals.css";
type Status = "pending" | "approved" | "rejected" | "review" | "closed";
type Item = {
  id: string;
  kind: "quote" | "change" | "valuation";
  status: Status;
  requestId: string;
  professionalId: string;
  description: string;
  amount: number;
  date?: string;
  days?: number;
  note?: string;
  projectId?: string;
  estimateId?: string;
  lines: string[];
};
export function OwnerApprovals({ language }: { language: Language }) {
  const { state, send } = useStore(),
    t = copy(language);
  const [filter, setFilter] = useState<Status>("pending"),
    [selected, setSelected] = useState(""),
    [action, setAction] = useState<"approve" | "reject" | "changes" | null>(
      null,
    ),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [reload, setReload] = useState(0);
  const [files, setFiles] = useState<Record<string, ClientEstimate>>({}),
    [loadError, setLoadError] = useState(false);
  const projectKeys = JSON.stringify(
    state.projects
      .filter((p) =>
        state.proposals.some(
          (q) => q.id === p.proposalId && q.contractorEstimateId,
        ),
      )
      .map((p) => p.id),
  );
  useEffect(() => {
    let live = true;
    const ids: string[] = JSON.parse(projectKeys);
    Promise.allSettled(
      ids.map(
        async (id) =>
          [
            id,
            await apiRequest<ClientEstimate>(
              "/api/owner/estimate?project=" + encodeURIComponent(id),
            ),
          ] as const,
      ),
    ).then((results) => {
      if (!live) return;
      setLoadError(results.some((r) => r.status === "rejected"));
      setFiles(
        Object.fromEntries(
          results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
        ),
      );
    });
    return () => {
      live = false;
    };
  }, [projectKeys, reload]);
  const items: Item[] = [];
  for (const q of state.proposals) {
    const req = state.requests.find((r) => r.id === q.requestId);
    if (!req) continue;
    const status: Status =
      q.status === "accepted"
        ? "approved"
        : q.ownerReview?.decision === "reject"
          ? "rejected"
          : q.status === "declined" || req.status !== "open"
            ? "closed"
            : q.ownerReview?.decision === "changes"
              ? "review"
              : "pending";
    items.push({
      id: q.id,
      kind: "quote",
      status,
      requestId: req.id,
      professionalId: q.professionalId,
      description: q.description,
      amount: q.amount,
      date: q.createdAt,
      days: q.days,
      note: q.ownerReview?.note,
      lines:
        q.lines?.map((l) => l.name + " · " + l.quantity + " " + l.unit) ?? [],
    });
  }
  for (const p of state.projects) {
    const data = files[p.id];
    if (!data) continue;
    for (const r of [...data.changes, ...data.valuations]) {
      if (r.status === "draft") continue;
      items.push({
        id: r.id,
        kind: "reason" in r ? "change" : "valuation",
        description: "reason" in r ? r.reason : r.notes,
        amount: r.amountCents / 100,
        status:
          r.status === "approved"
            ? "approved"
            : r.status === "rejected"
              ? "rejected"
              : "pending",
        requestId: p.requestId,
        projectId: p.id,
        estimateId: data.estimateId,
        professionalId: p.professionalId,
        note: r.reviewNote,
        lines: r.lines.map(
          (l) => l.description + " · " + l.quantity / 1000 + " " + l.unit,
        ),
      });
    }
  }
  const statuses = [
    ["pending", t("Pendientes", "Pending"), PiClipboardText],
    ["approved", t("Aprobadas", "Approved"), PiCheckCircle],
    ["rejected", t("Rechazadas", "Rejected"), PiXCircle],
    ["review", t("En revisión", "Under review"), PiCalendarBlank],
    ["closed", t("Cerradas", "Closed"), PiFolder],
  ] as const;
  const options = statuses.filter(
      ([s]) => s !== "closed" || items.some((i) => i.status === s),
    ),
    visible = items.filter((i) => i.status === filter),
    item = visible.find((i) => i.id === selected) || visible[0],
    req = state.requests.find((r) => r.id === item?.requestId);
  const kind = (i: Item) =>
    i.kind === "quote"
      ? t("Aprobación de presupuesto", "Estimate approval")
      : i.kind === "change"
        ? t("Cambio de alcance", "Scope change")
        : t("Avance de proyecto", "Project progress");
  const person = (id: string) =>
    state.professionals.find((p) => p.id === id)?.name;
  function reset() {
    setAction(null);
    setNote("");
    setError("");
  }
  function changeFilter(s: Status) {
    setFilter(s);
    setSelected("");
    reset();
  }
  async function decide() {
    if (!item || !action || busy || (action !== "approve" && !note.trim()))
      return;
    setBusy(true);
    setError("");
    try {
      if (item.kind === "quote") {
        const cmd =
          action === "approve"
            ? { type: "accept" as const, proposalId: item.id }
            : {
                type: "proposalReview" as const,
                proposalId: item.id,
                decision: action,
                note: note.trim(),
              };
        await new Promise<void>((resolve, reject) =>
          send(cmd, (promise) => {
            promise.then((remote) => {
              const q = remote.proposals.find((p) => p.id === item.id);
              if (
                action === "approve"
                  ? q?.status === "accepted"
                  : q?.ownerReview?.decision === action
              )
                resolve();
              else
                reject(
                  Error(
                    t(
                      "La propuesta ha cambiado. Revisa su estado.",
                      "The proposal changed. Check its status.",
                    ),
                  ),
                );
            }, reject);
          }),
        );
      } else {
        const result = await apiRequest<{ workspace: ClientEstimate }>(
          "/api/owner/estimate?project=" + encodeURIComponent(item.projectId!),
          {
            action: "review",
            estimateId: item.estimateId,
            kind: item.kind,
            recordId: item.id,
            approved: action === "approve",
            note: note.trim(),
          },
        );
        setFiles((old) => ({ ...old, [item.projectId!]: result.workspace }));
      }
      setFilter(
        action === "approve"
          ? "approved"
          : action === "reject"
            ? "rejected"
            : "review",
      );
      setSelected(item.id);
      reset();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t(
              "No se pudo guardar la decisión.",
              "Could not save the decision.",
            ),
      );
    } finally {
      setBusy(false);
    }
  }
  const image = (id: string) =>
    categories.find(
      (c) => c.id === state.requests.find((r) => r.id === id)?.categoryId,
    )?.image;
  return (
    <section className="owner-approvals">
      <header className="ap-head">
        <div>
          <h2>
            <PiShieldCheck />
            {t("Aprobaciones", "Approvals")}
          </h2>
          <p>
            {t(
              "Revisa presupuestos, cambios de alcance y avances de tus proyectos.",
              "Review estimates, scope changes and progress on your projects.",
            )}
          </p>
        </div>
        <div className="ap-metrics">
          {options
            .filter(([s]) => s !== "closed")
            .map(([s, label, Icon]) => (
              <button
                disabled={busy}
                key={s}
                aria-pressed={filter === s}
                onClick={() => changeFilter(s)}
              >
                <Icon />
                <span>
                  <b>{items.filter((i) => i.status === s).length}</b>
                  {label}
                </span>
              </button>
            ))}
        </div>
      </header>
      {loadError && (
        <p role="alert">
          {t(
            "Algunos expedientes no se pudieron cargar.",
            "Some project records could not be loaded.",
          )}{" "}
          <button onClick={() => setReload((n) => n + 1)}>
            {t("Reintentar", "Retry")}
          </button>
        </p>
      )}
      <div className="ap-grid">
        <aside>
          <div className="ap-tabs">
            {options.map(([s, label]) => (
              <button
                disabled={busy}
                key={s}
                aria-pressed={filter === s}
                onClick={() => changeFilter(s)}
              >
                {label} ({items.filter((i) => i.status === s).length})
              </button>
            ))}
          </div>
          {visible.map((i) => (
            <button
              className="ap-record"
              key={i.id}
              disabled={busy}
              aria-pressed={item?.id === i.id}
              onClick={() => {
                setSelected(i.id);
                reset();
              }}
            >
              <img src={image(i.requestId)} alt="" />
              <span>
                <strong>{kind(i)}</strong>
                <small>
                  {state.requests.find((r) => r.id === i.requestId)?.title}
                </small>
                <small>{person(i.professionalId)}</small>
              </span>
              <PiCaretRight />
            </button>
          ))}
          {!visible.length && (
            <p>
              {t(
                "Sin solicitudes en este estado.",
                "No requests with this status.",
              )}
            </p>
          )}
        </aside>
        <section className="ap-detail">
          <h3>{t("Detalle de aprobación", "Approval details")}</h3>
          {item && req ? (
            <>
              <header>
                <img src={image(req.id)} alt="" />
                <div>
                  <h4>{kind(item)}</h4>
                  <strong>{req.title}</strong>
                  <small>{person(item.professionalId)}</small>
                </div>
              </header>
              <dl>
                <dt>{t("Descripción", "Description")}</dt>
                <dd>{item.description || "—"}</dd>
                <dt>{t("Importe", "Amount")}</dt>
                <dd>{money(item.amount, language, 2)} USD</dd>
                {item.date && (
                  <>
                    <dt>{t("Recibida", "Received")}</dt>
                    <dd>{new Date(item.date).toLocaleDateString(language)}</dd>
                  </>
                )}
                {item.days !== undefined && (
                  <>
                    <dt>{t("Duración estimada", "Estimated duration")}</dt>
                    <dd>
                      {item.days} {t("días", "days")}
                    </dd>
                  </>
                )}
                {item.lines.length > 0 && (
                  <>
                    <dt>{t("Partidas", "Items")}</dt>
                    <dd>{item.lines.join(" · ")}</dd>
                  </>
                )}
                {item.note && (
                  <>
                    <dt>{t("Comentario", "Comment")}</dt>
                    <dd>{item.note}</dd>
                  </>
                )}
              </dl>
              <div className="ap-links">
                <a
                  href={
                    "#/workspace/owner/requests/" +
                    req.id +
                    (item.kind === "quote"
                      ? "?proposal=" + encodeURIComponent(item.id)
                      : "")
                  }
                >
                  <PiFolder />
                  {t("Solicitud y documentos", "Request and files")}
                </a>
                <a
                  href={
                    "#/workspace/owner/messages?" +
                    new URLSearchParams({ professional: item.professionalId })
                  }
                >
                  <PiChatCircleDots />
                  {t("Contactar", "Contact")}
                </a>
              </div>
              {(filter === "pending" || filter === "review") && (
                <div className="ap-actions">
                  {action ? (
                    <>
                      <strong>
                        {action === "approve"
                          ? t("Confirmar aprobación", "Confirm approval")
                          : action === "reject"
                            ? t("Motivo del rechazo", "Reason for rejection")
                            : t("Cambios solicitados", "Requested changes")}
                      </strong>
                      {action !== "approve" && (
                        <textarea
                          aria-label={t("Comentario", "Comment")}
                          maxLength={1600}
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          autoFocus
                        />
                      )}
                      {action === "approve" && item.kind === "quote" && (
                        <p>
                          {t(
                            "Al aprobar este presupuesto se creará el proyecto y se cerrarán las demás ofertas de esta solicitud.",
                            "Approving this estimate creates the project and closes the other offers for this request.",
                          )}
                        </p>
                      )}
                      <button
                        disabled={
                          busy || (action !== "approve" && !note.trim())
                        }
                        onClick={() => void decide()}
                      >
                        {t("Confirmar", "Confirm")}
                      </button>
                      <button disabled={busy} onClick={reset}>
                        {t("Cancelar", "Cancel")}
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setAction("approve")}>
                        {t("Aprobar", "Approve")}
                      </button>
                      <button onClick={() => setAction("reject")}>
                        {t("Rechazar", "Reject")}
                      </button>
                      {item.kind === "quote" && (
                        <button onClick={() => setAction("changes")}>
                          {t("Solicitar cambios", "Request changes")}
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          ) : (
            <p>
              {t(
                "Selecciona una solicitud para consultar sus detalles.",
                "Select a request to see its details.",
              )}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
        </section>
      </div>
    </section>
  );
}
