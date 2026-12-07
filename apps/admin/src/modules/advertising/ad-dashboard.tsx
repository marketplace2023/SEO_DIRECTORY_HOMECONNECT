import { useState } from "react";
import {
  PiChartBar,
  PiCoins,
  PiCursorClick,
  PiFunnel,
  PiMegaphone,
  PiTarget,
  PiUsers,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import {
  adChannels,
  adObjectives,
  adStatus,
  adStatusLabels,
  sumAdMetrics,
} from "@/domain/advertising";
import { defaultTerritory } from "@/domain/coverage-network";
import { platformAllows } from "@/domain/platform-roles";
import { daysFrom, subscriptionDay } from "@/domain/subscriptions";
import { useStore } from "@/domain/store";
import { normalize } from "@/domain/types";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable } from "../operations/admin-components";
import { useAdminOperations } from "../operations/admin-provider";
import { exportDirectory } from "../operations/directory-tools";
import { Donut } from "../overview/executive-charts";
import { planPrice } from "../plans/plan-editors";
import { AdEditor, type AdEdit } from "./ad-editor";
import "../plans/plans-dashboard.css";

const number = new Intl.NumberFormat("es", { maximumFractionDigits: 2 });
const pct = new Intl.NumberFormat("es", {
  style: "percent",
  maximumFractionDigits: 1,
});
const colors = ["#1672c2", "#713bb1", "#307a2b", "#9f6800", "#aa273c"];

