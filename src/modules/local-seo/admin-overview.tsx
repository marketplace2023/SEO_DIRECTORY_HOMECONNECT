import { useState, type ReactNode } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiFileText,
  PiGlobe,
  PiKey,
  PiLink,
  PiMapPin,
  PiStorefront,
} from "react-icons/pi";
import {
  comparableBaseline,
  napDifferences,
  rankMetrics,
  type SeoRun,
  type SeoWorkspace,
} from "@/domain/local-seo";
import { daysFrom, subscriptionDay } from "@/domain/subscriptions";
import { isPublicWebUrl } from "@/domain/social-links";
import { downloadPdf } from "@/lib/contractor-documents";
import { csvCell, download, exportSeoCsv } from "./export";
import "./admin-overview.css";

const format = new Intl.NumberFormat("es", { maximumFractionDigits: 1 });
const percentage = (value: number | null) =>
  value === null ? "Sin datos" : format.format(value) + "%";
const stamp = (value?: string) => (value ? value.slice(0, 10) : "—");
const gbpLabels = {
  linked: "Conexión activa",
  attention: "Requiere revisión",
  registered: "Enlace registrado",
  missing: "Pendiente de vincular",
};
const statuses = {
  published: "Publicada",
  submitted: "Enviada",
  missing: "Sin ficha",
};
const labelEngine = (engine?: string) =>
  engine === "google_local" ? "Local Pack" : "Google Maps";
const contentTypes = {
  post: "Posts",
  review: "Reseñas",
  news: "Noticias",
  update: "Actualizaciones",
};
const centerRank = (run: SeoRun | undefined, size: number) =>
  run?.points.find(
    ({ row, column }) => row === Math.floor(size / 2) && row === column,
  )?.rank;

