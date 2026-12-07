import { useState } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiClock,
  PiListChecks,
  PiPlus,
  PiStack,
  PiUsers,
  PiXCircle,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import type { AdminPlan, AdminSubscription } from "@/domain/admin-operations";
import { platformAllows } from "@/domain/platform-roles";
import {
  daysFrom,
  priceForPlan,
  subscriptionDay,
  subscriptionState,
  subscriptionStates,
} from "@/domain/subscriptions";
import { useStore } from "@/domain/store";
import { normalize } from "@/domain/types";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { useAdminOperations } from "../operations/admin-provider";
import { exportDirectory } from "../operations/directory-tools";
import { Donut } from "../overview/executive-charts";
import {
  PlanEditor,
  SubscriptionEditor,
  SubscriptionHistory,
  planPrice,
} from "./plan-editors";
import "./plans-dashboard.css";

type Status = keyof typeof subscriptionStates;
type Editor =
  | { type: "plan"; plan?: AdminPlan }
  | { type: "new" | "edit" | "renew" | "history"; row?: AdminSubscription };
const colors = ["#156cc0", "#237e2d", "#713bb1", "#a36800", "#a8243b"];
const count = new Intl.NumberFormat("es");
const percent = new Intl.NumberFormat("es", {
  style: "percent",
  maximumFractionDigits: 1,
});
const stamp = new Intl.DateTimeFormat("es", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const formatDay = (day: string) => stamp.format(new Date(day + "T00:00:00Z"));

export function PlansDashboard({
  professionalId = "",
  initialQuery = "",
}: {
  professionalId?: string;
  initialQuery?: string;
}) {
  const { user } = useAuth();
  const { state } = useStore();
  const { data } = useAdminOperations();
  const canEdit = platformAllows(user?.platformAccess, "plans", true);
  const canBill = platformAllows(user?.platformAccess, "saas");
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState<Status | "">("");
  const [planFilter, setPlanFilter] = useState("");
  const [allRows, setAllRows] = useState(false);
  const [editor, setEditor] = useState<Editor>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const plans = data?.plans ?? [];
  const subscriptions = data?.subscriptions ?? [];
  const people = new Map(state.professionals.map(({ id, name }) => [id, name]));
  const byName = (id: string) => people.get(id) ?? id;
  const planMap = new Map(plans.map((row) => [row.id, row]));
  const nameOfPlan = (id: string) => planMap.get(id)?.name ?? "Plan sin ficha";
  const scope = subscriptions.filter(
    (row) => !professionalId || professionalId === row.professionalId,
  );
  const today = subscriptionDay();
  const since = daysFrom(today, -29);
  const match = (...text: string[]) =>
    normalize(text.join(" ")).includes(normalize(query.trim()));
  const rows = scope
    .map((row) => ({ row, status: subscriptionState(row, today) }))
    .sort((a, b) =>
      (b.row.createdAt ?? b.row.start).localeCompare(
        a.row.createdAt ?? a.row.start,
      ),
    );
  const selectedRows = rows.filter(
    ({ row, status: rowStatus }) =>
      (!status || status === rowStatus) &&
      (!planFilter || row.planId === planFilter) &&
      match(byName(row.professionalId), nameOfPlan(row.planId), row.id),
  );
  const visiblePlans = plans.filter(
    (row) =>
      (!planFilter || row.id === planFilter) &&
      (match(row.name, row.description, ...(row.benefits ?? [])) ||
        selectedRows.some((entry) => entry.row.planId === row.id)),
  );
  const totalFor = (value: Status) =>
    rows.filter((item) => item.status === value).length;
  const active = rows.filter(
    ({ status: rowStatus }) =>
      rowStatus === "active" || rowStatus === "expiring",
  );
  const renewals = scope.filter(
    (row) =>
      row.renewedFrom && row.createdAt && row.createdAt.slice(0, 10) >= since,
  );
  const expiryCohort = scope.filter(
    (row) => !row.cancelledAt && row.end >= since && row.end < today,
  );
  const renewedIds = new Set(
    scope
      .filter((row) => !row.cancelledAt && row.renewedFrom)
      .map((row) => row.renewedFrom),
  );
  const retained = expiryCohort.filter((row) => renewedIds.has(row.id)).length;
  const payments = (data?.subscriptionRevenue ?? []).filter(
    (row) => !professionalId || row.professionalId === professionalId,
  );
  const recentRevenue = payments
    .filter(({ date }) => date >= since && date <= today)
    .reduce((sum, row) => sum + row.cents, 0);
  const monthLabel = new Intl.DateTimeFormat("es", {
    month: "short",
    year: "2-digit",
    timeZone: "UTC",
  });
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(today.slice(0, 7) + "-01T00:00:00Z");
    date.setUTCMonth(date.getUTCMonth() - 5 + index);
    const key = date.toISOString().slice(0, 7);
    return {
      key,
      label: monthLabel.format(date),
      cents: payments
        .filter((row) => row.date.startsWith(key))
        .reduce((sum, row) => sum + row.cents, 0),
    };
  });
  const max = Math.max(1, ...months.map(({ cents }) => cents));
  const metrics = [
    [PiStack, "Planes configurados", count.format(plans.length)],
    [PiUsers, "Suscripciones activas", count.format(active.length)],
    [PiClock, "Por vencer en 7 días", count.format(totalFor("expiring"))],
    [
      PiXCircle,
      "Vencidas o inactivas",
      count.format(
        totalFor("expired") + totalFor("suspended") + totalFor("cancelled"),
      ),
    ],
    [PiListChecks, "Renovaciones en 30 días", count.format(renewals.length)],
    [
      PiChartBar,
      "Ingresos de suscripción en 30 días",
      planPrice(recentRevenue),
    ],
  ] as const;
  const activePlanIds = [...new Set(active.map(({ row }) => row.planId))];
  function saved(notice: string) {
    setEditor(undefined);
    setError("");
    setMessage(notice);
  }
  async function report(format: "csv" | "xlsx") {
    const columns: [string, number][] = [
      ["Contratista", 32],
      ["Plan", 28],
      ["Inicio", 18],
      ["Vencimiento", 18],
      ["Estado", 18],
      ["Precio acordado USD", 23],
    ];
    const reportRows = selectedRows.map(({ row, status: rowStatus }) => [
      byName(row.professionalId),
      nameOfPlan(row.planId),
      row.start,
      row.end,
      subscriptionStates[rowStatus],
      row.agreedCents === undefined ? "" : (row.agreedCents / 100).toFixed(2),
    ]);
    try {
      setError("");
      if (format === "csv") {
        const csv = [columns.map(([label]) => label), ...reportRows]
          .map((row) => row.map(csvCell).join(","))
          .join("\r\n");
        download(
          "planes-y-suscripciones.csv",
          "\ufeff" + csv,
          "text/csv;charset=utf-8",
        );
      } else
        await exportDirectory({
          title: "Planes y suscripciones",
          file: "planes-y-suscripciones",
          columns,
          rows: reportRows,
          format,
        });
      setMessage("Reporte descargado.");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <section className="plans-dashboard">
      <header className="plans-heading">
        <div>
          <h1>
            <PiStack /> Planes y suscripciones
          </h1>
          <p>
            Configura la oferta, administra la vigencia de las suscripciones y
            consulta los ingresos registrados.
          </p>
        </div>
        <div className="plans-actions">
          {professionalId && (
            <a href={linkTo("plans")} className="adm-button">
              Ver todas las suscripciones
            </a>
          )}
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
      </header>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="plans-metrics" aria-label="Indicadores de suscripción">
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="plans-filters">
        <label>
          Buscar plan o suscripción
          <input
            type="search"
            value={query}
            placeholder="Plan, contratista o folio…"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label>
          Plan
          <select
            value={planFilter}
            onChange={(event) => setPlanFilter(event.target.value)}
          >
            <option value="">Todos</option>
            {plans.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estado
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value as Status | "")}
          >
            <option value="">Todos</option>
            {Object.entries(subscriptionStates).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <AdminPanel
        title="Planes del ecosistema"
        icon={<PiStack />}
        action={
          canEdit && (
            <button
              type="button"
              className="adm-button"
              onClick={() => setEditor({ type: "plan" })}
            >
              <PiPlus /> Nuevo plan
            </button>
          )
        }
      >
        {visiblePlans.length ? (
          <div className="plans-cards">
            {visiblePlans.map((row, index) => {
              const pricing = priceForPlan(row, today);
              const period =
                row.billingInterval === "month"
                  ? "/ mes"
                  : row.billingInterval === "year"
                    ? "/ año"
                    : "/ período";
              return (
                <article
                  className="plan-card"
                  key={row.id}
                  style={
                    {
                      "--plan-tone": colors[index % colors.length],
                    } as React.CSSProperties
                  }
                >
                  <h3>{row.name}</h3>
                  <div className="plan-card-body">
                    <small>{row.active ? "Disponible" : "Inactivo"}</small>
                    {row.description && <p>{row.description}</p>}
                    <p className="plan-price">
                      <strong>{planPrice(pricing.cents)}</strong> {period}
                    </p>
                    {pricing.discount > 0 && (
                      <small>
                        <s>{planPrice(row.cents)}</s> · {pricing.discount}%
                        hasta {formatDay(row.promotion!.until)}
                      </small>
                    )}
                    <ul>
                      {[
                        ...(row.vip ? ["Acceso anticipado VIP"] : []),
                        ...(row.serviceLimit
                          ? [`Hasta ${row.serviceLimit} oficios`]
                          : []),
                        ...(row.benefits ?? []),
                      ].map((label, index) => (
                        <li key={index}>
                          <PiCheckCircle aria-hidden="true" />
                          {label}
                        </li>
                      ))}
                    </ul>
                    {canEdit && (
                      <button
                        className="adm-button"
                        type="button"
                        onClick={() => setEditor({ type: "plan", plan: row })}
                      >
                        Editar plan
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="adm-empty">
            {plans.length
              ? "No hay planes para esta búsqueda."
              : "Todavía no hay planes configurados."}
          </p>
        )}
      </AdminPanel>
      <div className="plans-content">
        <div className="plans-stack">
          <AdminPanel
            title={
              allRows ? "Todas las suscripciones" : "Suscripciones recientes"
            }
            icon={<PiListChecks />}
            action={
              canEdit &&
              plans.some(({ active }) => active) && (
                <button
                  type="button"
                  className="adm-button"
                  onClick={() => setEditor({ type: "new" })}
                >
                  Asignar suscripción
                </button>
              )
            }
          >
            <AdminTable
              headings={[
                "Contratista",
                "Plan",
                "Inicio",
                "Vencimiento",
                "Estado",
                "Acciones",
              ]}
              empty="No hay suscripciones para esta selección."
              rows={selectedRows
                .slice(0, allRows ? undefined : 8)
                .map(({ row, status: rowStatus }) => [
                  byName(row.professionalId),
                  nameOfPlan(row.planId),
                  formatDay(row.start),
                  formatDay(row.end),
                  <span className="plans-status" data-tone={rowStatus}>
                    {subscriptionStates[rowStatus]}
                  </span>,
                  <div className="plans-actions">
                    <button
                      type="button"
                      className="adm-button"
                      onClick={() => setEditor({ type: "history", row })}
                    >
                      Ver detalle
                    </button>
                    {canEdit && !row.cancelledAt && row.end >= today && (
                      <button
                        type="button"
                        className="adm-button"
                        onClick={() => setEditor({ type: "edit", row })}
                      >
                        Editar
                      </button>
                    )}
                    {canEdit &&
                      !row.cancelledAt &&
                      row.start <= today &&
                      !renewedIds.has(row.id) &&
                      plans.some(({ active }) => active) && (
                        <button
                          type="button"
                          className="adm-button"
                          onClick={() => setEditor({ type: "renew", row })}
                        >
                          Renovar
                        </button>
                      )}
                  </div>,
                ])}
            />
            {selectedRows.length > 8 && (
              <button
                type="button"
                className="adm-button"
                onClick={() => setAllRows(!allRows)}
              >
                {allRows ? "Ver recientes" : "Ver todas"}
              </button>
            )}
          </AdminPanel>
          <div className="plans-pair">
            <AdminPanel title="Ciclo de suscripciones" icon={<PiClock />}>
              <dl className="plans-summary">
                {Object.entries(subscriptionStates).map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{count.format(totalFor(key as Status))}</dd>
                  </div>
                ))}
              </dl>
            </AdminPanel>
            <AdminPanel
              title="Renovaciones y retención"
              icon={<PiCheckCircle />}
            >
              <dl className="plans-summary">
                <div>
                  <dt>Renovaciones registradas</dt>
                  <dd>{count.format(renewals.length)}</dd>
                </div>
                <div>
                  <dt>Períodos vencidos en 30 días</dt>
                  <dd>{count.format(expiryCohort.length)}</dd>
                </div>
                <div>
                  <dt>Tasa de renovación</dt>
                  <dd>
                    {expiryCohort.length
                      ? percent.format(retained / expiryCohort.length)
                      : "Sin datos"}
                  </dd>
                </div>
              </dl>
            </AdminPanel>
          </div>
        </div>
        <div className="plans-stack">
          <AdminPanel title="Distribución de suscripciones" icon={<PiStack />}>
            <Donut
              total={active.length}
              caption="Activas"
              language="es"
              segments={activePlanIds.map((id, index) => ({
                label: nameOfPlan(id),
                color: colors[index % colors.length],
                count: active.filter(({ row }) => row.planId === id).length,
              }))}
            />
          </AdminPanel>
          <AdminPanel title="Evolución de ingresos SaaS" icon={<PiChartBar />}>
            {payments.length ? (
              <ol className="plans-months">
                {months.map(({ label, cents }) => (
                  <li key={label}>
                    <strong title={planPrice(cents)}>
                      {new Intl.NumberFormat("es", {
                        notation: "compact",
                      }).format(cents / 100)}
                    </strong>
                    <div style={{ height: `${(cents / max) * 80}px` }} />
                    <small>{label}</small>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="adm-empty">
                Aún no hay ingresos de suscripción registrados.
              </p>
            )}
            <p className="plans-note">
              Importes de suscripción en USD registrados en Facturación SaaS.
            </p>
            <div className="plans-actions">
              {payments.length > 0 && (
                <button
                  type="button"
                  className="adm-button"
                  onClick={() => {
                    const lines = [
                      ["Mes", "Ingresos de suscripción USD"],
                      ...months.map(({ key, cents }) => [
                        key,
                        (cents / 100).toFixed(2),
                      ]),
                    ];
                    download(
                      "ingresos-de-suscripcion.csv",
                      "\ufeff" +
                        lines
                          .map((line) => line.map(csvCell).join(","))
                          .join("\r\n"),
                      "text/csv;charset=utf-8",
                    );
                  }}
                >
                  Descargar ingresos CSV
                </button>
              )}
              {canBill && (
                <a href={linkTo("saas")} className="adm-button">
                  Abrir Facturación SaaS
                </a>
              )}
            </div>
          </AdminPanel>
        </div>
      </div>
      {editor?.type === "plan" && (
        <PlanEditor
          plan={editor.plan}
          referenced={subscriptions.some(
            ({ planId }) => planId === editor.plan?.id,
          )}
          close={() => setEditor(undefined)}
          saved={saved}
        />
      )}
      {editor &&
        (editor.type === "new" ||
          editor.type === "edit" ||
          editor.type === "renew") && (
          <SubscriptionEditor
            mode={editor.type}
            row={editor.row}
            professionalId={professionalId}
            plans={plans}
            professionals={state.professionals}
            close={() => setEditor(undefined)}
            saved={saved}
          />
        )}
      {editor?.type === "history" && editor.row && (
        <SubscriptionHistory
          row={editor.row}
          plan={nameOfPlan(editor.row.planId)}
          company={byName(editor.row.professionalId)}
          state={subscriptionStates[subscriptionState(editor.row, today)]}
          canEdit={canEdit}
          close={() => setEditor(undefined)}
          saved={saved}
        />
      )}
    </section>
  );
}
