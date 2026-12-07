import { useState, type FormEvent, type ReactNode } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiClock,
  PiCoins,
  PiFileText,
  PiStack,
  PiXCircle,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { platformAllows } from "@/domain/platform-roles";
import {
  emptySaasBilling,
  invoiceAmounts,
  saasMethods,
  type SaasInvoice,
} from "@/domain/saas-billing";
import { useStore } from "@/domain/store";
import {
  daysFrom,
  subscriptionDay,
  subscriptionStates,
} from "@/domain/subscriptions";
import { normalize } from "@/domain/types";
import { downloadPdf } from "@/lib/contractor-documents";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { useAdminOperations } from "../operations/admin-provider";
import { exportDirectory } from "../operations/directory-tools";
import { Donut } from "../overview/executive-charts";
import { planPrice } from "../plans/plan-editors";
import "../plans/plans-dashboard.css";

const tabs = [
  "Resumen",
  "Facturas",
  "Suscripciones",
  "Pagos",
  "Notas de crédito",
  "Impuestos",
  "Reportes",
] as const;
type Tab = (typeof tabs)[number];
type Editor =
  | { type: "issue" }
  | { type: "detail" | "payment" | "credit"; invoice: SaasInvoice };
const colors = ["#156cc0", "#237e2d", "#713bb1", "#a36800"];
const labelKind = (value: string) =>
  value === "subscription" ? "Suscripción" : "Publicidad";
const format = new Intl.NumberFormat("es");
const asCents = (value: FormDataEntryValue | null) =>
  Math.round(Number(value) * 100);
const ratio = (a: number, b: number) =>
  b
    ? new Intl.NumberFormat("es", {
        style: "percent",
        maximumFractionDigits: 1,
      }).format(a / b)
    : "—";

function SaveForm({
  submit,
  build,
  saved,
  children,
}: {
  submit: string;
  build: (fields: FormData) => Record<string, unknown>;
  saved: () => void;
  children: ReactNode;
}) {
  const { mutate } = useAdminOperations();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await mutate(build(data));
      saved();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="plans-form" onSubmit={(event) => void save(event)}>
      <fieldset disabled={busy}>
        {children}
        {error && <p role="alert">{error}</p>}
        <button className="adm-button primary" type="submit">
          {busy ? "Guardando…" : submit}
        </button>
      </fieldset>
    </form>
  );
}

