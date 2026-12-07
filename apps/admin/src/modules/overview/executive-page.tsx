import { useState } from "react";
import {
  PiUsers,
  PiHardHat,
  PiClipboardText,
  PiStack,
  PiCoins,
  PiTicket,
  PiWarningCircle,
  PiShieldCheck,
  PiUserPlus,
  PiMegaphone,
  PiSquaresFour,
  PiLightning,
  PiBell,
  PiClock,
  PiChartLineUp,
  PiHouse,
  PiCheckCircle,
  PiCaretRight,
  PiChartBar,
} from "react-icons/pi";
import { categories, categoryName } from "@/data/catalog";
import { usCounties } from "@/data/us-areas";
import { useStore } from "@/domain/store";
import { money, type Language } from "@/domain/types";
import { copy } from "@/components/ecosystem/primitives";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { useAdminOperations } from "../operations/admin-provider";
import { executiveData } from "./executive-data";
import {
  ActivityChart,
  Donut,
  executiveColors,
  VerificationMap,
} from "./executive-charts";
import "./executive-page.css";

const seriesLabels = [
  ["Usuarios finales", "End users"],
  ["Solicitudes", "Requests"],
  ["Proyectos nuevos", "New projects"],
] as const;
const activityTones = ["blue", "green", "red"];
export function ExecutivePage({ language }: { language: Language }) {
  const { state } = useStore(),
    { data, error, refresh } = useAdminOperations(),
    t = copy(language);
  const [period, setPeriod] = useState(30),
    [county, setCounty] = useState(""),
    [category, setCategory] = useState("");
  const snapshot = executiveData({
    state,
    data,
    county,
    category,
    period,
    language,
    now: Date.now(),
  });
  const num = new Intl.NumberFormat(language),
    percent = new Intl.NumberFormat(language, {
      style: "percent",
      maximumFractionDigits: 1,
    });
  const monthLabel = new Intl.DateTimeFormat(language, {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const stamp = (value?: string) =>
    value
      ? new Intl.DateTimeFormat(language, {
          timeZone: value.length === 10 ? "UTC" : "America/New_York",
          dateStyle: "short",
          ...(value.length === 10 ? {} : { timeStyle: "short" }),
        }).format(new Date(value))
      : "—";
  const dollars = (cents: number) => money(cents / 100, language, 2);
  const trendText = ([current, previous]: readonly [number, number]) =>
    previous > 0
      ? (current > previous ? "+" : "") +
        percent.format((current - previous) / previous)
      : current
        ? "+" + num.format(current)
        : "—";
  const trend = (values: readonly [number, number], caption: string) => (
    <small
      className="exec-trend"
      data-trend={
        values[0] > values[1] ? "up" : values[0] < values[1] ? "down" : "flat"
      }
      title={
        values[1]
          ? t(
              "Comparado con el período anterior de igual duración.",
              "Compared with the preceding period of equal length.",
            )
          : t(
              "El período anterior no tiene registros para calcular un porcentaje.",
              "There are no records in the previous period to calculate a percentage.",
            )
      }
    >
      <b>{trendText(values)}</b> {caption}
    </small>
  );
  const metrics = [
    [
      PiUsers,
      t("Usuarios finales", "End users"),
      data ? num.format(snapshot.endUsers.length) : "—",
      "blue",
      "users",
      snapshot.userTotals,
      t("altas", "registrations"),
    ],
    [
      PiHardHat,
      t("Contratistas", "Contractors"),
      num.format(snapshot.people.length),
      "green",
      "profiles",
      snapshot.contractorTotals,
      t("altas", "registrations"),
    ],
    [
      PiClipboardText,
      t("Solicitudes", "Requests"),
      num.format(snapshot.requestTotals[0]),
      "red",
      "leads",
      snapshot.requestTotals,
      t("vs. anterior", "vs. prior"),
    ],
    [
      PiStack,
      t("Proyectos activos", "Active projects"),
      num.format(snapshot.activeProjects.length),
      "purple",
      "leads",
      snapshot.projectTotals,
      t("nuevos", "new"),
    ],
    [
      PiCoins,
      t("Ingresos SaaS", "SaaS revenue"),
      data ? dollars(snapshot.totalRevenue) : "—",
      "gold",
      "saas",
      [snapshot.totalRevenue, snapshot.previousRevenue] as const,
      t("vs. anterior", "vs. prior"),
    ],
    [
      PiTicket,
      t("Tickets abiertos", "Open tickets"),
      data ? num.format(snapshot.openTickets.length) : "—",
      "blue",
      "support",
      snapshot.ticketTotals,
      t("recibidos", "received"),
    ],
  ] as const;
  const quick = [
    [
      PiUserPlus,
      t("Crear usuario", "Create user"),
      linkTo("users", { action: "invite" }),
    ],
    [
      PiHardHat,
      t("Agregar contratista", "Add contractor"),
      linkTo("profiles", { action: "invite" }),
    ],
    [
      PiShieldCheck,
      t("Asignar rol y permisos", "Assign role and permissions"),
      linkTo("roles"),
    ],
    [
      PiClipboardText,
      t("Validar documentos", "Review documents"),
      linkTo("verifications"),
    ],
    [
      PiSquaresFour,
      t("Configurar categorías y oficios", "Configure categories and trades"),
      linkTo("catalog"),
    ],
    [
      PiMegaphone,
      t("Publicar anuncio o campaña", "Publish an ad or campaign"),
      linkTo("advertising"),
    ],
  ] as const;
  const alerts = [
    [
      PiWarningCircle,
      t("Licencias por vencer", "Expiring licenses"),
      snapshot.upcomingLicenses.length,
      linkTo("verifications", { view: "expiring" }),
      "amber",
    ],
    [
      PiWarningCircle,
      t("Contratistas con incidencias", "Contractors with issues"),
      data ? snapshot.incidentCount : undefined,
      linkTo("profiles", { view: "incidents" }),
      "red",
    ],
    [
      PiClipboardText,
      t("Denuncias por revisar", "Reports to review"),
      data ? snapshot.openReports.length : undefined,
      linkTo("reviews", { view: "open" }),
      "purple",
    ],
    [
      PiTicket,
      t("Tickets de soporte en espera", "Support tickets waiting"),
      data ? snapshot.waitingTickets.length : undefined,
      linkTo("support", { view: "waiting" }),
      "blue",
    ],
  ] as const;
  const verification = [
    [
      t("Verificados", "Verified"),
      snapshot.verification.verified,
      executiveColors.green,
    ],
    [
      t("En revisión", "Under review"),
      snapshot.verification.reviewing,
      "#f2b90b",
    ],
    [t("Pendientes", "Pending"), snapshot.verification.pending, "#e94342"],
    [t("Suspendidos", "Suspended"), snapshot.verification.suspended, "#758395"],
  ] as const;
  const moduleTotal = snapshot.modules.reduce((n, row) => n + row.count, 0);
  const topMonth = Math.max(1, ...snapshot.months.map((row) => row.cents));
  return (
    <section className="adm-executive exec-dashboard">
      <div className="exec-main adm-stack">
        <header className="exec-heading">
          <div>
            <PiHouse aria-hidden="true" />
            <span aria-hidden="true">{t("Inicio", "Home")} —</span>
            <h1>{t("Panel ejecutivo", "Executive dashboard")}</h1>
          </div>
          <label>
            {t("Período", "Period")}
            <select
              value={period}
              onChange={(e) => setPeriod(Number(e.target.value))}
            >
              {[7, 30, 90, 365].map((days) => (
                <option key={days} value={days}>
                  {t(`Últimos ${days} días`, `Last ${days} days`)}
                </option>
              ))}
            </select>
          </label>
        </header>
        <div className="adm-filters exec-filters">
          <label>
            {t("Condado", "County")}
            <select value={county} onChange={(e) => setCounty(e.target.value)}>
              <option value="">{t("Todos", "All")}</option>
              {usCounties.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Oficio", "Trade")}
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">{t("Todos", "All")}</option>
              {categories.map((row) => (
                <option key={row.id} value={row.id}>
                  {categoryName(row.id, language)}
                </option>
              ))}
            </select>
          </label>
          {(county || category) && (
            <button
              className="adm-button"
              type="button"
              onClick={() => {
                setCounty("");
                setCategory("");
              }}
            >
              {t("Limpiar filtros", "Clear filters")}
            </button>
          )}
        </div>
        <div className="adm-metrics exec-metrics">
          {metrics.map(
            (
              [Icon, label, value, color, section, comparison, caption],
              index,
            ) => (
              <a
                className="adm-metric"
                key={label}
                data-color={color}
                aria-label={`${label} · ${value}`}
                href={
                  index === 3
                    ? linkTo("leads", { view: "projects" })
                    : linkTo(section)
                }
              >
                <Icon aria-hidden="true" />
                <strong>{value}</strong>
                <span>{label}</span>
                {data || index === 2 || index === 3 ? (
                  trend(comparison, caption)
                ) : (
                  <small>—</small>
                )}
              </a>
            ),
          )}
        </div>
        <div className="exec-columns">
          <div className="adm-stack">
            <AdminPanel
              icon={<PiChartLineUp />}
              title={t("Actividad del ecosistema", "Ecosystem activity")}
            >
              <div className="exec-activity-chart">
                <ActivityChart
                  intervals={snapshot.intervals}
                  period={period}
                  language={language}
                  labels={seriesLabels.map(
                    (row) => row[language === "es" ? 0 : 1],
                  )}
                  series={snapshot.timeline}
                />
                <div className="exec-change-cards">
                  {snapshot.timeline.map(({ totals }, index) => (
                    <div key={index} data-tone={activityTones[index]}>
                      <span>
                        {seriesLabels[index][language === "es" ? 0 : 1]}
                      </span>
                      <strong>
                        {index === 0 && !data ? "—" : num.format(totals[0])}
                      </strong>
                      {index === 0 && !data
                        ? null
                        : trend(totals, t("vs. anterior", "vs. prior"))}
                    </div>
                  ))}
                </div>
              </div>
            </AdminPanel>
            <AdminPanel
              icon={<PiShieldCheck />}
              title={t(
                "Contratistas por estado de verificación",
                "Contractors by verification status",
              )}
              action={
                <a href={linkTo("verifications")}>
                  {t("Ver cola", "View queue")}
                </a>
              }
            >
              <div className="exec-verification">
                <Donut
                  total={snapshot.people.length}
                  caption={t("Contratistas", "Contractors")}
                  language={language}
                  segments={verification.map(([label, count, color]) => ({
                    label,
                    count,
                    color,
                  }))}
                />
                <VerificationMap
                  county={county}
                  onChange={setCounty}
                  language={language}
                />
              </div>
            </AdminPanel>
            <AdminPanel
              icon={<PiClock />}
              title={t(
                "Actividad reciente del sistema",
                "Recent system activity",
              )}
              action={
                <a href={linkTo("activity")}>
                  {t("Abrir bitácora", "Open audit log")}
                </a>
              }
            >
              <AdminTable
                headings={[
                  t("Fecha y hora", "Date and time"),
                  t("Usuario", "User"),
                  t("Acción", "Action"),
                  t("Detalle", "Details"),
                ]}
                rows={snapshot.activity
                  .slice(0, 6)
                  .map((row) => [
                    stamp(row.at),
                    row.actor,
                    <strong>{row.label}</strong>,
                    row.detail,
                  ])}
                empty={t(
                  "Sin actividad en la selección.",
                  "No activity for this selection.",
                )}
              />
            </AdminPanel>
          </div>
          <div className="adm-stack">
            <AdminPanel
              icon={<PiUsers />}
              title={t(
                "Distribución por tipo de usuario",
                "Distribution by user type",
              )}
            >
              {data ? (
                <Donut
                  total={snapshot.endUsers.length + snapshot.people.length}
                  caption={t("Cuentas y fichas", "Accounts and listings")}
                  language={language}
                  segments={[
                    {
                      label: t("Usuarios finales", "End users"),
                      count: snapshot.endUsers.length,
                      color: executiveColors.blue,
                    },
                    {
                      label: t("Contratistas", "Contractors"),
                      count: snapshot.people.length,
                      color: executiveColors.green,
                    },
                  ]}
                />
              ) : (
                <p>{t("Cargando cuentas…", "Loading accounts…")}</p>
              )}
            </AdminPanel>
            <AdminPanel
              icon={<PiCoins />}
              title={t("Ingresos SaaS (USD)", "SaaS revenue (USD)")}
              action={
                <a href={linkTo("saas")}>
                  {t("Ver facturación", "View billing")}
                </a>
              }
            >
              {data ? (
                <>
                  <div
                    className="exec-revenue"
                    aria-label={t(
                      "Ingresos de los últimos cuatro meses",
                      "Revenue for the last four months",
                    )}
                  >
                    {snapshot.months.map((row) => (
                      <div key={row.key}>
                        <strong>{dollars(row.cents)}</strong>
                        <div className="exec-column">
                          <span
                            style={{
                              height: (row.cents / topMonth) * 100 + "%",
                            }}
                          />
                        </div>
                        <small>{monthLabel.format(row.date)}</small>
                      </div>
                    ))}
                  </div>
                  <p className="exec-footnote">
                    {t(
                      "Últimos 4 meses. El mes actual está en curso.",
                      "Last 4 months. The current month is in progress.",
                    )}
                  </p>
                </>
              ) : (
                <p>{t("Cargando cobros…", "Loading payments…")}</p>
              )}
            </AdminPanel>
            <AdminPanel
              icon={<PiChartBar />}
              title={t("Comportamiento por módulo", "Activity by module")}
            >
              <ul className="exec-module-bars">
                {snapshot.modules.map((row) => {
                  const share = moduleTotal ? row.count / moduleTotal : 0;
                  return (
                    <li key={row.id}>
                      <a href={linkTo(row.href)}>{row.title}</a>
                      <meter
                        value={share}
                        min={0}
                        max={1}
                        title={
                          num.format(row.count) +
                          " " +
                          t("operaciones", "operations")
                        }
                        aria-label={row.title}
                      />
                      <strong>{percent.format(share)}</strong>
                    </li>
                  );
                })}
              </ul>
              <p className="exec-footnote">
                {t(
                  "Proporción de operaciones registradas en estos módulos.",
                  "Share of recorded operations across these modules.",
                )}
              </p>
            </AdminPanel>
          </div>
        </div>
        <AdminPanel
          icon={<PiChartBar />}
          title={t("Estado por módulo", "Status by module")}
        >
          <AdminTable
            headings={[
              t("Módulo", "Module"),
              t("Operaciones del período", "Period activity"),
              t("Abiertos o pendientes", "Open or pending"),
              t("Última actividad registrada", "Last recorded activity"),
            ]}
            rows={snapshot.modules.map((row) => [
              <a href={linkTo(row.href)}>{row.title}</a>,
              num.format(row.count),
              row.pending === undefined ? "—" : num.format(row.pending),
              stamp(row.latest),
            ])}
            empty=""
          />
        </AdminPanel>
      </div>

      <aside className="exec-sidebar adm-stack">
        <AdminPanel
          icon={<PiLightning />}
          title={t("Acciones rápidas", "Quick actions")}
        >
          <ul className="exec-shortcuts">
            {quick.map(([Icon, label, href]) => (
              <li key={label}>
                <a href={href}>
                  <Icon aria-hidden="true" />
                  <b>{label}</b>
                  <PiCaretRight aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </AdminPanel>
        <AdminPanel
          icon={<PiBell />}
          title={t("Alertas y pendientes", "Alerts and pending work")}
        >
          <ul className="exec-shortcuts">
            {alerts.map(([Icon, label, value, href, color]) => (
              <li key={label}>
                <a data-tone={color} href={href}>
                  <Icon aria-hidden="true" />
                  <b>
                    {value === undefined ? "—" : num.format(value)} · {label}
                  </b>
                  <PiCaretRight aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </AdminPanel>
        <AdminPanel
          icon={<PiChartLineUp />}
          title={t("Estado del sistema", "System status")}
        >
          <div
            className="exec-health"
            data-state={error ? "error" : data ? "online" : "checking"}
          >
            {error ? (
              <PiWarningCircle aria-hidden="true" />
            ) : data ? (
              <PiCheckCircle aria-hidden="true" />
            ) : (
              <PiClock aria-hidden="true" />
            )}
            <div>
              <strong role="status">
                {error
                  ? t("Consulta interrumpida", "Check interrupted")
                  : data
                    ? t("Operativo", "Operational")
                    : t("Comprobando…", "Checking…")}
              </strong>
              <p>
                {error
                  ? t(
                      "No se pudo consultar la API administrativa.",
                      "The administration API could not be reached.",
                    )
                  : data
                    ? t(
                        "La API administrativa y la base de datos respondieron.",
                        "The administration API and database responded.",
                      )
                    : t(
                        "Consultando la API administrativa.",
                        "Contacting the administration API.",
                      )}
              </p>
              {data?.checkedAt && (
                <small>
                  {t("Última comprobación", "Last check")} ·{" "}
                  {stamp(data.checkedAt)}
                </small>
              )}
            </div>
          </div>
          <button
            type="button"
            className="adm-button"
            onClick={() => void refresh()}
          >
            {t("Comprobar estado", "Check status")}
          </button>
        </AdminPanel>
      </aside>
    </section>
  );
}
