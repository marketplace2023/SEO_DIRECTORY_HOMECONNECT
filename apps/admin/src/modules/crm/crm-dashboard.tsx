import { useEffect, useState, type ReactNode } from "react";
import {
  PiBell,
  PiCalendar,
  PiChartBar,
  PiCurrencyDollar,
  PiDownload,
  PiFunnel,
  PiHandshake,
  PiHeadset,
  PiListChecks,
  PiPlus,
  PiTarget,
  PiUsers,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import {
  crmAccountTypes,
  crmChannels,
  crmOrigins,
  crmPriorities,
  crmStages,
  crmStatuses,
  isClosedCrmStage,
  type CrmAccount,
  type CrmEvent,
  type CrmFollowup,
  type CrmOpportunity,
  type CrmWorkspace,
} from "@/domain/admin-crm";
import { platformAllows } from "@/domain/platform-roles";
import { daysFrom, subscriptionDay } from "@/domain/subscriptions";
import { normalize } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { ActivityChart } from "../overview/executive-charts";
import "../overview/executive-page.css";
import { CrmEditor, options, type CrmEditorState } from "./crm-editor";
import "./crm-dashboard.css";

const endpoint = "/api/admin/crm";
const dayMs = 86_400_000;
const nf = new Intl.NumberFormat("es-US");
const dollars = new Intl.NumberFormat("es-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});
const usd = (cents: number) => dollars.format(cents / 100);
const stamp = (at: string) =>
  new Date(at).toLocaleString("es-US", {
    dateStyle: "short",
    timeStyle: "short",
  });
const sections = [
  "Resumen",
  "Cuentas",
  "Oportunidades",
  "Seguimientos",
  "Historial",
  "Alertas",
] as const;
type Section = (typeof sections)[number];
const eventNames = {
  account: "Cuenta",
  opportunity: "Oportunidad",
  followup: "Seguimiento",
  interaction: "Interacción",
};
const stageColors = [
  "#1374d6",
  "#088fa8",
  "#328a22",
  "#a77000",
  "#bb5106",
  "#216b37",
  "#ad2537",
];
const historyHeaders = ["Fecha", "Cuenta", "Tipo", "Responsable", "Detalle"];
const noFilters = {
  county: "",
  type: "",
  status: "",
  executive: "",
  trade: "",
  plan: "",
  priority: "",
  origin: "",
};
type Filters = typeof noFilters;

function distinct(accounts: CrmAccount[], key: "county" | "trade" | "plan") {
  return Object.fromEntries(
    [...new Set(accounts.map((row) => row[key]).filter(Boolean))]
      .sort()
      .map((value) => [value, value]),
  );
}

export function CrmDashboard({ initialQuery = "" }: { initialQuery?: string }) {
  const { user } = useAuth();
  const write = platformAllows(user?.platformAccess, "crm", true);
  const [workspace, setWorkspace] = useState<CrmWorkspace>();
  const [tab, setTab] = useState<Section>(initialQuery ? "Cuentas" : "Resumen");
  const [query, setQuery] = useState(initialQuery);
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [period, setPeriod] = useState(30);
  const [stage, setStage] = useState("");
  const [selected, setSelected] = useState("");
  const [editor, setEditor] = useState<CrmEditorState>();
  const [scope, setScope] = useState(false);
  const [pending, setPending] = useState(false);
  const [limit, setLimit] = useState(25);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function refresh() {
    try {
      setWorkspace(await apiRequest<CrmWorkspace>(endpoint));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function save(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ accountId: string }>(endpoint, body);
      await refresh();
      if (body.action === "profile") setSelected(result.accountId);
      setNotice("Cambio guardado en el CRM.");
      return result.accountId;
    } catch (failure) {
      setError((failure as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  function navigate(tab: Section) {
    setTab(tab);
    setEditor(undefined);
    setScope(false);
    setLimit(25);
    setStage("");
    setPending(false);
  }
  function begin(tab: Section, mode: CrmEditorState, keepAccount = true) {
    navigate(tab);
    if (!keepAccount) setSelected("");
    setEditor(mode);
  }
  function openAccount(id: string) {
    navigate("Cuentas");
    setSelected(id);
  }
  if (!workspace)
    return (
      <AdminPanel title="CRM" icon={<PiHandshake />}>
        {error ? (
          <p role="alert">
            {error}{" "}
            <button
              className="adm-button"
              onClick={() => {
                setError("");
                void refresh();
              }}
            >
              Reintentar
            </button>
          </p>
        ) : (
          <p role="status">Consultando el CRM…</p>
        )}
      </AdminPanel>
    );
  const { accounts, staff, tickets, events, opportunities, followups } =
    workspace;
  const byId = new Map(accounts.map((row) => [row.id, row]));
  const staffNames = Object.fromEntries(
    staff.map(({ id, name }) => [id, name]),
  );
  const name = (id: string) => byId.get(id)?.name ?? "Cuenta no disponible";
  const executive = (id: string) =>
    id ? (staffNames[id] ?? "Ejecutivo sin permisos") : "Sin asignar";
  const active = byId.get(selected);
  const relatedTerms = new Map<string, string[]>();
  for (const row of [...opportunities, ...tickets]) {
    const words = relatedTerms.get(row.accountId) ?? [];
    words.push("title" in row ? row.title : row.number);
    relatedTerms.set(row.accountId, words);
  }
  const filtered = accounts.filter(
    (row) =>
      Object.entries(filters).every(
        ([key, value]) => !value || row[key as keyof Filters] === value,
      ) &&
      normalize(
        [
          row.name,
          row.trade,
          row.county,
          row.plan,
          executive(row.executive),
          ...(relatedTerms.get(row.id) ?? []),
        ].join(" "),
      ).includes(normalize(query)),
  );
  const ids = new Set(filtered.map(({ id }) => id));
  const current = subscriptionDay();
  const now = Date.now();
  const cutoff = now - period * dayMs;
  const activities = events.filter(
    (row) => ids.has(row.accountId) && Date.parse(row.at) >= cutoff,
  );
  const pipeline = opportunities.filter(
    (row) =>
      ids.has(row.accountId) &&
      (!row.closedAt || Date.parse(row.closedAt) >= cutoff),
  );
  const scheduled = followups.filter((row) => ids.has(row.accountId));
  const related = tickets.filter((row) => ids.has(row.accountId));
  const recentClosed = pipeline.filter(
    ({ closedAt }) => closedAt && Date.parse(closedAt) >= cutoff,
  );
  const conversion = recentClosed.length
    ? Math.round(
        (1000 * recentClosed.filter(({ stage }) => stage === "won").length) /
          recentClosed.length,
      ) /
        10 +
      "%"
    : "—";
  const openDeals = pipeline.filter(({ stage }) => !isClosedCrmStage(stage));
  const futureValue = openDeals.reduce((sum, { cents }) => sum + cents, 0);
  const incomplete = filtered.filter(({ trade, county }) => !trade || !county);
  const lastEvents = new Map<string, string>();
  for (const entry of events)
    if (!lastEvents.has(entry.accountId))
      lastEvents.set(entry.accountId, entry.at);
  const inactive = filtered.filter((row) => {
    const dates = [row.lastAccess, lastEvents.get(row.id)].flatMap((at) =>
      at ? [Date.parse(at)] : [],
    );
    return dates.length && Math.max(...dates) < now - 30 * dayMs;
  });
  const renewals = filtered.filter(
    ({ renewal }) => renewal && renewal <= daysFrom(current, 7),
  );
  const attention = related.filter(
    (row) => row.status !== "resolved" && row.sla !== "normal",
  );
  const late = scheduled.filter((row) => !row.done && row.due < current);
  const stats = [
    [
      PiUsers,
      "Cuentas activas",
      nf.format(filtered.filter(({ status }) => status === "active").length),
      "blue",
    ],
    [PiTarget, "Oportunidades abiertas", nf.format(openDeals.length), "red"],
    [
      PiCalendar,
      "Seguimientos de hoy",
      nf.format(
        scheduled.filter((row) => !row.done && row.due === current).length,
      ),
      "red",
    ],
    [PiChartBar, "Tasa de conversión", conversion, "purple"],
    [PiHeadset, "Tickets vinculados", nf.format(related.length), "blue"],
    [PiCurrencyDollar, "Valor potencial", usd(futureValue), "green"],
  ] as const;
  const groups = Object.entries(crmStages).map(([key, label], index) => {
    const matches = pipeline.filter(({ stage }) => stage === key);
    return {
      key,
      label,
      color: stageColors[index],
      count: matches.length,
      cents: matches.reduce((total, row) => total + row.cents, 0),
    };
  });
  const intervals = Array.from(
    { length: 6 },
    (_, index) =>
      Math.floor(now / dayMs) * dayMs -
      (period - 1 - (index * period) / 6) * dayMs,
  );
  const counts = [
    (entry: CrmEvent) => entry.kind === "interaction",
    (entry: CrmEvent) => entry.kind === "followup",
    (entry: CrmEvent) => !!entry.stage && isClosedCrmStage(entry.stage),
  ];
  const series = counts.map((predicate) => ({
    values: intervals.map(
      (start, i) =>
        activities.filter(
          (entry) =>
            Date.parse(entry.at) >= start &&
            Date.parse(entry.at) < (intervals[i + 1] ?? now + 1) &&
            predicate(entry),
        ).length,
    ),
  }));
  const matchesScope = (accountId: string) => !scope || accountId === selected;
  const history = activities.filter(({ accountId }) => matchesScope(accountId));
  const sampleBadge = (sample?: boolean) =>
    sample ? <span className="crm-sample">Muestra ficticia</span> : null;
  const accountButton = (id: string) => (
    <button className="crm-link" onClick={() => openAccount(id)}>
      {name(id)}
    </button>
  );

  function accountTable(rows: CrmAccount[]) {
    return (
      <AdminTable
        headings={[
          "Cuenta",
          "Oficio / Segmento",
          "Plan",
          "Estado",
          "Ejecutivo",
        ]}
        rows={rows.map((row) => [
          <span>
            {accountButton(row.id)}
            {sampleBadge(row.sample)}
            <small className="crm-subtext">{crmAccountTypes[row.type]}</small>
          </span>,
          row.trade || "—",
          row.plan || "—",
          <span className="crm-chip" data-state={row.status}>
            {crmStatuses[row.status]}
          </span>,
          executive(row.executive),
        ])}
        empty="No hay cuentas para estos filtros."
      />
    );
  }
  function dealTable(rows: CrmOpportunity[]) {
    return (
      <AdminTable
        headings={[
          "Oportunidad",
          "Cuenta",
          "Etapa",
          "Valor (USD)",
          "Solicitud",
          "Acción",
        ]}
        rows={rows.map((row) => {
          const lead = workspace?.leads.find(({ id }) => id === row.leadId);
          return [
            <span>
              {row.title}
              {sampleBadge(row.sample)}
            </span>,
            accountButton(row.accountId),
            crmStages[row.stage],
            usd(row.cents),
            lead && platformAllows(user?.platformAccess, "leads") ? (
              <a className="crm-link" href={linkTo("leads", { q: lead.title })}>
                {lead.title}
              </a>
            ) : (
              (lead?.title ?? "—")
            ),
            write ? (
              <button
                className="adm-button"
                onClick={() => {
                  setSelected(row.accountId);
                  begin("Oportunidades", { kind: "opportunity", row });
                }}
                aria-label={"Editar " + row.title}
              >
                Editar
              </button>
            ) : (
              "—"
            ),
          ];
        })}
        empty="No hay oportunidades para estos filtros."
      />
    );
  }
  function followupTable(rows: CrmFollowup[]) {
    return (
      <AdminTable
        headings={[
          "Seguimiento",
          "Cuenta",
          "Vence",
          "Ejecutivo",
          "Estado",
          "Acciones",
        ]}
        rows={rows.map((row) => [
          <span>
            {row.title}
            {sampleBadge(row.sample)}
            <small className="crm-subtext">{crmChannels[row.kind]}</small>
          </span>,
          accountButton(row.accountId),
          row.due,
          executive(row.executive),
          row.done ? "Completado" : row.due < current ? "Vencido" : "Pendiente",
          write ? (
            <div className="adm-actions">
              <button
                className="adm-button"
                onClick={() => {
                  setSelected(row.accountId);
                  begin("Seguimientos", { kind: "followup", row });
                }}
              >
                Editar
              </button>
              <button
                className="adm-button"
                disabled={busy}
                onClick={() =>
                  void save({ action: "complete", id: row.id, done: !row.done })
                }
              >
                {row.done ? "Reabrir" : "Completar"}
              </button>
            </div>
          ) : (
            "—"
          ),
        ])}
        empty="No hay seguimientos para estos filtros."
      />
    );
  }
  function historyTable(rows: CrmEvent[]) {
    return (
      <AdminTable
        headings={historyHeaders}
        rows={rows.map((row) => [
          stamp(row.at),
          accountButton(row.accountId),
          eventNames[row.kind],
          row.actor,
          <span>
            {row.description}
            {sampleBadge(row.sample)}
          </span>,
        ])}
        empty="No hay actividad para estos filtros."
      />
    );
  }
  function exportHistory() {
    const rows = history.map((row) => [
      row.at,
      name(row.accountId),
      eventNames[row.kind],
      row.actor,
      row.description,
      row.sample ? "Sí" : "No",
    ]);
    download(
      "homeconnect-crm.csv",
      "\uFEFF" +
        [[...historyHeaders, "Muestra"], ...rows]
          .map((row) => row.map(csvCell).join(","))
          .join("\r\n"),
      "text/csv;charset=utf-8",
    );
  }
  function filter(
    key: keyof Filters,
    label: string,
    values: Record<string, string>,
  ) {
    return (
      <label>
        {label}
        <select
          value={filters[key]}
          onChange={(e) => {
            setFilters({ ...filters, [key]: e.target.value });
            setLimit(25);
          }}
        >
          <option value="">Todos</option>
          {options(values)}
        </select>
      </label>
    );
  }
  const alerts: { label: string; count: number; list: ReactNode }[] = [
    {
      label: "Datos incompletos",
      count: incomplete.length,
      list: incomplete.map(({ id }) => <li key={id}>{accountButton(id)}</li>),
    },
    {
      label: "Sin actividad en 30 días",
      count: inactive.length,
      list: inactive.map(({ id }) => <li key={id}>{accountButton(id)}</li>),
    },
    {
      label: "SLA vencido o por vencer",
      count: attention.length,
      list: attention.map((row) => (
        <li key={row.number}>
          {accountButton(row.accountId)} · {row.number} ·{" "}
          {row.sla === "late" ? "Vencido" : "Por vencer"}
        </li>
      )),
    },
    {
      label: "Renovaciones en 7 días",
      count: renewals.length,
      list: renewals.map((row) => (
        <li key={row.id}>
          {accountButton(row.id)} · {row.renewal}
        </li>
      )),
    },
    {
      label: "Tareas vencidas",
      count: late.length,
      list: late.map((row) => (
        <li key={row.id}>
          {accountButton(row.accountId)} · {row.title} · {row.due}
        </li>
      )),
    },
  ];
  const rowSet =
    tab === "Cuentas"
      ? filtered
      : tab === "Oportunidades"
        ? pipeline.filter(
            (row) =>
              matchesScope(row.accountId) && (!stage || row.stage === stage),
          )
        : tab === "Seguimientos"
          ? scheduled.filter(
              (row) => matchesScope(row.accountId) && (!pending || !row.done),
            )
          : history;
  return (
    <div className="crm-dashboard">
      <header className="crm-heading">
        <div>
          <h1>
            <PiHandshake /> CRM
          </h1>
          <p>
            Gestiona relaciones, oportunidades y seguimientos de las cuentas del
            ecosistema.
          </p>
        </div>
        {write && (
          <button
            className="adm-button primary"
            onClick={() => begin("Cuentas", { kind: "profile" }, false)}
          >
            <PiPlus /> Nueva cuenta
          </button>
        )}
      </header>
      {error && (
        <div role="alert" className="crm-notice error">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="crm-notice">
          {notice}
        </div>
      )}
      <div className="crm-top-filters">
        <label>
          Buscar en el CRM
          <input
            type="search"
            placeholder="Cuenta, oportunidad, ejecutivo o ticket"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(25);
            }}
          />
        </label>
        <label>
          Período
          <select
            value={period}
            onChange={(e) => setPeriod(Number(e.target.value))}
          >
            {options({
              30: "Últimos 30 días",
              60: "Últimos 60 días",
              90: "Últimos 90 días",
            })}
          </select>
        </label>
        {filter("county", "Condado", distinct(accounts, "county"))}
        {filter("type", "Tipo de cuenta", crmAccountTypes)}
        {filter("status", "Estado comercial", crmStatuses)}
        {filter("executive", "Ejecutivo", staffNames)}
      </div>
      <div className="crm-kpis">
        {stats.map(([Icon, label, value, color]) => (
          <div key={label} data-tone={color}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      {accounts.some(({ sample }) => sample) && (
        <p className="crm-caption">
          Los indicadores incluyen registros ficticios de la demostración local.
        </p>
      )}
      <nav className="crm-tabs" aria-label="Secciones del CRM">
        {sections.map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => navigate(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      {tab === "Resumen" && (
        <div className="crm-grid">
          <AdminPanel title="Embudo comercial" icon={<PiFunnel />}>
            <div className="crm-pipeline">
              {groups.map((row) => (
                <button
                  key={row.key}
                  style={{ background: row.color }}
                  onClick={() => {
                    navigate("Oportunidades");
                    setStage(row.key);
                  }}
                >
                  <span>{row.label}</span>
                  <strong>{row.count}</strong>
                </button>
              ))}
            </div>
            <p className="crm-caption">
              La conversión se calcula sobre las oportunidades ganadas y
              perdidas en el período.
            </p>
          </AdminPanel>
          <AdminPanel title="Actividad del CRM" icon={<PiChartBar />}>
            <ActivityChart
              intervals={intervals}
              period={period}
              series={series}
              labels={["Interacciones", "Seguimientos", "Cierres"]}
              language="es"
            />
          </AdminPanel>
          <AdminPanel
            title="Cuentas destacadas"
            icon={<PiUsers />}
            action={
              <button
                className="adm-button"
                onClick={() => navigate("Cuentas")}
              >
                Ver todas
              </button>
            }
          >
            {accountTable(
              [...filtered]
                .sort(
                  (a, b) =>
                    Number(Boolean(b.executive)) - Number(Boolean(a.executive)),
                )
                .slice(0, 5),
            )}
          </AdminPanel>
          <AdminPanel title="Tareas y segmentación" icon={<PiCalendar />}>
            <div className="crm-snippets">
              {Object.entries(crmChannels)
                .filter(([key]) => key !== "note")
                .map(([key, label]) => (
                  <span key={key}>
                    {label}{" "}
                    <b>
                      {
                        scheduled.filter((row) => !row.done && row.kind === key)
                          .length
                      }
                    </b>
                  </span>
                ))}
            </div>
            <div className="crm-segments">
              {filter("trade", "Oficio", distinct(accounts, "trade"))}
              {filter("plan", "Plan", distinct(accounts, "plan"))}
              {filter("priority", "Prioridad", crmPriorities)}
              {filter("origin", "Origen del lead", crmOrigins)}
            </div>
            <button
              className="adm-button"
              onClick={() => {
                navigate("Seguimientos");
                setPending(true);
              }}
            >
              Ver tareas pendientes
            </button>
            {Object.values(filters).some(Boolean) && (
              <button
                className="adm-button"
                onClick={() => setFilters(noFilters)}
              >
                Limpiar segmentación
              </button>
            )}
          </AdminPanel>
          <AdminPanel
            title="Historial de interacciones"
            icon={<PiListChecks />}
            action={
              <button
                className="adm-button"
                onClick={() => navigate("Historial")}
              >
                Ver historial completo
              </button>
            }
          >
            {historyTable(activities.slice(0, 5))}
          </AdminPanel>
          <AdminPanel title="Alertas y valor por etapa" icon={<PiBell />}>
            <div className="crm-snippets">
              {alerts.map(({ label, count }) => (
                <button
                  key={label}
                  className="crm-link"
                  onClick={() => navigate("Alertas")}
                >
                  {label} <b>{count}</b>
                </button>
              ))}
            </div>
            <ul className="crm-values">
              {groups.map(({ key, color, label, cents }) => (
                <li key={key}>
                  <span>{label}</span>
                  <progress
                    max={Math.max(1, ...groups.map(({ cents }) => cents))}
                    value={cents}
                    style={{ color }}
                    aria-label={label}
                  />
                  <strong>{usd(cents)}</strong>
                </li>
              ))}
            </ul>
          </AdminPanel>
        </div>
      )}
      {tab === "Cuentas" && active && !editor && (
        <AdminPanel
          title={active.name}
          icon={<PiUsers />}
          action={
            <button className="adm-button" onClick={() => setSelected("")}>
              Cerrar ficha
            </button>
          }
        >
          <div className="crm-detail">
            <p>
              {crmAccountTypes[active.type]} · {crmStatuses[active.status]} ·{" "}
              {active.county || "Condado pendiente"}
              {sampleBadge(active.sample)}
            </p>
            <p>
              Ejecutivo {executive(active.executive)} · Plan{" "}
              {active.plan ?? "Sin plan activo"}
              {active.renewal ? " · Vence " + active.renewal : ""}
            </p>
            <div className="adm-actions">
              {write && (
                <>
                  <button
                    className="adm-button"
                    onClick={() => setEditor({ kind: "profile" })}
                  >
                    Editar ficha
                  </button>
                  <button
                    className="adm-button"
                    onClick={() =>
                      begin("Oportunidades", { kind: "opportunity" })
                    }
                  >
                    Nueva oportunidad
                  </button>
                  <button
                    className="adm-button"
                    onClick={() => begin("Seguimientos", { kind: "followup" })}
                  >
                    Programar seguimiento
                  </button>
                  <button
                    className="adm-button"
                    onClick={() => begin("Historial", { kind: "interaction" })}
                  >
                    Registrar interacción
                  </button>
                </>
              )}
              <button
                className="adm-button"
                onClick={() => {
                  navigate("Historial");
                  setScope(true);
                }}
              >
                Historial de la cuenta
              </button>
              {active.professionalId &&
                platformAllows(user?.platformAccess, "plans") && (
                  <a
                    className="adm-button"
                    href={linkTo("plans", { q: active.name })}
                  >
                    Ver suscripción y planes
                  </a>
                )}
            </div>
            {tickets.some(({ accountId }) => accountId === selected) && (
              <div className="crm-ticket-list">
                <strong>Tickets vinculados</strong>
                {tickets
                  .filter(({ accountId }) => accountId === selected)
                  .map((row) =>
                    platformAllows(user?.platformAccess, "support") ? (
                      <a
                        className="adm-button"
                        key={row.number}
                        href={linkTo("support", { q: row.number })}
                      >
                        {row.number}
                      </a>
                    ) : (
                      <span key={row.number}>{row.number}</span>
                    ),
                  )}
              </div>
            )}
          </div>
        </AdminPanel>
      )}
      {editor && (
        <CrmEditor
          key={editor.kind + selected}
          editor={editor}
          account={active}
          workspace={workspace}
          busy={busy}
          save={save}
          close={() => setEditor(undefined)}
        />
      )}
      {tab === "Cuentas" && (
        <AdminPanel
          title={"Cuentas (" + filtered.length + ")"}
          icon={<PiUsers />}
        >
          {accountTable(filtered.slice(0, limit))}
        </AdminPanel>
      )}
      {tab === "Oportunidades" && (
        <AdminPanel
          title="Oportunidades comerciales"
          icon={<PiTarget />}
          action={
            write && (
              <button
                className="adm-button"
                onClick={() =>
                  begin("Oportunidades", { kind: "opportunity" }, false)
                }
              >
                Nueva oportunidad
              </button>
            )
          }
        >
          <div className="crm-list-filters">
            <label>
              Etapa del embudo
              <select value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">Todas</option>
                {options(crmStages)}
              </select>
            </label>
          </div>
          {dealTable((rowSet as CrmOpportunity[]).slice(0, limit))}
        </AdminPanel>
      )}
      {tab === "Seguimientos" && (
        <AdminPanel
          title="Agenda de seguimientos"
          icon={<PiCalendar />}
          action={
            write && (
              <button
                className="adm-button"
                onClick={() =>
                  begin("Seguimientos", { kind: "followup" }, false)
                }
              >
                Nuevo seguimiento
              </button>
            )
          }
        >
          <label className="crm-check">
            <input
              type="checkbox"
              checked={pending}
              onChange={(e) => setPending(e.target.checked)}
            />{" "}
            Solo pendientes
          </label>
          {followupTable((rowSet as CrmFollowup[]).slice(0, limit))}
        </AdminPanel>
      )}
      {tab === "Historial" && (
        <AdminPanel
          title="Bitácora del CRM"
          icon={<PiListChecks />}
          action={
            <button
              className="adm-button"
              disabled={!history.length}
              onClick={exportHistory}
            >
              <PiDownload /> Exportar CSV
            </button>
          }
        >
          {active && (
            <label className="crm-check">
              <input
                type="checkbox"
                checked={scope}
                onChange={(e) => setScope(e.target.checked)}
              />{" "}
              Solo {active.name}
            </label>
          )}
          {historyTable(history.slice(0, limit))}
        </AdminPanel>
      )}
      {tab === "Alertas" && (
        <div className="crm-grid">
          {alerts.map(({ label, count, list }) => (
            <AdminPanel
              title={label + " (" + count + ")"}
              key={label}
              icon={<PiBell />}
            >
              {count ? (
                <ul className="crm-alerts">{list}</ul>
              ) : (
                <p>Sin incidencias para estos filtros.</p>
              )}
            </AdminPanel>
          ))}
        </div>
      )}
      {tab !== "Resumen" && tab !== "Alertas" && rowSet.length > limit && (
        <button className="adm-button" onClick={() => setLimit(limit + 25)}>
          Mostrar más
        </button>
      )}
    </div>
  );
}