export function SaasDashboard({
  initialQuery = "",
}: {
  initialQuery?: string;
}) {
  const { user } = useAuth();
  const { state } = useStore();
  const { data, mutate } = useAdminOperations();
  const canEdit = platformAllows(user?.platformAccess, "saas", true);
  const canPlans = platformAllows(user?.platformAccess, "plans");
  const [tab, setTab] = useState<Tab>("Resumen");
  const [days, setDays] = useState(data?.sampleWorkspace ? 0 : 30);
  const [query, setQuery] = useState(initialQuery);
  const [editor, setEditor] = useState<Editor>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { invoices, credits, policy } = data?.saasBilling ?? emptySaasBilling;
  const payments = data?.payments ?? [];
  const subscriptions = data?.billingSubscriptions ?? [];
  const today = subscriptionDay();
  const cutoff = days ? daysFrom(today, 1 - days) : "";
  const people = new Map(state.professionals.map(({ id, name }) => [id, name]));
  const company = (id: string) => people.get(id) ?? id;
  const invoiceMap = new Map(invoices.map((invoice) => [invoice.id, invoice]));
  const matches = (...parts: (string | undefined)[]) =>
    normalize(parts.join(" ")).includes(normalize(query.trim()));
  const scopedInvoices = invoices
    .filter(
      (row) =>
        row.issuedOn >= cutoff &&
        matches(
          row.number,
          row.planName,
          row.concept,
          company(row.professionalId),
        ),
    )
    .sort(
      (a, b) =>
        b.issuedOn.localeCompare(a.issuedOn) ||
        b.number.localeCompare(a.number),
    );
  const scopedPayments = payments.filter(
    (row) =>
      row.date >= cutoff &&
      matches(
        row.reference,
        row.invoiceId ? invoiceMap.get(row.invoiceId)?.number : "",
        company(row.professionalId),
      ),
  );
  const scopedCredits = credits.filter(
    (row) =>
      row.date >= cutoff &&
      matches(row.number, row.reason, invoiceMap.get(row.invoiceId)?.number),
  );
  const invoiceStatus = (row: SaasInvoice) => {
    const value = invoiceAmounts(row, payments, credits);
    if (value.balance <= 0)
      return value.paid === row.total ? "Pagada" : "Saldada";
    return row.dueOn < today
      ? "Vencida"
      : row.dueOn <= daysFrom(today, 7)
        ? "Por vencer"
        : "Pendiente";
  };
  const paidInvoices = scopedInvoices.filter(
    (row) => invoiceStatus(row) === "Pagada",
  ).length;
  const pending = scopedInvoices.filter(
    (row) => invoiceStatus(row) === "Por vencer",
  ).length;
  const late = scopedInvoices.filter(
    (row) => invoiceStatus(row) === "Vencida",
  ).length;
  const subStatus = (
    row: (typeof subscriptions)[number],
  ): keyof typeof subscriptionStates =>
    row.cancelledAt
      ? "cancelled"
      : row.end < today
        ? "expired"
        : row.suspendedAt
          ? "suspended"
          : row.start > today
            ? "scheduled"
            : row.end <= daysFrom(today, 7)
              ? "expiring"
              : "active";
  const subRows = subscriptions.filter((row) =>
    matches(row.planName, company(row.professionalId), row.id),
  );
  const active = subRows.filter((row) =>
    ["active", "expiring"].includes(subStatus(row)),
  ).length;
  const income = scopedPayments.reduce((sum, row) => sum + row.cents, 0);
  const issued = scopedInvoices.reduce((sum, row) => sum + row.total, 0);
  const plans = [
    ...new Set(scopedInvoices.map((row) => row.planName ?? "Publicidad")),
  ];
  const monthly = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(today.slice(0, 7) + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() - 5 + index);
    const key = date.toISOString().slice(0, 7);
    return {
      key,
      label: new Intl.DateTimeFormat("es", {
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
      }).format(date),
      cents: payments
        .filter(
          (row) =>
            row.date.startsWith(key) &&
            matches(row.reference, company(row.professionalId)),
        )
        .reduce((total, row) => total + row.cents, 0),
      invoices: invoices.filter(
        (row) =>
          row.issuedOn.startsWith(key) &&
          matches(row.number, company(row.professionalId)),
      ).length,
    };
  });
  const cohorts = subRows.filter(
    (row) => !row.cancelledAt && row.end < today && row.end >= cutoff,
  );
  const renewed = new Set(
    subRows
      .filter((row) => !row.cancelledAt && row.renewedFrom)
      .map((row) => row.renewedFrom),
  );
  const indicators = [
    [PiCoins, "Ingresos del período", planPrice(income)],
    [PiStack, "Suscripciones activas", format.format(active)],
    [PiFileText, "Facturas emitidas", format.format(scopedInvoices.length)],
    [PiCheckCircle, "Pagadas", format.format(paidInvoices)],
    [PiClock, "Por vencer", format.format(pending)],
    [PiXCircle, "Vencidas", format.format(late)],
  ] as const;
  const max = Math.max(1, ...monthly.map((row) => row.cents));

  function saved(message: string) {
    setNotice(message);
    setError("");
    setEditor(undefined);
  }
  async function issue(id?: string) {
    setBusy(true);
    setError("");
    try {
      await mutate({ action: "saas-issue-subscriptions", subscriptionId: id });
      saved("Facturación de suscripción procesada.");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function pdf(invoice: SaasInvoice) {
    try {
      const value = invoiceAmounts(invoice, payments, credits);
      await downloadPdf(invoice.number, "HOME CONNECT · " + invoice.number, [
        "Contratista: " + company(invoice.professionalId),
        "Concepto: " + invoice.concept,
        "Emisión: " + invoice.issuedOn,
        "Vencimiento: " + invoice.dueOn,
        "Subtotal: " + planPrice(invoice.subtotal),
        "Impuesto: " + planPrice(invoice.tax),
        "Total: " + planPrice(invoice.total),
        "Abonado: " + planPrice(value.paid),
        "Créditos: " + planPrice(value.credited),
        "Saldo: " + planPrice(value.balance),
      ]);
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  async function report(kind: "csv" | "xlsx") {
    const columns: [string, number][] = [
      ["Registro", 24],
      ["Fecha", 16],
      ["Referencia", 24],
      ["Contratista", 28],
      ["Detalle", 32],
      ["Importe USD", 17],
    ];
    const rows = [
      ...scopedInvoices.map((row) => [
        "Factura",
        row.issuedOn,
        row.number,
        company(row.professionalId),
        invoiceStatus(row),
        (row.total / 100).toFixed(2),
      ]),
      ...scopedPayments.map((row) => [
        "Pago",
        row.date,
        row.reference,
        company(row.professionalId),
        labelKind(row.kind),
        (row.cents / 100).toFixed(2),
      ]),
      ...scopedCredits.map((row) => [
        "Crédito",
        row.date,
        row.number,
        "",
        row.reason,
        (row.cents / 100).toFixed(2),
      ]),
    ];
    try {
      if (kind === "csv")
        download(
          "facturacion-saas.csv",
          "\ufeff" +
            [columns.map(([label]) => label), ...rows]
              .map((row) => row.map(csvCell).join(","))
              .join("\r\n"),
          "text/csv;charset=utf-8",
        );
      else
        await exportDirectory({
          title: "Facturación SaaS",
          file: "facturacion-saas",
          columns,
          rows,
          format: kind,
        });
      setNotice("Reporte descargado.");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  const contractorSelect = (
    <label>
      Contratista
      <select name="professional" required defaultValue="">
        <option value="" disabled>
          Selecciona un contratista
        </option>
        {[...people].map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  const amount = (
    <label>
      Importe USD
      <input
        name="amount"
        type="number"
        min=".01"
        max="1000000"
        step=".01"
        required
      />
    </label>
  );
  const paymentFields = (
    <>
      {amount}
      <label>
        Referencia de cobro
        <input name="reference" required maxLength={200} />
      </label>
      <label>
        Método registrado
        <select name="method">
          {Object.entries(saasMethods).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Fecha de cobro
        <input
          type="date"
          name="date"
          required
          max={today}
          defaultValue={today}
        />
      </label>
    </>
  );
  const collect = (fields: FormData, invoice?: SaasInvoice) => ({
    action: "payment",
    invoiceId: invoice?.id,
    professionalId: invoice?.professionalId ?? fields.get("professional"),
    kind: invoice?.kind ?? fields.get("kind"),
    cents: asCents(fields.get("amount")),
    date: fields.get("date"),
    reference: fields.get("reference"),
    method: fields.get("method"),
  });
  const invoiceTable = (items: SaasInvoice[]) => (
    <AdminTable
      headings={[
        "Factura",
        "Contratista",
        "Plan / concepto",
        "Monto",
        "Emisión",
        "Vence",
        "Estado",
        "Acción",
      ]}
      empty="No hay facturas para esta selección."
      rows={items.map((row) => [
        row.number,
        company(row.professionalId),
        row.planName ?? labelKind(row.kind),
        planPrice(row.total),
        row.issuedOn,
        row.dueOn,
        invoiceStatus(row),
        <div className="plans-actions">
          <button
            className="adm-button"
            type="button"
            onClick={() => setEditor({ type: "detail", invoice: row })}
          >
            Ver factura
          </button>
          <button
            className="adm-button"
            type="button"
            onClick={() => void pdf(row)}
          >
            PDF
          </button>
        </div>,
      ])}
    />
  );
  const current =
    editor && editor.type !== "issue" ? editor.invoice : undefined;
  const balance = current
    ? invoiceAmounts(current, payments, credits).balance
    : 0;
  return (
    <section className="plans-dashboard">
      <header className="plans-heading">
        <div>
          <h1>
            <PiFileText /> Facturación SaaS
          </h1>
          <p>
            Administra las facturas y los cobros de suscripciones y publicidad.
          </p>
        </div>
        {canPlans && (
          <a href={linkTo("plans")} className="adm-button">
            Planes y suscripciones
          </a>
        )}
      </header>
      <div className="plans-metrics" aria-label="Indicadores de facturación">
        {indicators.map(([Icon, title, value]) => (
          <div key={title}>
            <Icon aria-hidden="true" />
            <span>{title}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="plans-filters">
        <label>
          Buscar facturas o cobros
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label>
          Período
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={30}>Últimos 30 días</option>
            <option value={90}>Últimos 90 días</option>
            <option value={0}>Todo el historial</option>
          </select>
        </label>
      </div>
      <nav className="plans-actions" aria-label="Vistas de facturación">
        {tabs.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={tab === name}
            className={tab === name ? "adm-button primary" : "adm-button"}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {tab === "Resumen" && (
        <>
          <div className="plans-content">
            <AdminPanel title="Ingresos y facturación" icon={<PiChartBar />}>
              <ol className="plans-months">
                {monthly.map((row) => (
                  <li key={row.key}>
                    <strong title={planPrice(row.cents)}>
                      {format.format(row.cents / 100)}
                    </strong>
                    <div style={{ height: `${(row.cents / max) * 80}px` }} />
                    <small>
                      {row.label}
                      <br />
                      {row.invoices} facturas
                    </small>
                  </li>
                ))}
              </ol>
            </AdminPanel>
            <AdminPanel title="Facturación por plan" icon={<PiStack />}>
              <Donut
                total={issued / 100}
                caption="USD facturados"
                language="es"
                segments={plans.map((label, index) => ({
                  label,
                  color: colors[index % colors.length],
                  count:
                    scopedInvoices
                      .filter((row) => (row.planName ?? "Publicidad") === label)
                      .reduce((sum, row) => sum + row.total, 0) / 100,
                }))}
              />
            </AdminPanel>
          </div>
          <div className="plans-content">
            <AdminPanel
              title="Facturas recientes"
              icon={<PiFileText />}
              action={
                <button
                  type="button"
                  className="adm-button"
                  onClick={() => setTab("Facturas")}
                >
                  Ver todas
                </button>
              }
            >
              {invoiceTable(scopedInvoices.slice(0, 6))}
            </AdminPanel>
            <AdminPanel
              title="Suscripciones y retención"
              icon={<PiCheckCircle />}
            >
              <dl className="plans-summary">
                {Object.entries(subscriptionStates).map(([id, label]) => (
                  <div key={id}>
                    <dt>{label}</dt>
                    <dd>
                      {subRows.filter((row) => subStatus(row) === id).length}
                    </dd>
                  </div>
                ))}
                <div>
                  <dt>Tasa de renovación sobre períodos vencidos</dt>
                  <dd>
                    {ratio(
                      cohorts.filter(({ id }) => renewed.has(id)).length,
                      cohorts.length,
                    )}
                  </dd>
                </div>
              </dl>
            </AdminPanel>
          </div>
          <div className="plans-pair">
            <AdminPanel title="Métodos de pago registrados" icon={<PiCoins />}>
              <dl className="plans-summary">
                {Object.entries(saasMethods).map(([id, label]) => (
                  <div key={id}>
                    <dt>{label}</dt>
                    <dd>
                      {scopedPayments.filter((row) => row.method === id).length}
                    </dd>
                  </div>
                ))}
              </dl>
            </AdminPanel>
            <AdminPanel title="Ingresos por concepto" icon={<PiChartBar />}>
              <dl className="plans-summary">
                {["subscription", "advertising"].map((kind) => (
                  <div key={kind}>
                    <dt>{labelKind(kind)}</dt>
                    <dd>
                      {planPrice(
                        scopedPayments
                          .filter((row) => row.kind === kind)
                          .reduce((sum, row) => sum + row.cents, 0),
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </AdminPanel>
          </div>
        </>
      )}
      {tab === "Facturas" && (
        <AdminPanel
          title="Facturas SaaS"
          icon={<PiFileText />}
          action={
            canEdit && (
              <button
                type="button"
                className="adm-button"
                onClick={() => setEditor({ type: "issue" })}
              >
                Emitir factura de publicidad
              </button>
            )
          }
        >
          {canEdit && (
            <button
              className="adm-button"
              type="button"
              disabled={busy}
              onClick={() => void issue()}
            >
              Emitir facturas de períodos vigentes
            </button>
          )}
          {invoiceTable(scopedInvoices)}
        </AdminPanel>
      )}
      {tab === "Suscripciones" && (
        <AdminPanel title="Períodos de suscripción" icon={<PiStack />}>
          <AdminTable
            headings={[
              "Contratista",
              "Plan",
              "Inicio",
              "Vencimiento",
              "Estado",
              "Facturación",
            ]}
            empty="No hay períodos para esta búsqueda."
            rows={subRows.map((row) => {
              const invoice = invoices.find(
                (entry) => entry.subscriptionId === row.id,
              );
              return [
                company(row.professionalId),
                row.planName,
                row.start,
                row.end,
                subscriptionStates[subStatus(row)],
                invoice ? (
                  invoice.number
                ) : canEdit &&
                  ["active", "expiring"].includes(subStatus(row)) ? (
                  <button
                    type="button"
                    className="adm-button"
                    disabled={busy}
                    onClick={() => void issue(row.id)}
                  >
                    Emitir factura
                  </button>
                ) : (
                  "—"
                ),
              ];
            })}
          />
        </AdminPanel>
      )}
      {tab === "Pagos" && (
        <AdminPanel title="Pagos registrados" icon={<PiCoins />}>
          {canEdit && (
            <SaveForm
              submit="Registrar ingreso SaaS"
              build={(fields) => collect(fields)}
              saved={() => saved("Ingreso registrado.")}
            >
              {contractorSelect}
              <label>
                Concepto
                <select name="kind">
                  <option value="subscription">Suscripción</option>
                  <option value="advertising">Publicidad</option>
                </select>
              </label>
              {paymentFields}
            </SaveForm>
          )}
          <AdminTable
            headings={[
              "Referencia",
              "Factura",
              "Contratista",
              "Método",
              "Fecha",
              "Importe",
            ]}
            empty="No hay pagos para esta selección."
            rows={scopedPayments.map((row) => [
              row.reference,
              row.invoiceId ? invoiceMap.get(row.invoiceId)?.number : "—",
              company(row.professionalId),
              row.method ? saasMethods[row.method] : "—",
              row.date,
              planPrice(row.cents),
            ])}
          />
        </AdminPanel>
      )}
      {tab === "Notas de crédito" && (
        <AdminPanel title="Notas de crédito" icon={<PiFileText />}>
          <p>Abre una factura con saldo para registrar una nota de crédito.</p>
          <AdminTable
            headings={["Nota", "Factura", "Fecha", "Motivo", "Importe"]}
            empty="No hay notas para esta selección."
            rows={scopedCredits.map((row) => [
              row.number,
              invoiceMap.get(row.invoiceId)?.number,
              row.date,
              row.reason,
              planPrice(row.cents),
            ])}
          />
        </AdminPanel>
      )}
      {tab === "Impuestos" && (
        <AdminPanel title="Impuestos y plazos" icon={<PiFileText />}>
          <p>
            Moneda de facturación USD · Tasa configurada {policy.taxBps / 100}%
            · Pago a {policy.dueDays} días.
          </p>
          {canEdit && (
            <SaveForm
              key={JSON.stringify(policy)}
              submit="Guardar configuración"
              build={(fields) => ({
                action: "saas-policy",
                policy: {
                  taxBps: Math.round(Number(fields.get("tax")) * 100),
                  dueDays: Number(fields.get("days")),
                },
              })}
              saved={() => saved("Configuración guardada.")}
            >
              <label>
                Tasa de impuesto (%)
                <input
                  name="tax"
                  type="number"
                  min="0"
                  max="100"
                  step=".01"
                  required
                  defaultValue={policy.taxBps / 100}
                />
              </label>
              <label>
                Plazo de pago en días
                <input
                  name="days"
                  type="number"
                  min="0"
                  max="365"
                  required
                  defaultValue={policy.dueDays}
                />
              </label>
            </SaveForm>
          )}
        </AdminPanel>
      )}
      {tab === "Reportes" && (
        <AdminPanel title="Reportes de facturación" icon={<PiChartBar />}>
          <p>
            {scopedInvoices.length} facturas, {scopedPayments.length} pagos y{" "}
            {scopedCredits.length} créditos para los filtros aplicados.
          </p>
          <div className="plans-actions">
            <button
              type="button"
              className="adm-button"
              onClick={() => void report("csv")}
            >
              Descargar CSV
            </button>
            <button
              type="button"
              className="adm-button"
              onClick={() => void report("xlsx")}
            >
              Descargar Excel
            </button>
          </div>
        </AdminPanel>
      )}
      {editor && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setEditor(undefined);
          }}
        >
          <DialogContent className="plans-dialog">
            <DialogTitle>
              {editor.type === "issue"
                ? "Emitir factura de publicidad"
                : editor.type === "payment"
                  ? "Registrar pago"
                  : editor.type === "credit"
                    ? "Registrar nota de crédito"
                    : "Detalle de factura"}
            </DialogTitle>
            <DialogDescription>
              {current
                ? `${current.number} · ${company(current.professionalId)}`
                : "Declara el contratista y el importe antes de impuestos."}
            </DialogDescription>
            {editor.type === "issue" && (
              <SaveForm
                submit="Emitir factura"
                build={(fields) => ({
                  action: "saas-issue",
                  kind: "advertising",
                  professionalId: fields.get("professional"),
                  concept: fields.get("concept"),
                  subtotal: asCents(fields.get("amount")),
                })}
                saved={() => saved("Factura emitida.")}
              >
                {contractorSelect}
                <label>
                  Concepto
                  <input
                    name="concept"
                    minLength={2}
                    maxLength={300}
                    required
                  />
                </label>
                {amount}
              </SaveForm>
            )}
            {current && (
              <>
                <p>{current.concept}</p>
                <p>
                  Subtotal {planPrice(current.subtotal)} · Impuesto{" "}
                  {planPrice(current.tax)} · Saldo {planPrice(balance)}
                </p>
              </>
            )}
            {current && editor.type === "detail" && (
              <div className="plans-actions">
                <button
                  className="adm-button"
                  type="button"
                  onClick={() => void pdf(current)}
                >
                  Descargar PDF
                </button>
                {canEdit && balance > 0 && (
                  <>
                    <button
                      className="adm-button"
                      type="button"
                      onClick={() =>
                        setEditor({ type: "payment", invoice: current })
                      }
                    >
                      Registrar pago
                    </button>
                    <button
                      className="adm-button"
                      type="button"
                      onClick={() =>
                        setEditor({ type: "credit", invoice: current })
                      }
                    >
                      Registrar nota de crédito
                    </button>
                  </>
                )}
              </div>
            )}
            {current && editor.type === "payment" && (
              <SaveForm
                submit="Guardar pago"
                build={(fields) => collect(fields, current)}
                saved={() => saved("Pago registrado.")}
              >
                {paymentFields}
              </SaveForm>
            )}
            {current && editor.type === "credit" && (
              <SaveForm
                submit="Guardar nota de crédito"
                build={(fields) => ({
                  action: "saas-credit",
                  invoiceId: current.id,
                  cents: asCents(fields.get("amount")),
                  reason: fields.get("reason"),
                })}
                saved={() => saved("Nota de crédito registrada.")}
              >
                {amount}
                <label>
                  Motivo
                  <textarea
                    name="reason"
                    minLength={5}
                    maxLength={500}
                    required
                  />
                </label>
              </SaveForm>
            )}
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