function Block({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="seo-admin-block">
      <h3>
        {icon}
        {title}
        {action}
      </h3>
      <div>{children}</div>
    </section>
  );
}
function GridTable({
  headings,
  rows,
  empty,
}: {
  headings: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  return rows.length ? (
    <div className="seo-admin-scroll">
      <table>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, col) => (
                <td key={col}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>{empty}</p>
  );
}
function External({ url, text }: { url?: string; text: string }) {
  return url && isPublicWebUrl(url) ? (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {text} ↗
    </a>
  ) : (
    <span>—</span>
  );
}

export function AdminSeoOverview({
  workspace,
  openTab,
  territory,
}: {
  workspace: SeoWorkspace;
  openTab: (id: string) => void;
  territory: string;
}) {
  const { project, localProfile, business } = workspace;
  const [days, setDays] = useState(localProfile?.sample ? 0 : 30);
  const [keyword, setKeyword] = useState("");
  const [engine, setEngine] = useState("");
  const [source, setSource] = useState("");
  const [spacing, setSpacing] = useState("");
  const [selectedRun, setSelectedRun] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const since = days ? daysFrom(subscriptionDay(), 1 - days) : "";
  const fits = (at: string) => !since || stamp(at) >= since;
  const campaigns = new Map(project.campaigns.map((row) => [row.id, row]));
  const keywords = project.keywords ?? [];
  const eligibleRun = (row: SeoRun) => {
    const campaign = campaigns.get(row.campaignId);
    return (
      !!campaign &&
      fits(row.observedAt) &&
      (!engine || campaign.engine === engine) &&
      (!source || row.source.label === source) &&
      (!spacing || campaign.spacingKm === Number(spacing)) &&
      (!keyword ||
        campaign.keywordId === keyword ||
        campaign.keyword === keywords.find(({ id }) => id === keyword)?.keyword)
    );
  };
  const runs = workspace.runs
    .filter(eligibleRun)
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt));
  const businessRuns = runs.filter(({ targetId }) => targetId === "business");
  const selected =
    businessRuns.find(({ id }) => id === selectedRun) ?? businessRuns[0];
  const campaign = selected && campaigns.get(selected.campaignId);
  const metrics = rankMetrics(selected);
  const compare = selected
    ? comparableBaseline(selected, businessRuns)
    : undefined;
  const trend = selected
    ? [
        selected,
        ...businessRuns.filter((row) => comparableBaseline(selected, [row])),
      ]
        .slice(0, 8)
        .reverse()
    : [];
  const results =
    selected && campaign
      ? (selected.points.find(
          ({ row, column }) =>
            row === Math.floor(campaign.size / 2) && row === column,
        )?.evidence?.competitors ?? [])
      : [];
  const citations = project.citations
    .filter((row) => fits(row.observedAt))
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt));
  const checked = citations
    .filter(({ status }) => status === "published")
    .map((row) => napDifferences(project.nap, row.nap));
  const comparable = checked.filter((row) =>
    row.every(({ status }) => status !== "unknown"),
  );
  const consistent = comparable.filter((row) =>
    row.every(({ status }) => status === "match"),
  ).length;
  const napPercent = comparable.length
    ? (consistent * 100) / comparable.length
    : null;
  const content = (project.contents ?? []).filter((row) => fits(row.updatedAt));
  const displayedKeywords = keywords.filter(
    (row) => (!keyword || row.id === keyword) && row.active,
  );
  const stats = [
    [
      PiStorefront,
      "Perfil GBP",
      gbpLabels[localProfile?.googleStatus ?? "missing"],
    ],
    [PiCheckCircle, "Consistencia NAP", percentage(napPercent)],
    [PiLink, "Citaciones publicadas", format.format(checked.length)],
    [PiKey, "Palabras clave activas", format.format(displayedKeywords.length)],
    [PiChartBar, "Visibilidad Top 3", percentage(metrics.top3)],
  ] as const;
  const keywordsRows = displayedKeywords.map((row) => {
    const relevant = businessRuns.filter((entry) => {
      const item = campaigns.get(entry.campaignId);
      return item?.keywordId === row.id || item?.keyword === row.keyword;
    });
    const latest = relevant[0];
    const size = latest ? (campaigns.get(latest.campaignId)?.size ?? 3) : 3;
    const rank = centerRank(latest, size);
    const baseline = latest ? comparableBaseline(latest, relevant) : undefined;
    const previous = centerRank(baseline, size);
    const delta = rank != null && previous != null ? previous - rank : null;
    return { row, latest, rank, delta, measured: rankMetrics(latest).measured };
  });
  const runNotes =
    selected && campaign
      ? [
          `${campaign.keyword} · ${labelEngine(campaign.engine)} · ${campaign.size}×${campaign.size} · separación ${campaign.spacingKm} km`,
          `${stamp(selected.observedAt)} · ${selected.source.label} · ${metrics.measured} puntos medidos`,
        ]
      : ["Sin mediciones para los filtros aplicados."];
  async function report(kind: "pdf" | "competition" | "territory") {
    setError("");
    setNotice("");
    const businessName =
      project.nap.name || business?.name || project.professionalId;
    const scope =
      territory ||
      [business?.city, business?.region, business?.postalCode]
        .filter(Boolean)
        .join(", ");
    try {
      if (kind === "competition") {
        const rows = [
          ["Fecha", "Palabra clave", "Motor", "Fuente", "Posición", "Negocio"],
          ...businessRuns.flatMap((run) => {
            const item = campaigns.get(run.campaignId);
            const center = Math.floor((item?.size ?? 3) / 2);
            return (
              run.points.find(
                ({ row, column }) => row === center && column === center,
              )?.evidence?.competitors ?? []
            ).map(({ position, title }) => [
              stamp(run.observedAt),
              item?.keyword ?? "",
              labelEngine(item?.engine),
              run.source.label,
              position,
              title,
            ]);
          }),
        ];
        download(
          "seo-competencia.csv",
          rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
          "text/csv;charset=utf-8",
        );
      } else if (kind === "territory") {
        const rows = [
          [
            "Cliente",
            "Territorio del perfil",
            "Fecha",
            "Palabra clave",
            "Motor",
            "Latitud del centro",
            "Longitud del centro",
            "Separación km",
            "Top 3",
            "Puntos medidos",
          ],
          ...businessRuns.map((run) => {
            const item = campaigns.get(run.campaignId);
            const score = rankMetrics(run);
            return [
              businessName,
              scope,
              stamp(run.observedAt),
              item?.keyword ?? "",
              labelEngine(item?.engine),
              item?.center.latitude ?? null,
              item?.center.longitude ?? null,
              item?.spacingKm ?? null,
              score.top3,
              score.measured,
            ];
          }),
        ];
        download(
          "seo-territorio.csv",
          rows.map((row) => row.map(csvCell).join(",")).join("\r\n"),
          "text/csv;charset=utf-8",
        );
      } else
        await downloadPdf(
          "seo-local-cliente",
          "HOME CONNECT · SEO local / GBP",
          [
            businessName,
            scope,
            days ? `Últimos ${days} días` : "Todo el historial",
            localProfile?.sample
              ? "Entorno de demostración · Puede contener datos ficticios."
              : "Registros y mediciones del cliente.",
            ...stats.map(([, label, value]) => label + ": " + value),
            ...runNotes,
            "Citaciones:",
            ...citations.map(
              (row) =>
                `${row.directory} · ${statuses[row.status]} · ${stamp(row.observedAt)} · ${row.url}`,
            ),
            "Palabras clave:",
            ...keywordsRows.map(
              ({ row, rank, measured }) =>
                `${row.keyword} · Posición central ${rank ?? "sin dato"} · Puntos medidos ${measured}`,
            ),
          ],
        );
      setNotice("Reporte descargado.");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  return (
    <section className="seo-admin-overview">
      {localProfile?.sample && (
        <p className="seo-admin-note">
          Demostración local. Las mediciones identificadas como muestra
          representan un escenario ficticio.
        </p>
      )}
      <div className="seo-admin-tools">
        <label>
          Palabra clave
          <select
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          >
            <option value="">Todas</option>
            {keywords.map(({ id, keyword: word }) => (
              <option key={id} value={id}>
                {word}
              </option>
            ))}
          </select>
        </label>
        <label>
          Motor
          <select
            value={engine}
            onChange={(event) => setEngine(event.target.value)}
          >
            <option value="">Todos</option>
            <option value="google_local">Google Local Pack</option>
            <option value="google_maps">Google Maps</option>
          </select>
        </label>
        <label>
          Fuente de medición
          <select
            value={source}
            onChange={(event) => setSource(event.target.value)}
          >
            <option value="">Todas</option>
            {[...new Set(workspace.runs.map((row) => row.source.label))]
              .sort()
              .map((label) => (
                <option key={label}>{label}</option>
              ))}
          </select>
        </label>
        <label>
          Separación entre puntos
          <select
            value={spacing}
            onChange={(event) => setSpacing(event.target.value)}
          >
            <option value="">Todas</option>
            {[...new Set(project.campaigns.map((row) => row.spacingKm))]
              .sort((a, b) => a - b)
              .map((km) => (
                <option key={km} value={km}>
                  {format.format(km)} km
                </option>
              ))}
          </select>
        </label>
        <label>
          Período de análisis
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
          >
            <option value={0}>Todo el historial</option>
            <option value={30}>Últimos 30 días</option>
            <option value={90}>Últimos 90 días</option>
            <option value={365}>Último año</option>
          </select>
        </label>
      </div>
      <div className="seo-admin-stats">
        {stats.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="seo-admin-columns">
        <div className="seo-admin-stack">
          <Block
            title="Ficha del cliente"
            icon={<PiStorefront />}
            action={
              <button onClick={() => openTab("profile")}>Gestionar NAP</button>
            }
          >
            <h4>{project.nap.name || business?.name}</h4>
            <p>
              <PiMapPin aria-hidden="true" />{" "}
              {territory ||
                [business?.city, business?.region].filter(Boolean).join(", ")}
            </p>
            <dl className="seo-admin-details">
              <div>
                <dt>Nombre comercial</dt>
                <dd>{project.nap.name || "—"}</dd>
              </div>
              <div>
                <dt>Dirección</dt>
                <dd>{project.nap.address || "—"}</dd>
              </div>
              <div>
                <dt>Teléfono</dt>
                <dd>{project.nap.phone || "—"}</dd>
              </div>
              <div>
                <dt>Google Business Profile</dt>
                <dd>
                  <External
                    url={localProfile?.googleUrl}
                    text="Ver perfil público"
                  />
                </dd>
              </div>
              <div>
                <dt>Sitio web</dt>
                <dd>
                  <External url={localProfile?.website} text="Ver sitio" />
                </dd>
              </div>
              <div>
                <dt>Redes sociales</dt>
                <dd>
                  {localProfile?.socials.length
                    ? localProfile.socials.map(({ label, url }) => (
                        <External key={label} url={url} text={label} />
                      ))
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Backlinks activos</dt>
                <dd>{localProfile?.backlinks ?? 0}</dd>
              </div>
            </dl>
          </Block>
          <Block
            title="Directorio y citaciones"
            icon={<PiLink />}
            action={
              <button onClick={() => openTab("observations")}>
                Gestionar citaciones
              </button>
            }
          >
            <GridTable
              headings={["Directorio", "Estado", "Evidencia", "Revisión"]}
              empty="No hay citaciones observadas en este período."
              rows={citations
                .slice(0, showAll ? undefined : 6)
                .map((row) => [
                  row.directory,
                  statuses[row.status],
                  <External url={row.url} text="Ver URL" />,
                  stamp(row.observedAt),
                ])}
            />
            {citations.length > 6 && (
              <button onClick={() => setShowAll(!showAll)}>
                {showAll ? "Mostrar menos" : "Ver todas"}
              </button>
            )}
            <p className="seo-admin-note">
              {consistent} de {comparable.length} citaciones comparables
              coinciden en nombre, dirección y teléfono.
            </p>
          </Block>
          <Block
            title="Repositorio de contenidos finales"
            icon={<PiFileText />}
            action={
              <button onClick={() => openTab("content")}>
                {workspace.permissions?.manage
                  ? "Cargar contenido final"
                  : "Consultar contenido"}
              </button>
            }
          >
            <div className="seo-admin-counts">
              {Object.entries(contentTypes).map(([id, label]) => (
                <button key={id} onClick={() => openTab("content")}>
                  <strong>
                    {content.filter((row) => row.type === id).length}
                  </strong>
                  {label}
                </button>
              ))}
            </div>
            <p className="seo-admin-note">
              Carga manual del contenido y de sus evidencias. El repositorio
              conserva el estado del registro.
            </p>
          </Block>
        </div>
        <div className="seo-admin-stack">
          <Block
            title="Local Pack y cuadrícula"
            icon={<PiMapPin />}
            action={
              <button onClick={() => openTab("grid")}>
                Abrir mapa y mediciones
              </button>
            }
          >
            {selected && campaign ? (
              <>
                <label className="seo-admin-run">
                  Medición
                  <select
                    value={selected.id}
                    onChange={(event) => setSelectedRun(event.target.value)}
                  >
                    {businessRuns.map((row) => (
                      <option key={row.id} value={row.id}>
                        {stamp(row.observedAt)} ·{" "}
                        {campaigns.get(row.campaignId)?.keyword} ·{" "}
                        {labelEngine(campaigns.get(row.campaignId)?.engine)} ·{" "}
                        {row.source.label}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="seo-admin-pair">
                  <div>
                    <h4>{labelEngine(campaign.engine)} en el punto central</h4>
                    {results.length ? (
                      <ol>
                        {[...results]
                          .sort((a, b) => a.position - b.position)
                          .slice(0, 3)
                          .map((row) => (
                            <li key={row.position}>
                              <strong>
                                {row.position}. {row.title}
                              </strong>
                              {row.rating !== undefined && (
                                <small>
                                  {row.rating}/5
                                  {row.reviews !== undefined
                                    ? ` · ${row.reviews} reseñas`
                                    : ""}
                                </small>
                              )}
                            </li>
                          ))}
                      </ol>
                    ) : (
                      <p>
                        Esta medición carece de resultados del punto central.
                      </p>
                    )}
                  </div>
                  <div
                    aria-label="Cuadrícula de posiciones"
                    className="seo-admin-rank"
                    style={{
                      gridTemplateColumns: `repeat(${campaign.size}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({ length: campaign.size ** 2 }, (_, index) => {
                      const row = Math.floor(index / campaign.size);
                      const column = index % campaign.size;
                      const rank = selected.points.find(
                        (point) => point.row === row && point.column === column,
                      )?.rank;
                      return (
                        <span
                          key={index}
                          data-tone={
                            rank == null
                              ? "missing"
                              : rank <= 3
                                ? "top"
                                : rank <= 10
                                  ? "mid"
                                  : "low"
                          }
                          title={`Fila ${row + 1}, columna ${column + 1} · ${rank === undefined ? "Sin medir" : rank === null ? "Sin posición" : `Puesto ${rank}`}`}
                        >
                          {rank ?? (rank === null ? "—" : "·")}
                        </span>
                      );
                    })}
                  </div>
                </div>
                {runNotes.map((note) => (
                  <p className="seo-admin-note" key={note}>
                    {note}
                  </p>
                ))}
              </>
            ) : (
              <p>No hay mediciones para estos filtros.</p>
            )}
          </Block>
          <div className="seo-admin-pair">
            <Block title="Evolución de visibilidad" icon={<PiChartBar />}>
              {trend.length ? (
                <ol className="seo-admin-trend">
                  {trend.map((row) => {
                    const score = rankMetrics(row).top3;
                    return (
                      <li key={row.id}>
                        <span>{stamp(row.observedAt)}</span>
                        <progress
                          max={100}
                          value={score ?? 0}
                          aria-label={
                            "Visibilidad Top 3, " + stamp(row.observedAt)
                          }
                        />
                        <strong>{percentage(score)}</strong>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p>No hay puntos medidos.</p>
              )}
              <p className="seo-admin-note">
                {compare
                  ? "Compara el mismo motor, fuente y puntos medidos."
                  : "Hace falta una medición previa comparable para calcular una variación."}
              </p>
            </Block>
            <Block
              title="Palabras clave"
              icon={<PiKey />}
              action={
                <button onClick={() => openTab("keywords")}>
                  Ver keywords
                </button>
              }
            >
              <GridTable
                headings={["Palabra clave", "Centro", "Variación", "Puntos"]}
                empty="No hay palabras clave activas."
                rows={keywordsRows.map(({ row, rank, delta, measured }) => [
                  row.keyword,
                  rank ?? "—",
                  delta === null ? "—" : delta > 0 ? `+${delta}` : delta,
                  measured,
                ])}
              />
            </Block>
          </div>
          <Block
            title="Reportes de SEO local"
            icon={<PiGlobe />}
            action={
              <button onClick={() => openTab("reports")}>Ver historial</button>
            }
          >
            {workspace.permissions?.export && (
              <div className="seo-admin-actions">
                <button onClick={() => void report("pdf")}>
                  PDF por cliente
                </button>
                <button
                  onClick={() => {
                    exportSeoCsv({ ...workspace, runs });
                    setNotice("CSV de mediciones descargado.");
                  }}
                >
                  CSV de mediciones
                </button>
                <button onClick={() => void report("competition")}>
                  Competencia CSV
                </button>
                <button onClick={() => void report("territory")}>
                  Territorio CSV
                </button>
              </div>
            )}
            <p className="seo-admin-note">
              Mediciones independientes con fecha y fuente. BrightLocal y Localo
              son referencias metodológicas.
            </p>
            {notice && <p role="status">{notice}</p>}
            {error && <p role="alert">{error}</p>}
          </Block>
        </div>
      </div>
    </section>
  );
}
