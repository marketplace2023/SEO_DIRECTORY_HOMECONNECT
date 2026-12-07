import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import {
  PiArrowSquareOut,
  PiCalendarBlank,
  PiChartLineUp,
  PiCheckCircle,
  PiEye,
  PiGoogleLogo,
  PiLightbulb,
  PiMagnifyingGlass,
  PiMapPin,
  PiMegaphone,
  PiNotePencil,
  PiPhone,
  PiQuestion,
  PiStar,
  PiStorefront,
  PiTextAlignLeft,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { googleIssueMessage } from "@/components/dashboard/google-notice";
import { copy } from "@/components/ecosystem/primitives";
import { rankMetrics, type SeoWorkspace } from "@/domain/local-seo";
import {
  marketingRanges,
  metricTotal,
  type GooglePerformance,
  type GoogleProfileStatus,
  type MarketingPeriod,
} from "@/domain/marketing";
import { useStore } from "@/domain/store";
import { normalize, type Language } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { MarketingChart, type ChartMetric } from "./marketing-chart";
import "../projects/projects-page.css";
import "./marketing-page.css";

const PresenceMap = lazy(() => import("./marketing-map"));
const base = "#/workspace/contractor";
const connect = base + "/google";
const center = base + "/local-seo?section=center";
const mapsHosts = new Set([
  "www.google.com",
  "google.com",
  "maps.google.com",
  "maps.app.goo.gl",
  "g.page",
  "search.google.com",
]);
function mapsLink(raw?: string) {
  try {
    const url = new URL(raw ?? "");
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      mapsHosts.has(url.hostname)
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

function Panel({
  title,
  icon,
  children,
  className = "",
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={"cp-panel " + className}>
      <h2>
        {icon}
        {title}
      </h2>
      <div className="cp-pad cp-flow">{children}</div>
    </section>
  );
}

export function MarketingPage({ language }: { language: Language }) {
  const t = copy(language);
  const { user } = useAuth();
  const { state } = useStore();
  const professional = state.professionals.find(
    (person) => person.id === user?.professionalId,
  );
  const id = user?.professionalId ?? "";
  const [period, setPeriod] = useState<(typeof marketingRanges)[number]>(30);
  const [source, setSource] = useState<"google" | "platform">();
  const [metric, setMetric] = useState<ChartMetric>("views");
  const [gbp, setGbp] = useState<GoogleProfileStatus>();
  const [workspace, setWorkspace] = useState<SeoWorkspace>();
  const [local, setLocal] = useState<MarketingPeriod>();
  const [google, setGoogle] = useState<GooglePerformance>();
  const [statusError, setStatusError] = useState("");
  const [workspaceError, setWorkspaceError] = useState("");
  const [googleError, setGoogleError] = useState("");
  const [localError, setLocalError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const googleReady = Boolean(
    gbp?.configured &&
    gbp.connected &&
    gbp.selected &&
    gbp.issue !== "authorization" &&
    gbp.issue !== "location",
  );
  const activeSource = source ?? (googleReady ? "google" : "platform");
  const platform = local?.days === period ? local : undefined;
  const performance =
    googleReady && google?.days === period ? google : undefined;
  const series = activeSource === "google" ? performance : platform;

  useEffect(() => {
    if (!id) return;
    let active = true;
    setStatusError("");
    setWorkspaceError("");
    apiRequest<GoogleProfileStatus>("/api/google/status")
      .then((data) => {
        if (active) setGbp(data);
      })
      .catch((error: Error) => {
        if (active) setStatusError(error.message);
      });
    apiRequest<SeoWorkspace>(
      "/api/local-seo/workspace?" + new URLSearchParams({ professional: id }),
    )
      .then((data) => {
        if (active) setWorkspace(data);
      })
      .catch((error: Error) => {
        if (active) setWorkspaceError(error.message);
      });
    return () => {
      active = false;
    };
  }, [id, refresh]);
  useEffect(() => {
    if (!id) return;
    let active = true;
    setLocalError("");
    apiRequest<MarketingPeriod>(
      "/api/local-seo/analytics?" +
        new URLSearchParams({ professional: id, days: String(period) }),
    )
      .then((data) => {
        if (active) setLocal(data);
      })
      .catch((error: Error) => {
        if (active) setLocalError(error.message);
      });
    return () => {
      active = false;
    };
  }, [id, period, refresh]);
  useEffect(() => {
    if (!googleReady || !gbp?.selected) return;
    let active = true;
    setGoogleError("");
    setGoogle(undefined);
    apiRequest<GooglePerformance>(
      "/api/google/performance?" +
        new URLSearchParams({ days: String(period) }),
    )
      .then((data) => {
        if (active) setGoogle(data);
      })
      .catch((error: Error) => {
        if (active) setGoogleError(error.message);
      });
    return () => {
      active = false;
    };
  }, [googleReady, gbp?.selected, period, refresh]);

  if (!id)
    return (
      <p role="status">
        {t(
          "Vincula una ficha profesional para consultar tus métricas.",
          "Link a professional profile to see your metrics.",
        )}
      </p>
    );
  const numeric = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const date = (value: string) =>
    new Date(
      value.length === 10 ? value + "T12:00:00" : value,
    ).toLocaleDateString(language, { dateStyle: "medium" });
  const location = gbp?.locations.find((item) => item.name === gbp.selected);
  const googlePublic = mapsLink(location?.metadata?.mapsUri);
  const reviewPublic = mapsLink(location?.metadata?.newReviewUri);
  const businessName =
    location?.title ||
    workspace?.business?.name ||
    professional?.name ||
    t("Tu negocio", "Your business");
  const area = [
    workspace?.business?.city ?? professional?.city,
    workspace?.business?.region ?? professional?.region,
  ]
    .filter(Boolean)
    .join(", ");
  const localSpot = professional?.location;
  const publicSpot = location?.serviceArea ? undefined : location?.latlng;
  const coordinates = publicSpot ?? localSpot;
  const approximate = !publicSpot && localSpot?.precision !== "public";
  const websiteImage = professional?.img;
  const reputation = workspace?.reputation;

  const metricLabels = {
    views:
      activeSource === "google"
        ? t("Impresiones", "Impressions")
        : t("Visitas al perfil", "Profile visits"),
    calls: t("Clics en llamar", "Call clicks"),
    website: t("Clics al sitio web", "Website clicks"),
    requests: t("Solicitudes", "Requests"),
  };
  const groups =
    activeSource === "google"
      ? (["views", "calls", "website"] as const)
      : (["views", "requests", "website"] as const);
  const activeMetric = groups.some((key) => key === metric) ? metric : "views";
  const totals = (data: MarketingPeriod | undefined, key: ChartMetric) => ({
    value: data ? metricTotal(data.points, key) : null,
    before:
      data &&
      data.previous.every((point) => point[key] !== null) &&
      data.points.every((point) => point[key] !== null)
        ? metricTotal(data.previous, key)
        : null,
  });
  const metrics = [
    [
      activeSource === "google" ? PiGoogleLogo : PiEye,
      metricLabels.views,
      totals(series, "views"),
      activeSource === "google" ? "Google" : "Home Connect",
    ],
    [PiPhone, metricLabels.calls, totals(performance, "calls"), "Google"],
    [
      PiTextAlignLeft,
      metricLabels.requests,
      totals(platform, "requests"),
      "Home Connect",
    ],
    [
      PiStar,
      t("Calificación", "Rating"),
      { value: reputation?.average ?? null, before: null },
      t("Home Connect · ", "Home Connect · ") +
        (reputation
          ? reputation.count + " " + t("reseñas", "reviews")
          : t("Reseñas", "Reviews")),
    ],
  ] as const;
  const rankings = new Map<
    string,
    { keyword: string; rank: number | null; observedAt: string; source: string }
  >();
  const campaigns = new Map(
    workspace?.project.campaigns.map((campaign) => [campaign.id, campaign]),
  );
  for (const run of [...(workspace?.runs ?? [])].sort((a, b) =>
    b.observedAt.localeCompare(a.observedAt),
  )) {
    const campaign = campaigns.get(run.campaignId);
    if (campaign && !rankings.has(normalize(campaign.keyword)))
      rankings.set(normalize(campaign.keyword), {
        keyword: campaign.keyword,
        rank: rankMetrics(run).averageFoundRank,
        observedAt: run.observedAt,
        source: run.source.label,
      });
  }
  const googleTerms = googleReady
    ? (performance?.search ?? google?.search)
    : undefined;
  const keywordRows = new Map<
    string,
    { keyword: string; impressions?: number; threshold?: boolean }
  >();
  for (const term of [...(googleTerms?.terms ?? [])].sort(
    (a, b) => b.impressions - a.impressions,
  ))
    if (!keywordRows.has(normalize(term.keyword)))
      keywordRows.set(normalize(term.keyword), term);
  rankings.forEach((row, key) => {
    if (!keywordRows.has(key)) keywordRows.set(key, { keyword: row.keyword });
  });
  for (const entry of workspace?.project.keywords ?? [])
    if (entry.active && !keywordRows.has(normalize(entry.keyword)))
      keywordRows.set(normalize(entry.keyword), { keyword: entry.keyword });
  const [rangeTitles, tips] = [
    [
      t("Últimos 30 días", "Last 30 days"),
      t("3 meses", "3 months"),
      t("6 meses", "6 months"),
      t("1 año", "1 year"),
    ],
    [
      [
        t(
          "Actualiza tus horarios, servicios y fotos.",
          "Update your hours, services, and photos.",
        ),
        base + "/profile",
      ],
      [
        t(
          "Responde a las reseñas de tus clientes.",
          "Reply to customer reviews.",
        ),
        base + "/reviews",
      ],
      [
        t(
          "Revisa tus palabras clave y mediciones locales.",
          "Review your keywords and measured local rankings.",
        ),
        center,
      ],
    ],
  ] as const;

  function selectSource(value: "google" | "platform") {
    setSource(value);
    setMetric("views");
  }
  return (
    <section className="cp-page mk-page">
      <header className="cp-title">
        <PiMegaphone aria-hidden="true" />
        <h1>{t("Marketing / SEO local", "Marketing / Local SEO")}</h1>
        <a className="cp-button" href={center}>
          {t("Centro SEO", "SEO center")}
        </a>
      </header>
      <p>
        {t(
          "Consulta tu visibilidad, las búsquedas que encuentran tu negocio y el estado de tu presencia local.",
          "See your visibility, searches that find your business, and the status of your local presence.",
        )}
      </p>
      {workspaceError && <p role="alert">{workspaceError}</p>}
      <div className="cp-metrics mk-metrics">
        {metrics.map(([Icon, label, result, provider], index) => {
          const delta =
            result.value !== null && result.before
              ? Math.round(
                  (100 * (result.value - result.before)) / result.before,
                )
              : null;
          return (
            <div key={label}>
              <Icon aria-hidden="true" />
              <span>
                <strong>
                  {result.value === null
                    ? "—"
                    : numeric.format(result.value) +
                      (index === 3 ? " / 5" : "")}
                </strong>
                {label}
                <small>{provider}</small>
                {delta !== null && (
                  <small className="mk-delta" data-down={delta < 0}>
                    {delta > 0 ? "+" : ""}
                    {delta}% {t("vs. período anterior", "vs. prior period")}
                  </small>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mk-layout">
        <div className="cp-flow mk-content">
          <div className="mk-top">
            <Panel
              title={
                t("Rendimiento", "Performance") +
                " · " +
                (activeSource === "google" ? "Google" : "Home Connect")
              }
              icon={<PiChartLineUp aria-hidden="true" />}
            >
              <div
                className="cp-actions"
                aria-label={t("Fuente de rendimiento", "Performance source")}
              >
                <button
                  className="cp-button"
                  aria-pressed={activeSource === "google"}
                  onClick={() => selectSource("google")}
                >
                  Google
                </button>
                <button
                  className="cp-button"
                  aria-pressed={activeSource === "platform"}
                  onClick={() => selectSource("platform")}
                >
                  Home Connect
                </button>
              </div>
              <div
                className="cp-actions"
                aria-label={t("Período de rendimiento", "Performance period")}
              >
                {marketingRanges.map((range, index) => (
                  <button
                    className="cp-button"
                    type="button"
                    key={range}
                    aria-pressed={period === range}
                    onClick={() => setPeriod(range)}
                  >
                    {rangeTitles[index]}
                  </button>
                ))}
              </div>
              {activeSource === "google" && !googleReady ? (
                <div className="mk-chart-empty">
                  <p>
                    {t(
                      "Vincula una ficha autorizada para ver el rendimiento en Google.",
                      "Link an authorized profile to see Google performance.",
                    )}
                  </p>
                  <a className="cp-button" href={connect}>
                    Google Business Profile
                  </a>
                </div>
              ) : (activeSource === "google" ? googleError : localError) ? (
                <div role="alert">
                  {activeSource === "google" ? googleError : localError}{" "}
                  <button
                    className="cp-button"
                    onClick={() => {
                      setLocal(undefined);
                      setGoogle(undefined);
                      setRefresh(refresh + 1);
                    }}
                  >
                    {t("Reintentar", "Retry")}
                  </button>
                </div>
              ) : !series ? (
                <p className="mk-chart-empty" role="status">
                  {t("Cargando rendimiento…", "Loading performance…")}
                </p>
              ) : (
                <>
                  <div className="cp-actions mk-series">
                    <label>
                      {t("Métrica", "Metric")}{" "}
                      <select
                        value={activeMetric}
                        onChange={(event) =>
                          setMetric(event.target.value as ChartMetric)
                        }
                      >
                        {groups.map((key) => (
                          <option value={key} key={key}>
                            {metricLabels[key]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <small>
                      {date(series.start)} – {date(series.end)}
                    </small>
                  </div>
                  <MarketingChart
                    key={activeSource + period + activeMetric}
                    points={series.points}
                    metric={activeMetric}
                    label={metricLabels[activeMetric]}
                    language={language}
                  />
                  {activeSource === "google" &&
                    series.points.some(
                      (point) => point[activeMetric] !== null,
                    ) &&
                    series.points.some(
                      (point) => point[activeMetric] === null,
                    ) && (
                      <small>
                        {t(
                          "Google devolvió datos para parte de este período. Los días sin datos quedan en blanco.",
                          "Google returned data for part of this period. Dates without data are left blank.",
                        )}
                      </small>
                    )}
                </>
              )}
            </Panel>
            <Panel
              title={t("Tu perfil en Google", "Your Google profile")}
              icon={<PiStorefront aria-hidden="true" />}
            >
              <div className="mk-profile">
                {websiteImage ? (
                  <img src={websiteImage} alt="" />
                ) : (
                  <PiStorefront aria-hidden="true" />
                )}
                <div>
                  <h3>{businessName}</h3>
                  <p>{area}</p>
                  <span
                    className="cp-badge"
                    data-client-status={
                      location && !gbp?.issue ? "active" : undefined
                    }
                  >
                    {statusError
                      ? t("Estado no disponible", "Status unavailable")
                      : !gbp
                        ? t("Consultando conexión", "Checking connection")
                        : gbp.issue
                          ? t("Requiere revisión", "Needs review")
                          : location
                            ? t("Ficha vinculada", "Profile linked")
                            : gbp.selected
                              ? t("Sincronización pendiente", "Sync pending")
                              : gbp.connected
                                ? t("Selecciona una ficha", "Choose a profile")
                                : gbp.configured
                                  ? t("Sin vincular", "Not linked")
                                  : t(
                                      "Configuración pendiente",
                                      "Setup pending",
                                    )}
                  </span>
                </div>
              </div>
              {statusError && <p role="alert">{statusError}</p>}
              {gbp?.issue && (
                <p role="alert">{googleIssueMessage(gbp.issue, language)}</p>
              )}
              <div className="cp-actions">
                {googlePublic && (
                  <a
                    className="cp-button"
                    href={googlePublic}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <PiArrowSquareOut /> {t("Ver en Google", "View on Google")}
                  </a>
                )}
                <a className="cp-button cp-primary" href={connect}>
                  <PiGoogleLogo aria-hidden="true" /> Google Business Profile
                </a>
                {location && (
                  <a
                    className="cp-button"
                    href="https://business.google.com/"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <PiNotePencil /> {t("Editar en Google", "Edit on Google")}
                  </a>
                )}
              </div>
              <dl className="cp-facts">
                <div>
                  <dt>{t("Estado", "Status")}</dt>
                  <dd>
                    {location?.openInfo?.status === "OPEN"
                      ? t("Abierto", "Open")
                      : location?.openInfo?.status === "CLOSED_TEMPORARILY"
                        ? t("Cerrado temporalmente", "Temporarily closed")
                        : location?.openInfo?.status === "CLOSED_PERMANENTLY"
                          ? t("Cerrado permanentemente", "Permanently closed")
                          : "—"}
                  </dd>
                </div>
                <div>
                  <dt>{t("Horarios", "Hours")}</dt>
                  <dd>
                    {location?.regularHours?.periods?.length
                      ? t("Cargados en Google", "Set in Google")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>{t("Última sincronización", "Last sync")}</dt>
                  <dd>{gbp?.syncedAt ? date(gbp.syncedAt) : "—"}</dd>
                </div>
                <div>
                  <dt>
                    {t("Fotos en Home Connect", "Photos on Home Connect")}
                  </dt>
                  <dd>{professional?.portfolio.length ?? "—"}</dd>
                </div>
              </dl>
              {location?.metadata?.hasVoiceOfMerchant && (
                <small>
                  <PiCheckCircle />{" "}
                  {t(
                    "El negocio tiene control de la ficha en Google.",
                    "The business has control of the Google profile.",
                  )}
                </small>
              )}
              {location?.metadata?.hasPendingEdits && (
                <small>
                  {t(
                    "Google informa que hay cambios pendientes.",
                    "Google reports pending edits.",
                  )}
                </small>
              )}
            </Panel>
          </div>
          <div className="mk-bottom">
            <Panel
              title={t("Palabras clave y búsquedas", "Keywords and searches")}
              icon={<PiMagnifyingGlass aria-hidden="true" />}
            >
              {googleTerms && (
                <small>
                  {t("Búsquedas de Google", "Google searches")} ·{" "}
                  {new Date(
                    googleTerms.month + "-01T12:00:00",
                  ).toLocaleDateString(language, {
                    month: "long",
                    year: "numeric",
                  })}
                </small>
              )}
              {keywordRows.size > 0 ? (
                <div className="cp-scroll">
                  <table className="cp-table mk-keywords">
                    <thead>
                      <tr>
                        <th scope="col">{t("Término", "Term")}</th>
                        {googleTerms && (
                          <th scope="col">{t("Impresiones", "Impressions")}</th>
                        )}
                        <th scope="col">
                          {t(
                            "Posición media observada",
                            "Observed average rank",
                          )}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...keywordRows].slice(0, 8).map(([key, keyword]) => {
                        const ranking = rankings.get(key);
                        return (
                          <tr key={key}>
                            <td>{keyword.keyword}</td>
                            {googleTerms && (
                              <td>
                                {keyword.impressions === undefined
                                  ? "—"
                                  : (keyword.threshold ? "< " : "") +
                                    numeric.format(keyword.impressions)}
                              </td>
                            )}
                            <td>
                              {ranking ? (
                                <>
                                  <strong>
                                    {ranking.rank === null
                                      ? t("Sin posición", "Unranked")
                                      : "#" + numeric.format(ranking.rank)}
                                  </strong>
                                  <small>
                                    {date(ranking.observedAt)} ·{" "}
                                    {ranking.source}
                                  </small>
                                </>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>
                  {t(
                    "Las búsquedas y posiciones aparecerán cuando haya datos de Google o mediciones del Centro SEO.",
                    "Search terms and rankings appear when Google or the SEO center has data.",
                  )}
                </p>
              )}
              {googleTerms?.partial && (
                <small>
                  {t(
                    "Google devolvió una lista parcial de términos.",
                    "Google returned a partial keyword list.",
                  )}
                </small>
              )}
              <a className="cp-link" href={center}>
                {t("Consultar mediciones SEO", "View SEO measurements")}
              </a>
            </Panel>
            <Panel
              title={t("Reseñas de clientes", "Customer reviews")}
              icon={<PiStar aria-hidden="true" />}
            >
              <div className="mk-rating">
                <strong>
                  {reputation?.average == null
                    ? "—"
                    : numeric.format(reputation.average)}
                </strong>
                <span aria-hidden="true">★★★★★</span>
              </div>
              <small>
                {reputation?.count ?? 0}{" "}
                {t("reseñas de Home Connect", "Home Connect reviews")}
              </small>
              <ul className="mk-rating-bars">
                {[5, 4, 3, 2, 1].map((rating) => {
                  const share = reputation?.count
                    ? Math.round(
                        (100 *
                          reputation.reviews.filter(
                            (review) => review.rating === rating,
                          ).length) /
                          reputation.count,
                      )
                    : 0;
                  return (
                    <li key={rating}>
                      <b>{rating} ★</b>
                      <progress
                        max={100}
                        value={share}
                        aria-label={rating + " " + t("estrellas", "stars")}
                      />
                      <span>{share}%</span>
                    </li>
                  );
                })}
              </ul>
              <a className="cp-button" href={base + "/reviews"}>
                {t("Ver reseñas", "View reviews")}
              </a>
              {reviewPublic && (
                <a
                  className="cp-link"
                  href={reviewPublic}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("Enlace de reseñas en Google", "Google review link")}
                </a>
              )}
            </Panel>
            <Panel
              title={t("Tu presencia en el mapa", "Your presence on the map")}
              icon={<PiMapPin aria-hidden="true" />}
            >
              {coordinates &&
              Number.isFinite(coordinates.latitude) &&
              Number.isFinite(coordinates.longitude) ? (
                <Suspense
                  fallback={
                    <p role="status">{t("Cargando mapa…", "Loading map…")}</p>
                  }
                >
                  <PresenceMap
                    key={`${coordinates.latitude},${coordinates.longitude}`}
                    {...coordinates}
                    title={businessName}
                    approximate={approximate}
                    language={language}
                  />
                </Suspense>
              ) : (
                <p>
                  {t(
                    "Configura tu ciudad o ubicación pública para verla en el mapa.",
                    "Set your city or public location to see it on the map.",
                  )}
                </p>
              )}
              <div className="cp-actions">
                {googlePublic && (
                  <a
                    className="cp-link"
                    href={googlePublic}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("Abrir Google Maps", "Open Google Maps")}
                  </a>
                )}
                <a className="cp-link" href={base + "/profile"}>
                  {t("Editar ubicación", "Edit location")}
                </a>
              </div>
            </Panel>
          </div>
        </div>
        <aside className="cp-flow mk-aside">
          <Panel
            title={t("Acciones para tu visibilidad", "Actions for visibility")}
            icon={<PiLightbulb aria-hidden="true" />}
          >
            <ul>
              {tips.map(([label, link]) => (
                <li key={label}>
                  <PiCheckCircle aria-hidden="true" />
                  <a href={link}>{label}</a>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel
            title={t("Cómo leer las métricas", "How to read the metrics")}
            icon={<PiQuestion aria-hidden="true" />}
          >
            <p>
              {t(
                "Google informa impresiones y clics en llamar. Las solicitudes y reseñas de esta vista provienen de Home Connect.",
                "Google reports impressions and call clicks. Requests and reviews shown here come from Home Connect.",
              )}
            </p>
            <p>
              <PiCalendarBlank aria-hidden="true" />{" "}
              {t(
                "La posición media corresponde a los puntos donde se encontró la ficha en la última medición.",
                "Average rank covers points where the profile was found in the latest measurement.",
              )}
            </p>
          </Panel>
        </aside>
      </div>
    </section>
  );
}
