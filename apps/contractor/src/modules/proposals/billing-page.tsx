import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  PiCalendarBlank,
  PiChartBar,
  PiCheckCircle,
  PiClock,
  PiCreditCard,
  PiDownload,
  PiFileText,
  PiFunnel,
  PiPaperclip,
  PiPaperPlaneTilt,
  PiPlus,
  PiWallet,
  PiXCircle,
} from "react-icons/pi";
import { readToken } from "@/auth/auth-client";
import { readFileData } from "@/components/ecosystem/attachments-panel";
import { copy } from "@/components/ecosystem/primitives";
import {
  invoiceBalance,
  valuationQuantity,
  type EstimateWorkspace,
  type Invoice,
} from "@/domain/contractor-estimates";
import { isGuestOwner } from "@/domain/guest-quotes";
import { useStore } from "@/domain/store";
import { money, normalize, type Language } from "@/domain/types";
import { apiEndpoint } from "@/lib/api";
import {
  downloadDocument,
  downloadPdf,
  exportInvoice,
} from "@/lib/contractor-documents";
import { apiRequest } from "@/lib/http";
import { useContractorLeads } from "../operations/use-contractor-leads";
import "../projects/projects-page.css";
import "./billing-page.css";

const base = "#/workspace/contractor";
const endpoint = "/api/contractor/estimates";
type Status = "paid" | "pending" | "sent" | "overdue";
type Tab = "invoices" | "receipts" | "payments";
type Estimate = EstimateWorkspace["estimates"][number];
type Receipt = {
  id: string;
  name: string;
  invoiceId: string;
  estimateId: string;
  paymentReference: string;
  paymentSource: "external" | "stripe";
  createdAt: string;
};
type Row = {
  invoice: Invoice;
  estimate: Estimate;
  projectId?: string;
  title: string;
  customer: string;
  image?: string;
  concept: string;
  status: Status;
  paid: number;
  balance: number;
  sentAt?: string;
};
const phases = {
  paid: "completed",
  pending: "planned",
  sent: "progress",
  overdue: "overdue",
} as const;
const colors: Record<Status, string> = {
  paid: "#438f36",
  pending: "#e8a60f",
  sent: "#2680d7",
  overdue: "#c52a34",
};

function Panel({
  title,
  icon,
  children,
  action,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="cp-panel">
      <h2>
        {icon}
        {title}
        {action}
      </h2>
      <div className="cp-pad cp-flow">{children}</div>
    </section>
  );
}