export function AdvertisingDashboard({
  initialQuery = "",
}: {
  initialQuery?: string;
}) {
  const { user } = useAuth();
  const { state } = useStore();
  const { data, mutate } = useAdminOperations();
  const canEdit = platformAllows(user?.platformAccess, "advertising", true);
  const [query, setQuery] = useState(initialQuery);
  const [channel, setChannel] = useState("");
  const [status, setStatus] = useState("");
  const [days, setDays] = useState(data?.sampleWorkspace ? 0 : 30);
  const [showAll, setShowAll] = useState(false);
  const [editor, setEditor] = useState<AdEdit>();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const today = subscriptionDay();
  const cutoff = days ? daysFrom(today, 1 - days) : "";
  const territory = state.territory ?? defaultTerritory();
  const people = new Map(state.professionals.map(({ id, name }) => [id, name]));
  const zoneName = (id: string) =>
    territory.zones.find((zone) => zone.id === id)?.name ?? id;
  const matches = (...parts: (string | undefined)[]) =>
    normalize(parts.join(" ")).includes(normalize(query.trim()));
  const campaigns = (data?.ads ?? [])
    .filter(
      (row) =>
        (status ? adStatus(row, today) === status : !row.archivedAt) &&
        (!channel || (row.channel ?? "marketplace") === channel) &&
        matches(
          row.title,
          people.get(row.professionalId),
          row.keywords,
          row.audience,
          row.zip,
          row.zone && zoneName(row.zone),
        ),
    )
    .sort((a, b) =>
      (b.updatedAt ?? b.start).localeCompare(a.updatedAt ?? a.start),
    );
  const observed = campaigns.flatMap((row) =>
    (row.measurements ?? [])
      .filter(({ date }) => date >= cutoff)
      .map((measurement) => ({ row, measurement })),
  );
  const total = sumAdMetrics(observed.map(({ measurement }) => measurement));
  const channelSeries = (Object.keys(adChannels) as (keyof typeof adChannels)[])
    .map((id, index) => ({
      label: adChannels[id],
      color: colors[index],
      count: observed
        .filter(({ row }) => (row.channel ?? "marketplace") === id)
        .reduce((sum, { measurement }) => sum + measurement.spend / 100, 0),
    }))
    .filter(({ count }) => count > 0);
  const months = Array.from({ length: 6 }, (_, index) => {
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
      ...sumAdMetrics(
        observed
          .filter(({ measurement }) => measurement.date.startsWith(key))
          .map(({ measurement }) => measurement),
      ),
    };
  });
  const peak = Math.max(1, ...months.map(({ impressions }) => impressions));
  const indicators = [
    [
      PiTarget,
      "Campañas activas",
      number.format(
        campaigns.filter((row) => adStatus(row, today) === "active").length,
      ),
    ],
    [PiUsers, "Impresiones registradas", number.format(total.impressions)],
    [PiCursorClick, "Clics", number.format(total.clicks)],
    [PiFunnel, "Leads generados", number.format(total.leads)],
    [PiCoins, "Inversión registrada", planPrice(total.spend)],
    [
      PiChartBar,
      "ROAS",
      total.spend ? number.format(total.revenue / total.spend) + " ×" : "—",
    ],
  ] as const;
  async function statusChange(id: string, status: "active" | "paused") {
    setBusy(id);
    setError("");
    try {
      await mutate({ action: "ad-status", id, status });
      setMessage("Estado de campaña actualizado.");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function report(format: "csv" | "xlsx") {
    const columns: [string, number][] = [
      ["Campaña", 36],
      ["Canal", 22],
      ["Fecha", 16],
      ["Impresiones", 16],
      ["Clics", 12],
      ["Leads", 12],
      ["Llamadas", 13],
      ["Citas", 12],
      ["Conversiones", 15],
      ["Inversión USD", 18],
      ["Ingresos USD", 18],
    ];
    const rows = observed.map(({ row, measurement }) => [
      row.title,
      adChannels[row.channel ?? "marketplace"],
      measurement.date,
      String(measurement.impressions),
      String(measurement.clicks),
      String(measurement.leads),
      String(measurement.calls),
      String(measurement.appointments),
      String(measurement.conversions),
      (measurement.spend / 100).toFixed(2),
      (measurement.revenue / 100).toFixed(2),
    ]);
    try {
      if (format === "csv")
        download(
          "publicidad.csv",
          "\ufeff" +
            [columns.map(([label]) => label), ...rows]
              .map((row) => row.map(csvCell).join(","))
              .join("\r\n"),
          "text/csv;charset=utf-8",
        );
      else
        await exportDirectory({
          title: "Publicidad",
          file: "publicidad",
          columns,
          rows,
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
            <PiMegaphone /> Publicidad
          </h1>
          <p>
            Gestiona campañas, controla presupuestos y consulta la inversión y
            los resultados registrados.
          </p>
        </div>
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
          {canEdit && (
            <button
              type="button"
              className="adm-button primary"
              onClick={() => setEditor({ type: "edit" })}
            >
              Nueva campaña
            </button>
          )}
        </div>
      </header>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="plans-metrics" aria-label="Indicadores de publicidad">
        {indicators.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="plans-filters">
        <label>
          Buscar campaña
          <input
            type="search"
            placeholder="Título, contratista, audiencia o palabra clave…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label>
          Canal
          <select
            value={channel}
            onChange={(event) => setChannel(event.target.value)}
          >
            <option value="">Todos</option>
            {Object.entries(adChannels).map(([id, label]) => (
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
            <option value="">En catálogo</option>
            {Object.entries(adStatusLabels).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Período de medición
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={0}>Todo el historial</option>
            <option value={30}>Últimos 30 días</option>
            <option value={90}>Últimos 90 días</option>
          </select>
        </label>
      </div>
      <div className="plans-content">
        <AdminPanel title="Rendimiento de campañas" icon={<PiChartBar />}>
          <ol className="plans-months">
            {months.map((row) => (
              <li key={row.key}>
                <strong
                  title={`${row.impressions} impresiones, ${row.clicks} clics, ${row.leads} leads`}
                >
                  {number.format(row.impressions)}
                </strong>
                <div style={{ height: `${(row.impressions / peak) * 80}px` }} />
                <small>{row.label}</small>
              </li>
            ))}
          </ol>
          <p className="plans-note">
            Impresiones por mes en los registros de resultados.
          </p>
        </AdminPanel>
        <AdminPanel title="Distribución por canal" icon={<PiFunnel />}>
          <Donut
            total={total.spend / 100}
            caption="USD invertidos"
            language="es"
            segments={channelSeries}
          />
        </AdminPanel>
      </div>
      <div className="plans-content">
        <AdminPanel
          title={showAll ? "Todas las campañas" : "Campañas recientes"}
          icon={<PiMegaphone />}
          action={
            <button
              type="button"
              className="adm-button"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? "Ver recientes" : "Ver todas"}
            </button>
          }
        >
          <AdminTable
            headings={[
              "Campaña",
              "Canal",
              "Objetivo",
              "Inversión / presupuesto",
              "Clics",
              "Leads",
              "Estado",
              "Acciones",
            ]}
            empty="No hay campañas para esta selección."
            rows={campaigns.slice(0, showAll ? undefined : 8).map((row) => {
              const metrics = sumAdMetrics(
                (row.measurements ?? []).filter(({ date }) => date >= cutoff),
              );
              const condition = adStatus(row, today);
              return [
                <div>
                  <strong>{row.title}</strong>
                  <small>
                    {people.get(row.professionalId)} · {row.start} a {row.end}
                  </small>
                </div>,
                adChannels[row.channel ?? "marketplace"],
                adObjectives[row.objective ?? "leads"],
                planPrice(metrics.spend) +
                  " / " +
                  (row.budgetCents ? planPrice(row.budgetCents) : "Sin límite"),
                number.format(metrics.clicks),
                number.format(metrics.leads),
                <span
                  className="plans-status"
                  data-tone={condition === "paused" ? "suspended" : condition}
                >
                  {adStatusLabels[condition]}
                </span>,
                canEdit && !row.archivedAt ? (
                  <div className="plans-actions">
                    <button
                      type="button"
                      className="adm-button"
                      onClick={() => setEditor({ type: "edit", ad: row })}
                    >
                      Editar
                    </button>
                    {row.start <= today && (
                      <button
                        type="button"
                        className="adm-button"
                        onClick={() => setEditor({ type: "measure", ad: row })}
                      >
                        Resultados
                      </button>
                    )}
                    {(row.active || row.end >= today) && (
                      <button
                        type="button"
                        className="adm-button"
                        disabled={busy === row.id}
                        onClick={() =>
                          void statusChange(
                            row.id,
                            row.active ? "paused" : "active",
                          )
                        }
                      >
                        {row.active ? "Pausar" : "Activar"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="adm-button"
                      onClick={() => setEditor({ type: "archive", ad: row })}
                    >
                      Archivar
                    </button>
                  </div>
                ) : (
                  "—"
                ),
              ];
            })}
          />
        </AdminPanel>
        <div className="plans-stack">
          <AdminPanel title="Embudo de conversión" icon={<PiFunnel />}>
            <dl className="plans-summary">
              <div>
                <dt>Impresiones</dt>
                <dd>{number.format(total.impressions)}</dd>
              </div>
              <div>
                <dt>Clics</dt>
                <dd>{number.format(total.clicks)}</dd>
              </div>
              <div>
                <dt>Leads</dt>
                <dd>{number.format(total.leads)}</dd>
              </div>
              <div>
                <dt>Leads por clic</dt>
                <dd>
                  {total.clicks ? pct.format(total.leads / total.clicks) : "—"}
                </dd>
              </div>
            </dl>
          </AdminPanel>
          <AdminPanel title="Resultados por objetivo" icon={<PiTarget />}>
            <dl className="plans-summary">
              <div>
                <dt>Llamadas</dt>
                <dd>{number.format(total.calls)}</dd>
              </div>
              <div>
                <dt>Citas</dt>
                <dd>{number.format(total.appointments)}</dd>
              </div>
              <div>
                <dt>Conversiones</dt>
                <dd>{number.format(total.conversions)}</dd>
              </div>
            </dl>
          </AdminPanel>
        </div>
      </div>
      <div className="plans-content">
        <AdminPanel title="Historial de resultados" icon={<PiChartBar />}>
          <AdminTable
            headings={[
              "Fecha",
              "Campaña",
              "Impresiones",
              "Clics",
              "Leads",
              "Inversión",
              "Ingresos atribuidos",
            ]}
            empty="No hay mediciones registradas para los filtros."
            rows={[...observed]
              .sort((a, b) =>
                b.measurement.date.localeCompare(a.measurement.date),
              )
              .slice(0, 12)
              .map(({ row, measurement }) => [
                measurement.date,
                row.title,
                number.format(measurement.impressions),
                number.format(measurement.clicks),
                number.format(measurement.leads),
                planPrice(measurement.spend),
                planPrice(measurement.revenue),
              ])}
          />
        </AdminPanel>
        <AdminPanel title="Audiencia y cobertura" icon={<PiUsers />}>
          <dl className="plans-summary">
            {campaigns.slice(0, 8).map((row) => (
              <div key={row.id}>
                <dt>{row.title}</dt>
                <dd>
                  {[row.zone && zoneName(row.zone), row.zip, row.audience]
                    .filter(Boolean)
                    .join(" · ") || "Audiencia general"}
                </dd>
              </div>
            ))}
          </dl>
          <p className="plans-note">
            Marketplace y Directorio publican anuncios identificados. En otros
            canales, el panel registra resultados cargados manualmente.
          </p>
        </AdminPanel>
      </div>
      {editor && (
        <AdEditor
          editor={editor}
          territory={territory}
          people={state.professionals.filter(
            (row) =>
              row.publication === "published" ||
              row.id === editor.ad?.professionalId,
          )}
          close={() => setEditor(undefined)}
          saved={() => {
            setEditor(undefined);
            setMessage("Publicidad actualizada.");
          }}
        />
      )}
    </section>
  );
}
