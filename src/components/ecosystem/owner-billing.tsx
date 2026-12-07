import { useEffect, useState } from "react";
import {
  PiCreditCard,
  PiFileText,
  PiCheckCircle,
  PiClock,
  PiCalendarBlank,
  PiDownload,
} from "react-icons/pi";
import { useStore } from "@/domain/store";
import { money, type Language } from "@/domain/types";
import type { ClientEstimate, Invoice } from "@/domain/contractor-estimates";
import { isPublicWebUrl } from "@/domain/social-links";
import { apiRequest } from "@/lib/http";
import { downloadPdf, exportInvoice } from "@/lib/contractor-documents";
import { copy } from "./primitives";
import "./owner-billing.css";
export function OwnerBilling({ language, projectId, invoiceId }: { language: Language; projectId?: string; invoiceId?: string }) {
  const { state } = useStore(),
    t = copy(language),
    [scope, setScope] = useState(projectId ?? ""),
    [status, setStatus] = useState("all"),
    [tab, setTab] = useState("invoices"),
    [picked, setPicked] = useState(invoiceId ?? ""),
    [records, setRecords] = useState<Record<string, ClientEstimate>>({}),
    [version, setVersion] = useState(0),
    [loading, setLoading] = useState(true),
    [partial, setPartial] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const projects = state.projects,
    commercial = projects.filter((p) =>
      state.proposals.some(
        (q) => q.id === p.proposalId && q.contractorEstimateId,
      ),
    ),
    keys = JSON.stringify(commercial.map((p) => p.id));
  useEffect(() => {
    let live = true;
    setLoading(true);
    Promise.allSettled(
      (JSON.parse(keys) as string[]).map(
        async (id) =>
          [
            id,
            await apiRequest<ClientEstimate>(
              "/api/owner/estimate?project=" + encodeURIComponent(id),
            ),
          ] as const,
      ),
    ).then((rs) => {
      if (live) {
        setRecords(
          Object.fromEntries(
            rs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
          ),
        );
        setPartial(rs.some((r) => r.status === "rejected"));
        setLoading(false);
      }
    });
    return () => {
      live = false;
    };
  }, [keys, version]);
  const today = new Intl.DateTimeFormat("sv-SE").format(new Date()),
    amount = (v: number) => money(v / 100, language, 2),
    date = (s: string) =>
      new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString(
        language,
      );
  const labels = {
    all: t("Todas", "All"),
    paid: t("Pagadas", "Paid"),
    pending: t("Pendientes", "Pending"),
    overdue: t("Vencidas", "Overdue"),
  };
  const invoices = commercial
    .filter((p) => !scope || p.id === scope)
    .flatMap((project) =>
      (records[project.id]?.invoices ?? []).map((inv) => ({
        inv,
        project,
        status:
          inv.paidCents >= inv.dueCents
            ? ("paid" as const)
            : inv.dueDate && inv.dueDate < today
              ? ("overdue" as const)
              : ("pending" as const),
      })),
    )
    .sort((a, b) => b.inv.issuedAt.localeCompare(a.inv.issuedAt));
  const rows = invoices.filter((r) => status === "all" || r.status === status),
    payments = rows
      .flatMap((row) => (row.inv.payments ?? []).map((pay) => ({ row, pay })))
      .sort((a, b) => b.pay.receivedAt.localeCompare(a.pay.receivedAt));
  const current =
    rows.find((r) => r.inv.id === picked) ??
    (tab === "invoices" ? rows[0] : payments[0]?.row);
  type Row = (typeof invoices)[number];
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("No se pudo completar la operación.", "Operation failed."),
      );
    } finally {
      setBusy(false);
    }
  }
  function receipt(r: Row, p: Invoice["payments"][number]) {
    return downloadPdf(
      "home-connect-" +
        r.inv.number +
        "-" +
        p.receivedAt.replace(/[^0-9]/g, ""),
      t("Comprobante de pago", "Payment receipt"),
      [
        r.project.title,
        r.inv.number,
        t("Referencia", "Reference") + " · " + p.reference,
        date(p.receivedAt),
        t("Importe recibido", "Amount received") +
          " · " +
          amount(p.amountCents) +
          " USD",
      ],
    );
  }
  async function checkout(r: Row, verifyOnly: boolean) {
    const result = await apiRequest<{
      workspace: ClientEstimate;
      checkoutUrl?: string;
    }>("/api/owner/estimate?project=" + encodeURIComponent(r.project.id), {
      action: "checkout",
      estimateId: records[r.project.id].estimateId,
      recordId: r.inv.id,
      verifyOnly,
    });
    setRecords((old) => ({ ...old, [r.project.id]: result.workspace }));
    if (result.checkoutUrl && !verifyOnly)
      window.location.assign(result.checkoutUrl);
  }
  const legacy = projects.filter(
    (p) => (!scope || scope === p.id) && !commercial.some((c) => c.id === p.id),
  );
  return (
    <section className="owner-billing">
      <header className="ob-head">
        <div>
          <h2>
            <PiCreditCard />
            {t("Pagos y facturas", "Payments and invoices")}
          </h2>
          <p>
            {t(
              "Consulta los importes, saldos y comprobantes de tus proyectos.",
              "Review project invoices, balances and receipts.",
            )}
          </p>
        </div>
        <div className="ob-metrics">
          {(
            [
              ["all", PiFileText, t("Facturas totales", "Total invoices")],
              ["paid", PiCheckCircle, labels.paid],
              ["pending", PiClock, labels.pending],
              ["overdue", PiCalendarBlank, labels.overdue],
            ] as const
          ).map(([s, Icon, label]) => (
            <button
              key={s}
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
            >
              <Icon />
              <span>
                <b>
                  {s === "all"
                    ? invoices.length
                    : invoices.filter((i) => i.status === s).length}
                </b>
                {label}
              </span>
            </button>
          ))}
        </div>
      </header>
      <div className="ob-tools">
        <div>
          {[
            ["invoices", t("Facturas", "Invoices"), rows.length],
            [
              "payments",
              t("Pagos realizados", "Payments made"),
              payments.length,
            ],
            ["receipts", t("Comprobantes", "Receipts"), payments.length],
          ].map(([v, label, n]) => (
            <button
              key={v}
              aria-pressed={tab === v}
              onClick={() => setTab(String(v))}
            >
              {label} ({n})
            </button>
          ))}
        </div>
        <select
          aria-label={t("Proyecto", "Project")}
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="">
            {t("Todos mis proyectos", "All my projects")}
          </option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <button
          disabled={
            busy ||
            loading ||
            !(tab === "invoices" ? rows.length : payments.length)
          }
          onClick={() =>
            void run(() =>
              downloadPdf(
                "home-connect-reporte",
                t("Reporte de pagos y facturas", "Billing report"),
                tab === "invoices"
                  ? rows.map((r) =>
                      [
                        r.inv.number,
                        r.project.title,
                        labels[r.status],
                        amount(r.inv.dueCents) + " USD",
                        t("Saldo", "Balance") +
                          " " +
                          amount(r.inv.dueCents - r.inv.paidCents),
                      ].join(" · "),
                    )
                  : payments.map(({ row, pay }) =>
                      [
                        row.inv.number,
                        row.project.title,
                        date(pay.receivedAt),
                        pay.reference,
                        amount(pay.amountCents) + " USD",
                      ].join(" · "),
                    ),
              ),
            )
          }
        >
          <PiDownload />
          {t("Descargar reporte", "Download report")}
        </button>
      </div>
      {partial && (
        <p role="alert">
          {t(
            "Algunas facturas no se pudieron cargar.",
            "Some invoices could not be loaded.",
          )}{" "}
          <button onClick={() => setVersion((n) => n + 1)}>
            {t("Reintentar", "Retry")}
          </button>
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="ob-scroll">
        <table>
          <thead>
            <tr>
              {(tab === "invoices"
                ? [
                    t("Factura", "Invoice"),
                    t("Proyecto", "Project"),
                    t("Monto (USD)", "Amount (USD)"),
                    t("Estado", "Status"),
                    t("Emisión", "Issued"),
                    t("Vencimiento", "Due date"),
                    t("Acciones", "Actions"),
                  ]
                : [
                    t("Referencia", "Reference"),
                    t("Proyecto", "Project"),
                    t("Factura", "Invoice"),
                    t("Monto (USD)", "Amount (USD)"),
                    t("Fecha", "Date"),
                    t("Acciones", "Actions"),
                  ]
              ).map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tab === "invoices"
              ? rows.map((r) => (
                  <tr
                    key={r.inv.id}
                    data-current={r.inv.id === current?.inv.id}
                  >
                    <td>{r.inv.number}</td>
                    <td>{r.project.title}</td>
                    <td>{amount(r.inv.dueCents)}</td>
                    <td>
                      <span className={"ob-status " + r.status}>
                        {labels[r.status]}
                      </span>
                    </td>
                    <td>{date(r.inv.issuedAt)}</td>
                    <td>{r.inv.dueDate ? date(r.inv.dueDate) : "—"}</td>
                    <td>
                      <button onClick={() => setPicked(r.inv.id)}>
                        {t("Ver", "View")}
                      </button>
                    </td>
                  </tr>
                ))
              : payments.map(({ row: r, pay: p }) => (
                  <tr key={r.inv.id + p.reference}>
                    <td>{p.reference}</td>
                    <td>{r.project.title}</td>
                    <td>{r.inv.number}</td>
                    <td>{amount(p.amountCents)}</td>
                    <td>{date(p.receivedAt)}</td>
                    <td>
                      <button
                        disabled={busy}
                        onClick={() => {
                          setPicked(r.inv.id);
                          if (tab === "receipts") void run(() => receipt(r, p));
                        }}
                      >
                        {tab === "receipts"
                          ? "PDF"
                          : t("Ver factura", "View invoice")}
                      </button>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!(tab === "invoices" ? rows.length : payments.length) && (
        <p role="status">
          {loading
            ? t("Cargando facturas…", "Loading invoices…")
            : tab === "invoices"
              ? t(
                  "Sin facturas para esta selección.",
                  "No invoices for this selection.",
                )
              : t(
                  "Sin pagos registrados para esta selección.",
                  "No payments recorded for this selection.",
                )}
        </p>
      )}
      <div className="ob-bottom">
        <section>
          <h3>{t("Detalle de la factura", "Invoice details")}</h3>
          {current ? (
            <>
              <h4>
                {current.inv.number} · {current.project.title}
              </h4>
              <p>
                {
                  state.professionals.find(
                    (p) => p.id === current.project.professionalId,
                  )?.name
                }
              </p>
              {current.inv.concept && <p>{current.inv.concept}</p>}
              {records[current.project.id]?.valuations
                .find((v) => v.id === current.inv.valuationId)
                ?.lines.map((l) => (
                  <p key={l.itemId}>
                    {l.description} · {l.quantity / 1000} {l.unit} ·{" "}
                    {amount(l.amountCents)}
                  </p>
                ))}
              <dl>
                {[
                  [t("Importe bruto", "Gross amount"), current.inv.grossCents],
                  [t("Retención", "Retainage"), current.inv.retainedCents],
                  [t("Facturado", "Invoiced"), current.inv.dueCents],
                  [t("Pagado", "Paid"), current.inv.paidCents],
                  [
                    t("Saldo por pagar", "Outstanding balance"),
                    current.inv.dueCents - current.inv.paidCents,
                  ],
                ].map(([label, v]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{amount(Number(v))} USD</dd>
                  </div>
                ))}
              </dl>
              <div className="ob-actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(() =>
                      exportInvoice(
                        current.project.title,
                        current.inv,
                        current.inv.paidCents,
                        language,
                      ),
                    )
                  }
                >
                  {t("Descargar factura PDF", "Download invoice PDF")}
                </button>
                {current.status !== "paid" && current.inv.canPay && (
                  <button
                    className="ob-pay"
                    disabled={busy}
                    onClick={() => void run(() => checkout(current, false))}
                  >
                    {t("Pagar ahora", "Pay now")}
                  </button>
                )}
                {current.status !== "paid" &&
                  current.inv.hasCheckout &&
                  current.inv.canPay && (
                    <button
                      disabled={busy}
                      onClick={() => void run(() => checkout(current, true))}
                    >
                      {t("Verificar pago", "Verify payment")}
                    </button>
                  )}
              </div>
              {current.status !== "paid" && !current.inv.canPay && (
                <a
                  href={
                    "#/workspace/owner/messages?" +
                    new URLSearchParams({
                      professional: current.project.professionalId,
                    })
                  }
                >
                  {t(
                    "Coordinar pago con el contratista",
                    "Arrange payment with contractor",
                  )}{" "}
                  →
                </a>
              )}
            </>
          ) : (
            <p>
              {t(
                "Selecciona una factura para consultar su detalle.",
                "Select an invoice to see its details.",
              )}
            </p>
          )}
        </section>
        <section>
          <h3>{t("Historial de pagos", "Payment history")}</h3>
          {payments.length ? (
            payments.map(({ row, pay }) => (
              <div className="ob-history" key={row.inv.id + pay.reference}>
                <div>
                  <strong>{row.project.title}</strong>
                  <p>
                    {row.inv.number} · {date(pay.receivedAt)} ·{" "}
                    {amount(pay.amountCents)} USD
                  </p>
                </div>
                <button
                  disabled={busy}
                  title={t("Descargar comprobante", "Download receipt")}
                  aria-label={
                    t("Descargar comprobante", "Download receipt") +
                    " " +
                    pay.reference
                  }
                  onClick={() => void run(() => receipt(row, pay))}
                >
                  <PiDownload />
                </button>
              </div>
            ))
          ) : (
            <p>
              {t(
                "Los pagos registrados aparecerán aquí.",
                "Recorded payments will appear here.",
              )}
            </p>
          )}
        </section>
      </div>
      {legacy.length > 0 && (
        <section className="ob-external">
          <h3>
            {t(
              "Presupuestos aceptados con pago externo",
              "Accepted estimates with external payment",
            )}
          </h3>
          {legacy.map((p) => {
            const site = state.professionals.find(
              (v) => v.id === p.professionalId,
            )?.socialLinks?.website;
            return (
              <div key={p.id}>
                <strong>
                  {p.title} · {money(p.amount, language, 2)} USD
                </strong>
                {site && isPublicWebUrl(site) ? (
                  <a href={site} target="_blank" rel="noopener noreferrer">
                    {t(
                      "Pagar en la web del contratista",
                      "Pay on contractor website",
                    )}{" "}
                    ↗
                  </a>
                ) : (
                  <a
                    href={
                      "#/workspace/owner/messages?" +
                      new URLSearchParams({ professional: p.professionalId })
                    }
                  >
                    {t("Contactar al contratista", "Contact contractor")}
                  </a>
                )}
              </div>
            );
          })}
        </section>
      )}
    </section>
  );
}