export function BillingPage({
  language,
  estimateId,
}: {
  language: Language;
  estimateId?: string;
}) {
  const t = copy(language);
  const { state, professionalId, send } = useStore();
  const { data: leads } = useContractorLeads(professionalId);
  const [workspace, setWorkspace] = useState<EstimateWorkspace>();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [tab, setTab] = useState<Tab>("invoices");
  const [query, setQuery] = useState("");
  const [phase, setPhase] = useState("");
  const [scope, setScope] = useState(estimateId ?? "");
  const [sort, setSort] = useState("recent");
  const [filters, setFilters] = useState(false);
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState("");
  const [mode, setMode] = useState<"payment" | "receipt">();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [receiptError, setReceiptError] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
  useEffect(() => {
    let live = true;
    setLoadError("");
    setReceiptError("");
    apiRequest<EstimateWorkspace>(endpoint)
      .then((data) => {
        if (live) setWorkspace(data);
      })
      .catch((cause: Error) => {
        if (live) setLoadError(cause.message);
      });
    apiRequest<{ files: Receipt[] }>("/api/files?billing=1")
      .then(({ files }) => {
        if (live) setReceipts(files);
      })
      .catch((cause: Error) => {
        if (live) setReceiptError(cause.message);
      });
    return () => {
      live = false;
    };
  }, [reload]);
  const price = (cents: number) => money(cents / 100, language, 2);
  const stamp = (value?: string) =>
    value
      ? new Date(
          value.length === 10 ? value + "T12:00:00" : value,
        ).toLocaleDateString(language, { dateStyle: "medium" })
      : "—";
  const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
  const labels: Record<Status, string> = {
    paid: t("Pagada", "Paid"),
    pending: t("Pendiente", "Pending"),
    sent: t("Enviada", "Sent"),
    overdue: t("Vencida", "Overdue"),
  };
  const statuses = Object.keys(labels) as Status[];
  const estimateGroups = (workspace?.estimates ?? []).map((estimate) => {
    const proposal = state.proposals.find(
      (entry) => entry.contractorEstimateId === estimate.id,
    );
    const project = state.projects.find(
      (entry) =>
        entry.proposalId === proposal?.id &&
        entry.professionalId === professionalId,
    );
    const request = state.requests.find(
      (entry) => entry.id === estimate.requestId,
    );
    const person = request?.ownerId;
    const contact = leads?.contacts.find(
      (entry) =>
        entry.id === estimate.contactId || (person && entry.ownerId === person),
    );
    return {
      estimate,
      project,
      request,
      customer:
        contact?.company ||
        contact?.name ||
        leads?.owners[estimate.requestId] ||
        request?.guestContact?.name ||
        (person === "demo-owner"
          ? "Carolina Mendoza"
          : t("Cliente", "Customer")),
      title: project?.title ?? estimate.title,
    };
  });
  const entries = estimateGroups.flatMap(
    ({ estimate, project, request, customer, title }) =>
      (estimate.invoices ?? []).map((invoice): Row => {
        const balance = Math.max(0, invoiceBalance(invoice));
        const sentAt =
          invoice.sentAt ||
          state.messages.find(
            (message) => message.billing?.invoiceId === invoice.id,
          )?.createdAt;
        const status = !balance
          ? "paid"
          : invoice.dueDate && invoice.dueDate < today
            ? "overdue"
            : sentAt
              ? "sent"
              : "pending";
        const valuation = estimate.valuations.find(
          (record) => record.id === invoice.valuationId,
        );
        return {
          estimate,
          invoice,
          projectId: project?.id,
          title,
          customer,
          status,
          balance,
          paid: invoice.dueCents - invoiceBalance(invoice),
          sentAt,
          image: state.professionals.find(
            (record) =>
              record.id === professionalId &&
              request?.categoryId === record.categoryId,
          )?.portfolio[0]?.image,
          concept:
            invoice.concept ||
            valuation?.notes ||
            (valuation
              ? t("Valuación de obra", "Work valuation") +
                " · " +
                valuation.start +
                " – " +
                valuation.end
              : t("Liberación de retención", "Retainage release")),
        };
      }),
  );
  const filtered = entries
    .filter(
      (row) =>
        (!phase || row.status === phase) &&
        (!scope || row.estimate.id === scope) &&
        normalize(
          [row.invoice.number, row.title, row.customer, row.concept].join(" "),
        ).includes(normalize(query.trim())),
    )
    .sort((a, b) =>
      sort === "amount"
        ? b.invoice.dueCents - a.invoice.dueCents
        : sort === "project"
          ? a.title.localeCompare(b.title, language)
          : b.invoice.issuedAt.localeCompare(a.invoice.issuedAt),
    );
  const payments = filtered
    .flatMap((row) => row.invoice.payments.map((payment) => ({ row, payment })))
    .sort((a, b) => b.payment.receivedAt.localeCompare(a.payment.receivedAt));
  const files = receipts
    .flatMap((file) => {
      const row = filtered.find((entry) => entry.invoice.id === file.invoiceId);
      return row ? [{ row, file }] : [];
    })
    .sort((a, b) => b.file.createdAt.localeCompare(a.file.createdAt));
  const contextRows =
    tab === "invoices"
      ? filtered
      : tab === "payments"
        ? payments.map((entry) => entry.row)
        : files.map((entry) => entry.row);
  const chosen =
    contextRows.find((row) => row.invoice.id === selected) ?? contextRows[0];
  const eligible = estimateGroups.flatMap(({ estimate, title }) => {
    if (
      !estimate.budget ||
      !(estimate.requestId
        ? estimate.proposalStatus === "accepted"
        : estimate.agreement)
    )
      return [];
    const invoices = estimate.invoices ?? [];
    const items = estimate.valuations
      .filter(
        (valuation) =>
          valuation.status === "approved" &&
          valuation.amountCents > 0 &&
          !invoices.some((invoice) => invoice.valuationId === valuation.id),
      )
      .map((valuation) => ({
        id: estimate.id + ":" + valuation.id,
        estimate,
        valuation,
        title,
      }));
    return items;
  });
  const releasable = estimateGroups.filter(({ estimate }) => {
    const invoices = estimate.invoices ?? [];
    if (
      !estimate.budget ||
      !invoices.some((invoice) => invoice.retainedCents > 0) ||
      invoices.some((invoice) => !invoice.valuationId) ||
      estimate.changes?.some((item) => item.status === "submitted") ||
      estimate.valuations.some(
        (valuation) =>
          valuation.status === "submitted" ||
          (valuation.status === "approved" &&
            valuation.amountCents > 0 &&
            !invoices.some((invoice) => invoice.valuationId === valuation.id)),
      )
    )
      return false;
    const measured = valuationQuantity(estimate);
    return estimate.budget.lines.every(
      (line) => (measured.get(line.id) ?? 0) === line.quantity,
    );
  });
  const summary = entries.reduce(
    (result, row) => ({
      billed: result.billed + row.invoice.dueCents,
      paid: result.paid + row.paid,
      open: result.open + (row.status !== "overdue" ? row.balance : 0),
      overdue: result.overdue + (row.status === "overdue" ? row.balance : 0),
    }),
    { billed: 0, paid: 0, open: 0, overdue: 0 },
  );
  const dashboardStatus = statuses.map((value) => ({
    value,
    count: entries.filter((row) => row.status === value).length,
  }));
  let offset = 0;
  const slices = dashboardStatus
    .filter(({ count }) => count > 0)
    .map(({ value, count }) => {
      const start = offset;
      offset += (count / entries.length) * 100;
      return `${colors[value]} ${start}% ${offset}%`;
    });
  const months = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(
      Number(today.slice(0, 4)),
      Number(today.slice(5, 7)) - 6 + index,
      1,
      12,
    );
    const key = new Intl.DateTimeFormat("sv-SE").format(month).slice(0, 7);
    return {
      key,
      label: month.toLocaleDateString(language, {
        month: "short",
        year: "2-digit",
      }),
      total: entries
        .filter((row) => row.invoice.issuedAt.startsWith(key))
        .reduce((total, row) => total + row.invoice.dueCents, 0),
    };
  });
  const maximum = Math.max(1, ...months.map((month) => month.total));
  const metrics = [
    [
      PiFileText,
      t("Facturas totales", "Total invoices"),
      String(entries.length),
    ],
    [PiCheckCircle, t("Pagadas", "Paid"), String(dashboardStatus[0].count)],
    [PiClock, t("Pendientes", "Pending"), String(dashboardStatus[1].count)],
    [PiPaperPlaneTilt, t("Enviadas", "Sent"), String(dashboardStatus[2].count)],
    [PiXCircle, t("Vencidas", "Overdue"), String(dashboardStatus[3].count)],
    [
      PiChartBar,
      t("Monto facturado", "Invoiced amount"),
      price(summary.billed),
    ],
    [
      PiWallet,
      t("Monto cobrado", "Collected amount"),
      price(summary.paid),
      summary.billed
        ? new Intl.NumberFormat(language, { style: "percent" }).format(
            summary.paid / summary.billed,
          )
        : undefined,
    ],
  ] as const;
  const badge = (row: Row) => (
    <span className="cp-badge" data-phase={phases[row.status]}>
      {labels[row.status]}
    </span>
  );

  function choose(row: Row) {
    setSelected(row.invoice.id);
    setMode(undefined);
    setFeedback(undefined);
  }
  function searchChanged(update: () => void) {
    update();
    setMode(undefined);
  }
  async function run(task: () => Promise<void>, note?: string) {
    if (busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await task();
      if (note) setFeedback({ text: note });
    } catch (cause) {
      setFeedback({ error: true, text: (cause as Error).message });
    } finally {
      setBusy(false);
    }
  }
  async function save(body: Record<string, unknown>) {
    await apiRequest(endpoint, body);
    try {
      const current = await apiRequest<EstimateWorkspace>(endpoint);
      setWorkspace(current);
      return current;
    } catch {
      setReload((value) => value + 1);
      return undefined;
    }
  }
  function issue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const selected = eligible.find((entry) => entry.id === draft);
    const release = releasable.find(
      ({ estimate }) => "release:" + estimate.id === draft,
    );
    if (!selected && !release) return;
    void run(
      async () => {
        const current = await save(
          selected
            ? {
                action: "invoice",
                estimateId: selected.estimate.id,
                recordId: selected.valuation.id,
                dueDate: form.get("dueDate") || undefined,
                concept: form.get("concept") || undefined,
              }
            : { action: "release-retention", estimateId: release!.estimate.id },
        );
        const estimate = current?.estimates.find(
          (entry) =>
            entry.id === (selected?.estimate.id ?? release?.estimate.id),
        );
        const invoice = estimate?.invoices?.find((entry) =>
          selected
            ? entry.valuationId === selected.valuation.id
            : !entry.valuationId,
        );
        if (invoice) setSelected(invoice.id);
        setCreating(false);
        setDraft("");
        setTab("invoices");
        setPhase("");
        setQuery("");
        setScope("");
      },
      t("Factura emitida.", "Invoice issued."),
    );
  }
  function sendInvoice(row: Row) {
    if (busy || row.sentAt) return;
    if (!row.projectId) {
      if (row.estimate.requestId) return;
      void run(
        async () => {
          await save({
            action: "mark-invoice-sent",
            estimateId: row.estimate.id,
            recordId: row.invoice.id,
          });
        },
        t("Envío externo registrado.", "External delivery recorded."),
      );
      return;
    }
    const request = state.requests.find(
      (item) => item.id === row.estimate.requestId,
    );
    if (!request || isGuestOwner(request.ownerId)) return;
    setBusy(true);
    setFeedback(undefined);
    send(
      {
        type: "invoiceNotice",
        projectId: row.projectId,
        invoiceId: row.invoice.id,
        number: row.invoice.number,
        language,
      },
      (pending) =>
        void pending
          .then(() =>
            setFeedback({
              text: t(
                "Factura enviada por Mensajes.",
                "Invoice sent in Messages.",
              ),
            }),
          )
          .catch(() =>
            setFeedback({
              error: true,
              text: t(
                "No se pudo enviar la factura.",
                "Could not send the invoice.",
              ),
            }),
          )
          .finally(() => setBusy(false)),
    );
  }
  function registerPayment(event: FormEvent<HTMLFormElement>, row: Row) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amountCents = Math.round(Number(form.get("amount")) * 100);
    if (amountCents < 1 || amountCents > row.balance || !form.has("confirmed"))
      return;
    void run(
      async () => {
        await save({
          action: "payment",
          estimateId: row.estimate.id,
          recordId: row.invoice.id,
          amountCents,
          reference: form.get("reference"),
        });
        setMode(undefined);
      },
      t(
        "Pago registrado. El saldo se actualizó.",
        "Payment recorded. The balance was updated.",
      ),
    );
  }
  function attach(event: FormEvent<HTMLFormElement>, row: Row) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payment = row.invoice.payments[Number(form.get("payment"))];
    const file = form.get("receipt");
    if (!payment || !(file instanceof File)) return;
    void run(
      async () => {
        if (!file.size || file.size > 5 * 1024 * 1024)
          throw Error(
            t("Elige un archivo de hasta 5 MB.", "Choose a file up to 5 MB."),
          );
        const result = await apiRequest<{ file: Receipt }>("/api/files", {
          purpose: "invoice-receipt",
          targetId: row.projectId || row.estimate.id,
          name: file.name.slice(0, 120),
          billing: {
            estimateId: row.estimate.id,
            invoiceId: row.invoice.id,
            reference: payment.reference,
            source: payment.source,
          },
          data: await readFileData(file),
        });
        setReceipts((files) => [result.file, ...files]);
        setMode(undefined);
      },
      t("Comprobante adjuntado al pago.", "Proof of payment attached."),
    );
  }
  function downloadReceipt(file: Receipt) {
    void run(async () => {
      const response = await fetch(apiEndpoint("/media/" + file.id), {
        headers: { Authorization: "Bearer " + readToken() },
      });
      if (!response.ok)
        throw Error(
          t("Comprobante no disponible.", "Proof of payment unavailable."),
        );
      downloadDocument(await response.blob(), file.name);
    });
  }
  function paymentPdf(row: Row, payment: Invoice["payments"][number]) {
    return downloadPdf(
      "comprobante-" +
        row.invoice.number +
        "-" +
        payment.receivedAt.replace(/\D/g, ""),
      t("Comprobante de pago", "Payment receipt"),
      [
        row.title,
        row.invoice.number,
        row.customer,
        stamp(payment.receivedAt),
        t("Referencia", "Reference") + " · " + payment.reference,
        t("Importe recibido", "Amount received") +
          " · " +
          price(payment.amountCents),
      ],
    );
  }
  const report = () =>
    run(() =>
      downloadPdf(
        "home-connect-facturacion",
        t("Reporte de facturación", "Billing report"),
        [
          t("Facturas de la selección", "Selected invoices") +
            " · " +
            filtered.length,
          ...filtered.flatMap((row) => [
            row.invoice.number + " · " + row.title + " · " + row.customer,
            stamp(row.invoice.issuedAt) +
              " · " +
              labels[row.status] +
              " · " +
              price(row.invoice.dueCents) +
              " · " +
              t("Saldo", "Balance") +
              " " +
              price(row.balance),
          ]),
        ],
      ),
    );

  return (
    <section className="cp-page bill-page">
      <header className="cp-title">
        <PiFileText aria-hidden="true" />
        <h1>{t("Facturación", "Billing")}</h1>
        <button
          className="cp-button"
          type="button"
          onClick={() => {
            setCreating(!creating);
            setMode(undefined);
          }}
          disabled={!workspace || busy}
        >
          <PiPlus aria-hidden="true" /> {t("Nueva factura", "New invoice")}
        </button>
      </header>
      <p>
        {t(
          "Emite facturas desde valuaciones aprobadas, compártelas con tus clientes y registra pagos y comprobantes.",
          "Issue invoices from approved valuations, share them with customers, and record payments and receipts.",
        )}
      </p>
      {feedback && (
        <p className="bill-feedback" role={feedback.error ? "alert" : "status"}>
          {feedback.text}
        </p>
      )}
      {loadError && (
        <p role="alert">
          {loadError}{" "}
          <button className="cp-button" onClick={() => setReload(reload + 1)}>
            {t("Reintentar", "Retry")}
          </button>
        </p>
      )}
      {receiptError && (
        <p role="alert">
          {t(
            "No se pudieron cargar los comprobantes.",
            "Proofs of payment could not be loaded.",
          )}{" "}
          <button className="cp-button" onClick={() => setReload(reload + 1)}>
            {t("Reintentar", "Retry")}
          </button>
        </p>
      )}
      {!workspace && !loadError && (
        <p role="status">{t("Cargando facturación…", "Loading billing…")}</p>
      )}
      <div className="cp-metrics bill-metrics">
        {metrics.map(([Icon, label, value, percentage]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>
              <strong>{workspace ? value : "—"}</strong>
              {label}
              {percentage && <> · {percentage}</>}
            </span>
          </div>
        ))}
      </div>
      {creating && (
        <Panel
          title={t("Emitir factura", "Issue invoice")}
          icon={<PiPlus aria-hidden="true" />}
        >
          {eligible.length || releasable.length ? (
            <form className="cp-flow cp-form" onSubmit={issue}>
              <label>
                {t(
                  "Valuación aprobada o retención",
                  "Approved valuation or retainage",
                )}
                <select
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  required
                >
                  <option value="">{t("Seleccionar", "Select")}</option>
                  {eligible.map(({ id, valuation, title }) => (
                    <option key={id} value={id}>
                      {title} · {valuation.start} – {valuation.end} ·{" "}
                      {price(valuation.amountCents)} {t("brutos", "gross")}
                    </option>
                  ))}
                  {releasable.map(({ estimate, title }) => (
                    <option key={estimate.id} value={"release:" + estimate.id}>
                      {title} · {t("Liberar retención", "Release retainage")}
                    </option>
                  ))}
                </select>
              </label>
              {!draft.startsWith("release:") && (
                <>
                  <label>
                    {t("Vencimiento (opcional)", "Due date (optional)")}
                    <input type="date" name="dueDate" />
                  </label>
                  <label>
                    {t("Concepto (opcional)", "Description (optional)")}
                    <textarea name="concept" maxLength={600} rows={2} />
                  </label>
                </>
              )}
              <button className="cp-button cp-primary" disabled={busy}>
                {t("Generar factura", "Generate invoice")}
              </button>
            </form>
          ) : (
            <p>
              {t(
                "No hay valuaciones aprobadas por facturar. Revisa el expediente de obra.",
                "There are no approved valuations left to invoice. Check the job file.",
              )}
            </p>
          )}
          <a className="cp-link" href={base + "/valuations?section=valuations"}>
            {t("Abrir valuaciones", "Open valuations")}
          </a>
        </Panel>
      )}
      <div className="cp-actions">
        {(
          [
            ["invoices", t("Mis facturas", "My invoices"), filtered.length],
            ["receipts", t("Comprobantes", "Proofs of payment"), files.length],
            ["payments", t("Pagos", "Payments"), payments.length],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            className="cp-button"
            aria-pressed={tab === key}
            onClick={() => {
              setTab(key);
              setMode(undefined);
            }}
          >
            {label} ({count})
          </button>
        ))}
        <label className="cp-search">
          <input
            aria-label={t("Buscar factura", "Search invoices")}
            placeholder={t(
              "Folio, proyecto o cliente…",
              "Number, project, or customer…",
            )}
            value={query}
            onChange={(event) =>
              searchChanged(() => setQuery(event.target.value))
            }
          />
        </label>
        <button
          className="cp-button"
          aria-expanded={filters}
          onClick={() => setFilters(!filters)}
        >
          <PiFunnel aria-hidden="true" /> {t("Filtros", "Filters")}
        </button>
        <button
          className="cp-button"
          disabled={busy || !filtered.length}
          onClick={() => void report()}
        >
          <PiDownload aria-hidden="true" /> {t("Reporte PDF", "PDF report")}
        </button>
      </div>
      {(filters || scope) && (
        <div className="cp-actions">
          <label>
            {t("Estado", "Status")}{" "}
            <select
              value={phase}
              onChange={(event) =>
                searchChanged(() => setPhase(event.target.value))
              }
            >
              <option value="">{t("Todos", "All")}</option>
              {statuses.map((key) => (
                <option key={key} value={key}>
                  {labels[key]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Proyecto o expediente", "Project or job file")}{" "}
            <select
              value={scope}
              onChange={(event) =>
                searchChanged(() => setScope(event.target.value))
              }
            >
              <option value="">{t("Todos", "All")}</option>
              {estimateGroups.map(({ estimate, title }) => (
                <option key={estimate.id} value={estimate.id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Orden", "Sort")}{" "}
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              <option value="recent">
                {t("Más recientes", "Most recent")}
              </option>
              <option value="amount">
                {t("Mayor monto", "Highest amount")}
              </option>
              <option value="project">{t("Proyecto", "Project")}</option>
            </select>
          </label>
          <button
            className="cp-button"
            onClick={() =>
              searchChanged(() => {
                setPhase("");
                setScope("");
                setQuery("");
                setSort("recent");
              })
            }
          >
            {t("Limpiar filtros", "Clear filters")}
          </button>
        </div>
      )}
      <div className="cp-main bill-main">
        <Panel
          title={
            tab === "invoices"
              ? t("Mis facturas", "My invoices")
              : tab === "payments"
                ? t("Historial de pagos", "Payment history")
                : t("Comprobantes adjuntos", "Attached proofs of payment")
          }
          icon={<PiFileText aria-hidden="true" />}
        >
          {!contextRows.length ? (
            <p>
              {tab === "invoices"
                ? t(
                    "No hay facturas para esta selección.",
                    "No invoices for this selection.",
                  )
                : tab === "payments"
                  ? t(
                      "No hay pagos para esta selección.",
                      "No payments for this selection.",
                    )
                  : t(
                      "No hay comprobantes adjuntos para esta selección.",
                      "No proofs of payment for this selection.",
                    )}
            </p>
          ) : (
            <div className="cp-scroll">
              <table className="cp-table bill-table">
                <thead>
                  <tr>
                    {(tab === "invoices"
                      ? [
                          t("Folio", "Number"),
                          t("Proyecto", "Project"),
                          t("Cliente", "Customer"),
                          t("Monto (USD)", "Amount (USD)"),
                          t("Estado", "Status"),
                        ]
                      : [
                          t("Folio", "Number"),
                          t("Fecha", "Date"),
                          tab === "payments"
                            ? t("Referencia", "Reference")
                            : t("Archivo", "File"),
                          tab === "payments"
                            ? t("Monto (USD)", "Amount (USD)")
                            : t("Acción", "Action"),
                        ]
                    ).map((label) => (
                      <th scope="col" key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tab === "invoices" &&
                    filtered.map((row) => (
                      <tr
                        key={row.invoice.id}
                        data-selected={chosen?.invoice.id === row.invoice.id}
                      >
                        <td>
                          <button
                            className="cp-link"
                            aria-pressed={chosen?.invoice.id === row.invoice.id}
                            onClick={() => choose(row)}
                          >
                            {row.invoice.number}
                          </button>
                        </td>
                        <td>
                          <b>{row.title}</b>
                        </td>
                        <td>{row.customer}</td>
                        <td>{price(row.invoice.dueCents)}</td>
                        <td>{badge(row)}</td>
                      </tr>
                    ))}
                  {tab === "payments" &&
                    payments.map(({ row, payment }) => (
                      <tr
                        key={
                          row.invoice.id +
                          ":" +
                          payment.source +
                          ":" +
                          payment.reference
                        }
                      >
                        <td>
                          <button
                            className="cp-link"
                            onClick={() => choose(row)}
                          >
                            {row.invoice.number}
                          </button>
                        </td>
                        <td>{stamp(payment.receivedAt)}</td>
                        <td>
                          {payment.reference}
                          <small>
                            {payment.source === "stripe"
                              ? "Stripe"
                              : t("Cobro externo", "External payment")}
                          </small>
                        </td>
                        <td>{price(payment.amountCents)}</td>
                      </tr>
                    ))}
                  {tab === "receipts" &&
                    files.map(({ row, file }) => (
                      <tr key={file.id}>
                        <td>
                          <button
                            className="cp-link"
                            onClick={() => choose(row)}
                          >
                            {row.invoice.number}
                          </button>
                        </td>
                        <td>{stamp(file.createdAt)}</td>
                        <td>{file.name}</td>
                        <td>
                          <button
                            className="cp-button"
                            onClick={() => downloadReceipt(file)}
                            disabled={busy}
                          >
                            {t("Descargar", "Download")}
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel
          title={t("Detalle de factura", "Invoice details")}
          icon={<PiFileText aria-hidden="true" />}
          action={
            chosen && (
              <small className="bill-folio">{chosen.invoice.number}</small>
            )
          }
        >
          {chosen ? (
            <div className="cp-flow" key={chosen.invoice.id}>
              <header className="cp-detail-title bill-detail-head">
                {chosen.image && (
                  <div className="cp-photo">
                    <img src={chosen.image} alt="" />
                  </div>
                )}
                <div>
                  <h3>{chosen.title}</h3>
                  <p>{chosen.customer}</p>
                </div>
                {badge(chosen)}
              </header>
              <dl className="cp-facts">
                {[
                  [
                    t("Fecha de emisión", "Issue date"),
                    stamp(chosen.invoice.issuedAt),
                  ],
                  [t("Vencimiento", "Due date"), stamp(chosen.invoice.dueDate)],
                  [t("Concepto", "Description"), chosen.concept],
                  [
                    t("Importe bruto", "Gross amount"),
                    price(chosen.invoice.grossCents),
                  ],
                  [
                    t("Retención", "Retainage"),
                    price(chosen.invoice.retainedCents),
                  ],
                  [
                    t("Monto facturado", "Invoiced amount"),
                    price(chosen.invoice.dueCents),
                  ],
                  [t("Monto cobrado", "Collected amount"), price(chosen.paid)],
                  [t("Saldo", "Balance"), price(chosen.balance)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
                {chosen.sentAt && (
                  <div>
                    <dt>{t("Enviada", "Sent")}</dt>
                    <dd>{stamp(chosen.sentAt)}</dd>
                  </div>
                )}
              </dl>
              <div className="cp-actions">
                {!chosen.sentAt && chosen.projectId && (
                  <button
                    className="cp-button cp-primary"
                    disabled={busy}
                    onClick={() => sendInvoice(chosen)}
                  >
                    <PiPaperPlaneTilt /> {t("Enviar factura", "Send invoice")}
                  </button>
                )}
                {!chosen.sentAt && !chosen.estimate.requestId && (
                  <button
                    className="cp-button"
                    disabled={busy}
                    onClick={() => sendInvoice(chosen)}
                  >
                    {t(
                      "Marcar enviada fuera de Home Connect",
                      "Mark as sent outside Home Connect",
                    )}
                  </button>
                )}
                <button
                  className="cp-button"
                  disabled={!chosen.balance || busy}
                  onClick={() => setMode("payment")}
                >
                  <PiCreditCard /> {t("Registrar pago", "Record payment")}
                </button>
                <button
                  className="cp-button"
                  disabled={!chosen.invoice.payments.length || busy}
                  onClick={() => setMode("receipt")}
                >
                  <PiPaperclip />{" "}
                  {t("Adjuntar comprobante", "Attach proof of payment")}
                </button>
                <button
                  className="cp-button"
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      exportInvoice(
                        chosen.title,
                        { ...chosen.invoice, concept: chosen.concept },
                        chosen.paid,
                        language,
                      ),
                    )
                  }
                >
                  <PiDownload />{" "}
                  {t("Descargar factura PDF", "Download invoice PDF")}
                </button>
              </div>
              {mode === "payment" && (
                <form
                  className="cp-flow cp-form"
                  onSubmit={(event) => registerPayment(event, chosen)}
                >
                  <label>
                    {t("Importe recibido (USD)", "Amount received (USD)")}
                    <input
                      type="number"
                      name="amount"
                      min=".01"
                      max={chosen.balance / 100}
                      step=".01"
                      required
                    />
                  </label>
                  <label>
                    {t("Referencia del pago", "Payment reference")}
                    <input name="reference" required maxLength={160} />
                  </label>
                  <label className="cp-check">
                    <input name="confirmed" type="checkbox" required />{" "}
                    {t(
                      "Confirmo que recibí este pago.",
                      "I confirm that I received this payment.",
                    )}
                  </label>
                  <div className="cp-actions">
                    <button className="cp-button cp-primary" disabled={busy}>
                      {t("Guardar pago", "Save payment")}
                    </button>
                    <button
                      className="cp-button"
                      type="button"
                      onClick={() => setMode(undefined)}
                    >
                      {t("Cancelar", "Cancel")}
                    </button>
                  </div>
                </form>
              )}
              {mode === "receipt" && (
                <form
                  className="cp-flow cp-form"
                  onSubmit={(event) => attach(event, chosen)}
                >
                  <label>
                    {t("Pago asociado", "Associated payment")}
                    <select name="payment">
                      {chosen.invoice.payments.map((payment, index) => (
                        <option
                          value={index}
                          key={payment.source + ":" + payment.reference}
                        >
                          {payment.reference} · {price(payment.amountCents)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t(
                      "Comprobante (PDF o imagen, hasta 5 MB)",
                      "Proof of payment (PDF or image, up to 5 MB)",
                    )}
                    <input
                      type="file"
                      name="receipt"
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      required
                    />
                  </label>
                  <div className="cp-actions">
                    <button className="cp-button cp-primary" disabled={busy}>
                      {t("Guardar comprobante", "Save proof of payment")}
                    </button>
                    <button
                      className="cp-button"
                      type="button"
                      onClick={() => setMode(undefined)}
                    >
                      {t("Cancelar", "Cancel")}
                    </button>
                  </div>
                </form>
              )}
              {chosen.invoice.payments.length > 0 && (
                <details className="cp-folder">
                  <summary>
                    {t("Pagos y comprobantes", "Payments and proofs")} (
                    {chosen.invoice.payments.length})
                  </summary>
                  {chosen.invoice.payments.map((payment) => (
                    <div
                      className="bill-record"
                      key={payment.source + ":" + payment.reference}
                    >
                      <div>
                        <b>{price(payment.amountCents)}</b> ·{" "}
                        {stamp(payment.receivedAt)}{" "}
                        <small>{payment.reference}</small>
                      </div>
                      <button
                        className="cp-button"
                        disabled={busy}
                        onClick={() =>
                          void run(() => paymentPdf(chosen, payment))
                        }
                      >
                        {t("Comprobante PDF", "Receipt PDF")}
                      </button>
                      {receipts
                        .filter(
                          (file) =>
                            file.invoiceId === chosen.invoice.id &&
                            file.paymentReference === payment.reference &&
                            file.paymentSource === payment.source,
                        )
                        .map((file) => (
                          <button
                            key={file.id}
                            className="cp-button"
                            disabled={busy}
                            onClick={() => downloadReceipt(file)}
                          >
                            <PiDownload /> {file.name}
                          </button>
                        ))}
                    </div>
                  ))}
                </details>
              )}
            </div>
          ) : (
            <p>
              {t(
                "Selecciona una factura para consultar los importes y cobros.",
                "Select an invoice to see its amounts and payments.",
              )}
            </p>
          )}
        </Panel>
      </div>
      <div className="cp-bottom bill-bottom">
        <Panel
          title={t("Facturación por estado", "Invoices by status")}
          icon={<PiChartBar aria-hidden="true" />}
        >
          <div className="cp-distribution">
            <div
              className="cp-ring"
              style={{
                background: slices.length
                  ? `conic-gradient(${slices.join(",")})`
                  : "#e8edf0",
              }}
            >
              <b>
                {entries.length}
                <small>{t("Facturas", "Invoices")}</small>
              </b>
            </div>
            <ul>
              {dashboardStatus.map(({ value, count }) => (
                <li key={value}>
                  <i style={{ background: colors[value] }} />
                  {labels[value]}{" "}
                  <b>
                    {count} (
                    {entries.length
                      ? Math.round((count / entries.length) * 100)
                      : 0}
                    %)
                  </b>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
        <Panel
          title={t("Facturación mensual (USD)", "Monthly invoicing (USD)")}
          icon={<PiCalendarBlank aria-hidden="true" />}
        >
          <div className="bill-months">
            {months.map((month) => (
              <div
                key={month.key}
                aria-label={month.label + " · " + price(month.total)}
              >
                <span title={price(month.total)}>
                  {(month.total / 100).toLocaleString(language, {
                    maximumFractionDigits: 2,
                  })}
                </span>
                <div>
                  <i style={{ height: (month.total / maximum) * 100 + "%" }} />
                </div>
                <small>{month.label}</small>
              </div>
            ))}
          </div>
        </Panel>
        <Panel
          title={t("Cobranza y saldo", "Collections and balance")}
          icon={<PiWallet aria-hidden="true" />}
        >
          <dl className="cp-facts">
            {(
              [
                [t("Total facturado", "Total invoiced"), summary.billed],
                [t("Total cobrado", "Total collected"), summary.paid],
                [t("Por cobrar", "Outstanding"), summary.open],
                [t("Vencido", "Overdue"), summary.overdue],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <b>{price(value)}</b>
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </section>
  );
}
