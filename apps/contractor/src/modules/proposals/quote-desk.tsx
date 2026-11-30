import { useState, type FormEvent, type ReactNode } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiClipboardText,
  PiClock,
  PiDownload,
  PiFileText,
  PiHourglass,
  PiMagnifyingGlass,
  PiPaperPlaneTilt,
  PiPlus,
  PiXCircle,
} from "react-icons/pi";
import { copy } from "@/components/ecosystem/primitives";
import { categories } from "@/data/catalog";
import type {
  Estimate,
  EstimateWorkspace,
} from "@/domain/contractor-estimates";
import { lineCents } from "@/domain/estimating";
import { isGuestOwner } from "@/domain/guest-quotes";
import { useStore } from "@/domain/store";
import {
  money,
  normalize,
  type Language,
  type Proposal,
  type QuoteRequest,
} from "@/domain/types";
import { downloadPdf } from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";
import { useContractorLeads } from "../operations/use-contractor-leads";
import "./quote-desk.css";

const base = "#/workspace/contractor";
const endpoint = "/api/contractor/estimates";
const stages = ["draft", "sent", "review", "accepted", "declined"] as const;
type Stage = (typeof stages)[number];
type Quote = {
  id: string;
  title: string;
  proposal?: Proposal;
  estimate?: Estimate;
  request?: QuoteRequest;
  stage: Stage;
  amount?: number;
};
const colors: Record<Stage, string> = {
  draft: "#a8aeb8",
  sent: "#307dcf",
  review: "#d7950a",
  accepted: "#269542",
  declined: "#d93b48",
};

function QuotePanel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="cqt-panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function QuoteDesk({
  language,
  workspace,
  canCreate,
  openWorkspace,
}: {
  language: Language;
  workspace?: EstimateWorkspace;
  canCreate: boolean;
  openWorkspace: (id?: string) => void;
}) {
  const t = copy(language),
    { state, professionalId } = useStore();
  const { data } = useContractorLeads(professionalId);
  const [filter, setFilter] = useState<Stage | "all">("all"),
    [query, setQuery] = useState(""),
    [scope, setScope] = useState(""),
    [pick, setPick] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false),
    [duplicating, setDuplicating] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const requests = new Map(state.requests.map((r) => [r.id, r]));
  const estimates = workspace?.estimates ?? [];
  const proposals = state.proposals.filter(
    (p) => p.professionalId === professionalId,
  );
  const used = new Set(proposals.map((p) => p.contractorEstimateId));
  const rows: Quote[] = [
    ...proposals.map((p): Quote => {
      const request = requests.get(p.requestId),
        estimate = estimates.find((e) => e.id === p.contractorEstimateId);
      return {
        id: p.id,
        title: request?.title ?? estimate?.title ?? t("Cotización", "Estimate"),
        request,
        proposal: p,
        estimate,
        amount: p.amount,
        stage:
          p.status === "submitted"
            ? p.ownerReview?.decision === "changes"
              ? "review"
              : "sent"
            : p.status,
      };
    }),
    ...estimates
      .filter((e) => !used.has(e.id))
      .map((e): Quote => ({
        id: e.id,
        title: e.title,
        request: requests.get(e.requestId),
        estimate: e,
        stage: e.agreement ? "accepted" : "draft",
        amount: e.budget ? e.budget.totalCents / 100 : undefined,
      })),
  ].sort((a, b) =>
    (b.proposal?.createdAt ?? "").localeCompare(a.proposal?.createdAt ?? ""),
  );
  const label = {
    draft: t("Borrador", "Draft"),
    sent: t("Enviada", "Sent"),
    review: t("En revisión", "In review"),
    accepted: t("Aprobada", "Approved"),
    declined: t("Rechazada", "Declined"),
  };
  const filterLabel = {
    draft: t("Borradores", "Drafts"),
    sent: t("Enviadas", "Sent"),
    review: label.review,
    accepted: t("Aprobadas", "Approved"),
    declined: t("Rechazadas", "Declined"),
  };
  const folio = (quote: Quote) =>
    "COT-" +
    (quote.proposal?.contractorEstimateId ?? quote.id)
      .replace(/^seed-proposal-/, "")
      .slice(0, 8)
      .toUpperCase();
  const date = (at: string) =>
    new Date(at).toLocaleDateString(language, { dateStyle: "medium" });
  const owner = (q: Quote) => q.request && data?.owners[q.request.id];
  const count = (s: Stage) => rows.filter((q) => q.stage === s).length;
  const scoped = rows.filter((q) => !scope || q.request?.id === scope);
  const filtered = scoped.filter(
    (q) =>
      (filter === "all" || q.stage === filter) &&
      normalize(
        [folio(q), q.title, owner(q), q.request?.location].join(" "),
      ).includes(normalize(query.trim())),
  );
  const active = filtered.find((q) => q.id === pick) ?? filtered[0];
  const photo = (q: Quote) =>
    categories.find((c) => c.id === q.request?.categoryId)?.image;
  const acceptance = proposals.filter((p) => p.status !== "submitted").length;
  const rate = acceptance
    ? Math.round(
        (100 * proposals.filter((p) => p.status === "accepted").length) /
          acceptance,
      ) + "%"
    : "—";
  const metrics = [
    [
      PiClipboardText,
      t("Cotizaciones totales", "Total estimates"),
      rows.length,
    ],
    [PiPaperPlaneTilt, filterLabel.sent, count("sent")],
    [PiHourglass, label.review, count("review")],
    [PiCheckCircle, filterLabel.accepted, count("accepted")],
    [PiXCircle, filterLabel.declined, count("declined")],
    [PiChartBar, t("Tasa de aceptación", "Acceptance rate"), rate],
  ] as const;
  let portion = 0;
  const segments = stages.flatMap((s) => {
    const start = portion;
    portion += rows.length ? (count(s) / rows.length) * 100 : 0;
    return portion > start
      ? [colors[s] + " " + start + "% " + portion + "%"]
      : [];
  });
  const select = (id: string) => {
    setPick(id);
    setDuplicating(false);
    setError("");
  };
  const project =
    active?.proposal &&
    state.projects.find(
      (p) =>
        p.proposalId === active.proposal?.id &&
        p.professionalId === professionalId,
    );
  const proposalHref = (id: string) =>
    base + "/proposals?" + new URLSearchParams({ request: id });
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function duplicate(
    event: FormEvent<HTMLFormElement>,
    estimate: Estimate,
  ) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await run(async () => {
      const { id } = await apiRequest<{ id: string }>(endpoint, {
        action: "duplicate",
        estimateId: estimate.id,
        title: form.get("title"),
        requestId: form.get("requestId"),
      });
      setDuplicating(false);
      setFilter("all");
      setScope("");
      setQuery("");
      setPick(id);
      openWorkspace(id);
    });
  }
  async function pdf(q: Quote) {
    await run(async () => {
      const { proposal, estimate } = q;
      const budget = estimate?.budget;
      const original =
        proposal && budget
          ? estimate?.revisions?.find(
              (revision) =>
                revision.closedAt === budget.closedAt &&
                revision.totalCents === Math.round(proposal.amount * 100),
            )
          : undefined;
      const detailed = (original ?? budget)?.lines ?? [];
      const lines = detailed.length
        ? detailed.map(
            (l) =>
              l.code +
              " · " +
              l.description +
              " · " +
              l.quantity / 1000 +
              " " +
              l.unit +
              " × " +
              money(l.unitPriceCents / 100, language, 2) +
              " = " +
              money(l.amountCents / 100, language, 2),
          )
        : (q.proposal?.lines ?? []).map(
            (l) =>
              l.name +
              " · " +
              l.quantity +
              " " +
              l.unit +
              " × " +
              money(l.unitCents / 100, language, 2) +
              " = " +
              money(lineCents(l) / 100, language, 2),
          );
      await downloadPdf("home-connect-" + q.id, folio(q) + " · " + q.title, [
        state.professionals.find((p) => p.id === professionalId)?.name ?? "",
        ...[owner(q), q.request?.location, q.proposal?.description].filter(
          (x): x is string => Boolean(x),
        ),
        ...(q.proposal
          ? [
              t("Enviada", "Sent") + " · " + date(q.proposal.createdAt),
              t("Plazo estimado", "Estimated duration") +
                " · " +
                q.proposal.days +
                " " +
                t("días", "days"),
            ]
          : []),
        ...lines,
        t("Total", "Total") + " · " + money(q.amount ?? 0, language, 2),
      ]);
    });
  }
  return (
    <section className="contractor-quote-desk">
      <header className="cqt-title">
        <h1>
          <PiFileText aria-hidden="true" />
          {t("Cotizaciones", "Estimates")}
        </h1>
        <button disabled={!canCreate} onClick={() => openWorkspace()}>
          <PiPlus />
          {t("Nueva cotización", "New estimate")}
        </button>
      </header>
      <p>
        {t(
          "Prepara presupuestos, consulta su estado y da seguimiento a las propuestas enviadas.",
          "Prepare estimates and track proposals you send.",
        )}
      </p>
      <div className="cqt-metrics">
        {metrics.map(([Icon, text, value]) => (
          <div key={text}>
            <Icon aria-hidden="true" />
            <span>
              <b>{value}</b>
              {text}
            </span>
          </div>
        ))}
      </div>
      <div className="cqt-tools">
        <div
          className="cqt-tabs"
          role="group"
          aria-label={t("Estado de la cotización", "Estimate status")}
        >
          {(["all", ...stages] as const).map((s) => (
            <button
              key={s}
              aria-pressed={s === filter}
              onClick={() => {
                setFilter(s);
                setDuplicating(false);
              }}
            >
              {s === "all"
                ? t("Mis cotizaciones", "My estimates")
                : filterLabel[s]}{" "}
              ({s === "all" ? rows.length : count(s)})
            </button>
          ))}
        </div>
        <label className="cqt-search">
          <PiMagnifyingGlass />
          <input
            type="search"
            aria-label={t("Buscar cotizaciones", "Search estimates")}
            placeholder={t(
              "Buscar por folio, cliente o proyecto…",
              "Search by number, client or project…",
            )}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setDuplicating(false);
            }}
          />
        </label>
        <button
          className="cqt-control"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          {t("Filtros", "Filters")}
        </button>
        {filtersOpen && (
          <label>
            {t("Proyecto", "Project")}{" "}
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value);
                setDuplicating(false);
              }}
            >
              <option value="">{t("Todos", "All")}</option>
              {[
                ...new Set(
                  rows.flatMap((q) => (q.request ? [q.request.id] : [])),
                ),
              ].map((id) => (
                <option value={id} key={id}>
                  {requests.get(id)?.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="cqt-grid">
        <section
          className="cqt-panel cqt-table"
          tabIndex={0}
          aria-label={t("Mis cotizaciones", "My estimates")}
        >
          <table>
            <thead>
              <tr>
                {[
                  t("Folio", "Reference"),
                  t("Proyecto / servicio", "Project / service"),
                  t("Cliente", "Client"),
                  t("Monto (USD)", "Amount (USD)"),
                  t("Estado", "Status"),
                ].map((str) => (
                  <th scope="col" key={str}>
                    {str}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((q) => (
                <tr key={q.id} data-active={q === active}>
                  <td>
                    <button
                      aria-pressed={q === active}
                      onClick={() => select(q.id)}
                      aria-label={
                        t("Ver cotización", "View estimate") + " " + q.title
                      }
                    >
                      {folio(q)}
                    </button>
                  </td>
                  <td>
                    <div className="cqt-project">
                      {photo(q) && <img src={photo(q)} alt="" />}
                      {q.title}
                    </div>
                  </td>
                  <td>{owner(q) ?? "—"}</td>
                  <td>
                    {q.amount !== undefined
                      ? money(q.amount, language, 2)
                      : "—"}
                  </td>
                  <td>
                    <span className="cqt-badge" data-stage={q.stage}>
                      {label[q.stage]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && (
            <p className="cqt-empty">
              {t(
                "No hay cotizaciones para esta selección.",
                "No estimates match this selection.",
              )}
            </p>
          )}
        </section>
        <QuotePanel title={t("Detalle de la cotización", "Estimate details")}>
          {active ? (
            <div className="cqt-detail">
              <div className="cqt-project">
                {photo(active) && <img src={photo(active)} alt="" />}
                <div>
                  <h3>{folio(active)}</h3>
                  <p>{active.title}</p>
                </div>
                <span className="cqt-badge" data-stage={active.stage}>
                  {label[active.stage]}
                </span>
              </div>
              <dl>
                {[
                  [t("Cliente", "Client"), owner(active)],
                  [t("Ubicación", "Location"), active.request?.location],
                  [
                    t("Fecha de envío", "Sent on"),
                    active.proposal && date(active.proposal.createdAt),
                  ],
                  [
                    t("Monto total", "Total"),
                    active.amount !== undefined
                      ? money(active.amount, language, 2)
                      : undefined,
                  ],
                  [
                    t("Plazo estimado", "Estimated duration"),
                    active.proposal &&
                      active.proposal.days + " " + t("días", "days"),
                  ],
                ].map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value ?? "—"}</dd>
                  </div>
                ))}
              </dl>
              {active.proposal?.description && (
                <p className="cqt-note">{active.proposal.description}</p>
              )}
              {active.proposal?.ownerReview?.note && (
                <p className="cqt-note">
                  <strong>
                    {t("Comentario del cliente", "Customer feedback")}
                  </strong>
                  <br />
                  {active.proposal.ownerReview.note}
                </p>
              )}
              <div className="cqt-actions">
                {active.amount !== undefined && (
                  <button
                    className="cqt-primary"
                    disabled={busy}
                    onClick={() => void pdf(active)}
                  >
                    <PiDownload />
                    {t("Descargar PDF", "Download PDF")}
                  </button>
                )}
                {active.estimate && (
                  <button
                    disabled={busy}
                    onClick={() => openWorkspace(active.estimate!.id)}
                  >
                    {active.stage === "draft"
                      ? t("Editar presupuesto", "Edit estimate")
                      : t("Ver expediente", "View job file")}
                  </button>
                )}
                {!active.estimate && active.request && (
                  <a href={proposalHref(active.request.id)}>
                    {t(
                      "Ver partidas y seguimiento",
                      "View items and follow-up",
                    )}
                  </a>
                )}
                {active.estimate && (
                  <button
                    disabled={busy}
                    onClick={() => setDuplicating(!duplicating)}
                  >
                    {t("Duplicar", "Duplicate")}
                  </button>
                )}
                {active.request && !isGuestOwner(active.request.ownerId) && (
                  <a
                    href={
                      base +
                      "/messages?" +
                      new URLSearchParams({
                        owner: active.request.ownerId,
                        ...(active.proposal?.status === "submitted"
                          ? { quote: active.proposal.id }
                          : {}),
                      })
                    }
                  >
                    {active.proposal?.status === "submitted"
                      ? t(
                          "Recordar cotización por chat",
                          "Remind customer in chat",
                        )
                      : t("Conversar con el cliente", "Message customer")}
                  </a>
                )}
                {project && (
                  <a
                    href={base + "/projects/" + encodeURIComponent(project.id)}
                  >
                    {t("Ver proyecto", "View project")}
                  </a>
                )}
              </div>
              {duplicating && active.estimate && (
                <form
                  className="cqt-form"
                  onSubmit={(e) => void duplicate(e, active.estimate!)}
                >
                  <label>
                    {t("Nombre de la copia", "Copy name")}
                    <input
                      name="title"
                      maxLength={160}
                      defaultValue={(
                        active.title +
                        " · " +
                        t("Copia", "Copy")
                      ).slice(0, 160)}
                      required
                    />
                  </label>
                  <label>
                    {t("Solicitud vinculada", "Linked request")}
                    <select name="requestId">
                      <option value="">
                        {t("Obra externa", "External job")}
                      </option>
                      {workspace?.opportunities.map((r) => (
                        <option value={r.id} key={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    {t(
                      "La copia conserva las mediciones. El total se calculará con tu catálogo al cerrar el presupuesto.",
                      "The copy keeps the measurements. The total is calculated from your catalog when you finalize it.",
                    )}
                  </p>
                  <button className="cqt-primary" disabled={busy}>
                    {t("Crear copia", "Create copy")}
                  </button>
                </form>
              )}
            </div>
          ) : (
            <p className="cqt-empty">
              {t(
                "Selecciona una cotización para revisar su detalle.",
                "Select an estimate to review its details.",
              )}
            </p>
          )}
        </QuotePanel>
      </div>
      <div className="cqt-bottom">
        <QuotePanel title={t("Nueva cotización", "New estimate")}>
          <div className="cqt-detail">
            <p>
              {t(
                "Usa las partidas de tu catálogo y registra las mediciones para preparar un presupuesto.",
                "Use your catalog items and record takeoffs to build an estimate.",
              )}
            </p>
            <button
              className="cqt-primary"
              disabled={!canCreate}
              onClick={() => openWorkspace()}
            >
              <PiPlus />
              {t("Crear cotización", "Create estimate")}
            </button>
            <a href={base + "/requests"}>
              {t("Ver solicitudes recibidas", "View incoming requests")} ›
            </a>
          </div>
        </QuotePanel>
        <QuotePanel title={t("Resumen de cotizaciones", "Estimate breakdown")}>
          <div className="cqt-chart">
            <div
              aria-hidden="true"
              style={{
                background: segments.length
                  ? "conic-gradient(" + segments.join(",") + ")"
                  : "#e4e6e9",
              }}
            >
              <b>{rows.length}</b>
            </div>
            <ul>
              {stages.map((s) => (
                <li key={s}>
                  <i style={{ background: colors[s] }} />
                  {label[s]} · {count(s)}
                </li>
              ))}
            </ul>
          </div>
        </QuotePanel>
        <QuotePanel title={t("Cotizaciones recientes", "Recent estimates")}>
          <ul className="cqt-recent">
            {rows
              .filter((q) => q.proposal)
              .slice(0, 4)
              .map((q) => (
                <li key={q.id}>
                  <button
                    onClick={() => {
                      setFilter("all");
                      setScope("");
                      setQuery("");
                      select(q.id);
                    }}
                  >
                    {q.title}
                    <span className="cqt-badge" data-stage={q.stage}>
                      {label[q.stage]}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
          {!proposals.length && (
            <p className="cqt-empty">
              {t(
                "Todavía no has enviado cotizaciones.",
                "You have not sent estimates yet.",
              )}
            </p>
          )}
        </QuotePanel>
      </div>
    </section>
  );
}
