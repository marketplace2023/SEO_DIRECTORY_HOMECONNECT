import { useEffect, useState } from "react";
import {
  PiChartBar,
  PiCheckCircle,
  PiDatabase,
  PiFileText,
  PiFolder,
  PiGlobe,
  PiLink,
  PiMagnifyingGlass,
  PiMapPin,
  PiStorefront,
  PiUploadSimple,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { platformAllows } from "@/domain/platform-roles";
import type { SeoContent } from "@/domain/local-seo";
import type { SeoDirectoryDashboard } from "@/domain/seo-directory";
import { normalize } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { exportDirectory } from "../operations/directory-tools";
import {
  contentStatuses,
  contentTypes,
  DirectoryEditor,
  directoryTypes,
  type DirectoryEditorState,
} from "./directory-editor";
import { SeoPage } from "./seo-page";
import { SeoObservations } from "./seo-observations";
import "./directory-dashboard.css";

const number = new Intl.NumberFormat("es");
const date = new Intl.DateTimeFormat("es", { dateStyle: "medium" });
const labelDate = (value: string) =>
  Number.isFinite(Date.parse(value))
    ? date.format(new Date(value))
    : "Sin fecha";
const percent = (value: number, total: number) =>
  total ? Math.round((value * 100) / total) : null;
const newest = <T extends { updatedAt: string }>(records: T[]) =>
  [...records].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );

function Meter({
  title,
  value,
  total,
}: {
  title: string;
  value: number;
  total: number;
}) {
  const ratio = percent(value, total);
  return (
    <div className="seo-directory-meter">
      <span>{title}</span>
      <progress aria-label={title} value={ratio ?? 0} max={100} />
      <strong title={`${value} de ${total}`}>
        {ratio === null ? "—" : `${ratio}%`}
      </strong>
    </div>
  );
}

export function DirectoryDashboard({
  initialQuery = "",
}: {
  initialQuery?: string;
}) {
  const { user } = useAuth();
  const canEdit = platformAllows(user?.platformAccess, "seo", true);
  const canManageLocal = platformAllows(user?.platformAccess, "local-seo");
  const [data, setData] = useState<SeoDirectoryDashboard>();
  const [view, setView] = useState<"dashboard" | "pages">("dashboard");
  const [query, setQuery] = useState(initialQuery);
  const [city, setCity] = useState("");
  const [days, setDays] = useState(0);
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [editor, setEditor] = useState<DirectoryEditorState>();
  const [expanded, setExpanded] = useState(false);
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    apiRequest<SeoDirectoryDashboard>("/api/seo/directory-dashboard")
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  const search = normalize(query.trim());
  const matches = (...values: string[]) =>
    normalize(values.join(" ")).includes(search);
  const since = days ? Date.now() - days * 86400000 : 0;
  const inPeriod = (at: string) => !since || Date.parse(at) >= since;
  const companies = new Map(
    data?.companies.map((company) => [company.id, company]),
  );
  const inCity = (id: string) =>
    companies.has(id) && (!city || companies.get(id)?.city === city);
  const matchesCompany = (id: string, ...values: string[]) => {
    const company = companies.get(id);
    return Boolean(
      company && inCity(id) && matches(company.name, company.city, ...values),
    );
  };
  const businessScope = (data?.companies ?? []).filter(({ id }) =>
    matchesCompany(id),
  );
  const availableContent = newest(
    (data?.content ?? []).filter(
      (record) =>
        inPeriod(record.updatedAt) &&
        (!status || record.status === status) &&
        matchesCompany(
          record.professionalId,
          record.title,
          record.author,
          contentTypes[record.type],
        ),
    ),
  );
  const content = availableContent.filter(
    (record) => !type || record.type === type,
  );
  const citations = (data?.citations ?? []).filter(
    (record) =>
      inPeriod(record.observedAt) &&
      matchesCompany(record.professionalId, record.directory),
  );
  const keywords = (data?.keywords ?? []).filter(
    (record) =>
      inPeriod(record.updatedAt) &&
      matchesCompany(record.professionalId, record.keyword),
  );
  const backlinks = newest(
    (data?.backlinks ?? []).filter(
      (record) =>
        inPeriod(record.updatedAt) &&
        matchesCompany(
          record.professionalId,
          record.sourceUrl,
          record.targetUrl,
        ),
    ),
  );
  const directories = (data?.directories ?? []).flatMap((directory) => {
    const listings = (data?.listings ?? []).filter(
      (record) =>
        record.directoryId === directory.id &&
        inPeriod(record.updatedAt) &&
        matchesCompany(record.professionalId, directory.name, directory.url),
    );
    const observations = citations.filter(
      (record) =>
        normalize(record.directory) === normalize(directory.name) &&
        record.status === "published",
    );
    const clients = new Set(
      [...listings, ...observations].map((record) => record.professionalId),
    ).size;
    const matchesInventory =
      !city &&
      inPeriod(directory.updatedAt ?? "") &&
      matches(directory.name, directory.url, directory.description);
    return clients > 0 || matchesInventory
      ? [
          {
            directory,
            clients,
            nap: percent(
              observations.filter((record) => record.matchesNap).length,
              observations.length,
            ),
          },
        ]
      : [];
  });
  const publishedCitations = citations.filter(
    ({ status }) => status === "published",
  );
  const observations = (data?.observations ?? [])
    .filter(
      (record) =>
        inPeriod(record.observedAt) &&
        matchesCompany(record.professionalId, record.keyword),
    )
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
  const metrics = [
    [
      PiFolder,
      "Fuentes activas",
      directories.filter(({ directory }) => directory.active).length,
    ],
    [PiDatabase, "Citaciones registradas", citations.length],
    [
      PiStorefront,
      "Perfiles GBP registrados",
      businessScope.filter(({ gbp }) => gbp).length,
    ],
    [PiFileText, "Contenidos registrados", content.length],
    [
      PiMagnifyingGlass,
      "Palabras clave activas",
      keywords.filter(({ active }) => active).length,
    ],
    [PiLink, "Backlinks registrados", backlinks.length],
  ] as const;
  const seoLink = (section: string, professional?: string) =>
    linkTo("local-seo", professional ? { section, professional } : { section });
  async function editContent(id: string) {
    setError("");
    try {
      const record = await apiRequest<{
        professionalId: string;
        record: SeoContent;
      }>("/api/seo/content?id=" + encodeURIComponent(id));
      setEditor({ kind: "content", ...record });
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function report(format: "pdf" | "xlsx") {
    setError("");
    try {
      await exportDirectory({
        title: "Directorio y contenidos",
        file: "directorio-y-contenidos",
        columns: [
          ["Grupo", 24],
          ["Registro", 42],
          ["Detalle", 38],
          ["Estado / valor", 21],
        ],
        rows: [
          ...metrics.map(([, label, value]) => [
            "Indicador",
            label,
            city || "Todas las ciudades",
            String(value),
          ]),
          ...directories.map(({ directory, clients, nap }) => [
            "Fuente",
            directory.name,
            `${clients} clientes · NAP ${nap === null ? "sin datos" : nap + "%"}`,
            directory.active ? "Activa" : "Inactiva",
          ]),
          ...content.map((record) => [
            contentTypes[record.type],
            record.title || record.author,
            companies.get(record.professionalId)?.name ?? "",
            contentStatuses[record.status],
          ]),
          ...citations.map((record) => [
            "Citación",
            record.directory,
            companies.get(record.professionalId)?.name ?? "",
            record.status === "published"
              ? record.matchesNap
                ? "NAP consistente"
                : "Revisar NAP"
              : record.status === "submitted"
                ? "Enviada"
                : "Sin ficha",
          ]),
          ...keywords.map((record) => [
            "Palabra clave",
            record.keyword,
            companies.get(record.professionalId)?.name ?? "",
            record.active ? "Activa" : "Inactiva",
          ]),
          ...backlinks.map((record) => [
            "Backlink",
            record.sourceUrl,
            record.targetUrl,
            record.active ? "Activo" : "Inactivo",
          ]),
          ...observations.map((record) => [
            record.engine === "google_local" ? "Local Pack" : "Google Maps",
            record.keyword,
            `${companies.get(record.professionalId)?.name ?? ""} · ${labelDate(record.observedAt)}`,
            `${record.points.filter(({ rank }) => rank !== null).length}/${record.size ** 2} puntos con posición`,
          ]),
        ],
        format,
      });
      setNotice(`Reporte ${format === "pdf" ? "PDF" : "Excel"} descargado.`);
    } catch (err) {
      setError((err as Error).message);
    }
  }
  return (
    <section className="seo-directory">
      <header className="seo-directory-heading">
        <h1>
          <PiFolder /> Directorio y contenidos
        </h1>
        <p>
          Gestiona las fuentes locales, los datos de negocio, el contenido final
          y el posicionamiento por contratista.
        </p>
      </header>
      <nav className="seo-directory-actions" aria-label="Vistas del directorio">
        <button
          type="button"
          className="adm-button"
          aria-pressed={view === "dashboard"}
          onClick={() => setView("dashboard")}
        >
          Resumen de directorios
        </button>
        <button
          type="button"
          className="adm-button"
          aria-pressed={view === "pages"}
          onClick={() => setView("pages")}
        >
          Páginas del directorio
        </button>
      </nav>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {view === "pages" ? (
        <SeoPage />
      ) : !data ? (
        error ? (
          <button
            type="button"
            className="adm-button"
            onClick={() => {
              setError("");
              setRevision(revision + 1);
            }}
          >
            Reintentar
          </button>
        ) : (
          <p role="status">Cargando directorio y contenidos…</p>
        )
      ) : (
        <>
          <div className="seo-directory-filters">
            <label className="seo-directory-search">
              Buscar
              <input
                type="search"
                placeholder="Fuente, cliente, contenido o palabra clave…"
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
                <option value={0}>Todo el historial</option>
                <option value={30}>Últimos 30 días</option>
                <option value={90}>Últimos 90 días</option>
                <option value={365}>Último año</option>
              </select>
            </label>
            <label>
              Ciudad
              <select
                value={city}
                onChange={(event) => setCity(event.target.value)}
              >
                <option value="">Todas</option>
                {[
                  ...new Set(
                    data.companies
                      .map((company) => company.city)
                      .filter(Boolean),
                  ),
                ]
                  .sort()
                  .map((item) => (
                    <option key={item}>{item}</option>
                  ))}
              </select>
            </label>
            <label>
              Estado del contenido
              <select
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">Todos</option>
                {Object.entries(contentStatuses).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tipo de contenido
              <select
                value={type}
                onChange={(event) => setType(event.target.value)}
              >
                <option value="">Todos</option>
                {Object.entries(contentTypes).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div
            className="seo-directory-metrics"
            aria-label="Indicadores del directorio"
          >
            {metrics.map(([Icon, label, value]) => (
              <div key={label}>
                <Icon aria-hidden="true" />
                <strong>{number.format(value)}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <div className="seo-directory-columns">
            <div className="seo-directory-stack">
              <AdminPanel
                title="Directorio de fuentes locales"
                icon={<PiFolder />}
                action={
                  canEdit && (
                    <button
                      className="adm-button"
                      onClick={() => setEditor({ kind: "directory" })}
                    >
                      Nueva fuente
                    </button>
                  )
                }
              >
                <AdminTable
                  headings={[
                    "Directorio",
                    "Tipo",
                    "Clientes",
                    "Estado",
                    "NAP",
                    "Acción",
                  ]}
                  empty="No hay fuentes para esta selección."
                  rows={directories
                    .slice(0, expanded ? undefined : 10)
                    .map(({ directory, clients, nap }) => [
                      <a href={directory.url} target="_blank" rel="noreferrer">
                        {directory.name}
                      </a>,
                      directory.type
                        ? directoryTypes[directory.type]
                        : "Sin clasificar",
                      number.format(clients),
                      <span
                        className="seo-directory-chip"
                        data-active={directory.active}
                      >
                        {directory.active ? "Activa" : "Inactiva"}
                      </span>,
                      nap === null ? "—" : `${nap}%`,
                      canEdit ? (
                        <button
                          className="adm-button"
                          onClick={() =>
                            setEditor({ kind: "directory", record: directory })
                          }
                          aria-label={`Editar fuente ${directory.name}`}
                        >
                          Editar
                        </button>
                      ) : (
                        "—"
                      ),
                    ])}
                />
                {directories.length > 10 && (
                  <button
                    className="adm-button"
                    onClick={() => setExpanded(!expanded)}
                  >
                    {expanded
                      ? "Mostrar menos fuentes"
                      : `Ver las ${directories.length} fuentes`}
                  </button>
                )}
              </AdminPanel>
              <div className="seo-directory-pair">
                <AdminPanel
                  title="NAP / GBP / Redes / Sitio web"
                  icon={<PiGlobe />}
                >
                  <Meter
                    title="Nombre, dirección y teléfono completos"
                    value={businessScope.filter(({ nap }) => nap).length}
                    total={businessScope.length}
                  />
                  <Meter
                    title="Google Business Profile registrado"
                    value={businessScope.filter(({ gbp }) => gbp).length}
                    total={businessScope.length}
                  />
                  <Meter
                    title="Redes sociales registradas"
                    value={businessScope.filter(({ social }) => social).length}
                    total={businessScope.length}
                  />
                  <Meter
                    title="Sitio web registrado"
                    value={
                      businessScope.filter(({ website }) => website).length
                    }
                    total={businessScope.length}
                  />
                  {canManageLocal && (
                    <a href={seoLink("profile")}>Gestionar NAP y perfiles</a>
                  )}
                </AdminPanel>
                <AdminPanel
                  title="Citaciones y consistencia"
                  icon={<PiDatabase />}
                >
                  <Meter
                    title="NAP consistente en citaciones publicadas"
                    value={
                      publishedCitations.filter(({ matchesNap }) => matchesNap)
                        .length
                    }
                    total={publishedCitations.length}
                  />
                  <Meter
                    title="Citaciones publicadas"
                    value={publishedCitations.length}
                    total={citations.length}
                  />
                  <Meter
                    title="Citaciones enviadas o sin ficha"
                    value={citations.length - publishedCitations.length}
                    total={citations.length}
                  />
                  <p className="seo-directory-note">
                    Compara las observaciones registradas con el NAP de cada
                    negocio.
                  </p>
                  {canManageLocal && (
                    <a href={seoLink("observations")}>Gestionar citaciones</a>
                  )}
                </AdminPanel>
              </div>
              <AdminPanel
                title="Local Pack y cuadrícula de búsqueda"
                icon={<PiMapPin />}
              >
                <SeoObservations
                  observations={observations}
                  companyName={(id) => companies.get(id)?.name}
                  mapLink={
                    canManageLocal ? (id) => seoLink("grid", id) : undefined
                  }
                />
              </AdminPanel>
            </div>
            <div className="seo-directory-stack">
              <AdminPanel
                title="Carga final de contenidos"
                icon={<PiUploadSimple />}
              >
                <p className="seo-directory-callout">
                  El cliente prepara el contenido por separado. Registra aquí la
                  versión final y confirma su publicación manual con fecha y
                  evidencia.
                </p>
                <div className="seo-directory-types">
                  {Object.entries(contentTypes).map(([id, label]) => (
                    <button
                      type="button"
                      key={id}
                      aria-pressed={type === id}
                      onClick={() => setType(type === id ? "" : id)}
                    >
                      <strong>
                        {number.format(
                          availableContent.filter(
                            (record) => record.type === id,
                          ).length,
                        )}
                      </strong>
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
                {canEdit && (
                  <button
                    className="adm-button seo-directory-primary"
                    onClick={() => setEditor({ kind: "content" })}
                  >
                    Registrar contenido final
                  </button>
                )}
              </AdminPanel>
              <AdminPanel title="Carga reciente" icon={<PiFileText />}>
                <AdminTable
                  headings={["Contenido / cliente", "Tipo", "Estado"]}
                  empty="No hay contenido registrado para los filtros aplicados."
                  rows={content.slice(0, 10).map((record) => [
                    <div>
                      <strong>{record.title || record.author}</strong>
                      <small>
                        {companies.get(record.professionalId)?.name} ·{" "}
                        {labelDate(record.updatedAt)}
                      </small>
                    </div>,
                    contentTypes[record.type],
                    <div>
                      {contentStatuses[record.status]}
                      {canEdit && (
                        <small>
                          <button
                            className="adm-button"
                            onClick={() => void editContent(record.id)}
                          >
                            Editar contenido
                          </button>
                        </small>
                      )}
                    </div>,
                  ])}
                />
              </AdminPanel>
              <AdminPanel
                title="Posicionamiento y reportes"
                icon={<PiChartBar />}
              >
                <div className="seo-directory-actions">
                  {canManageLocal && (
                    <>
                      <a className="adm-button" href={seoLink("keywords")}>
                        Palabras clave
                      </a>
                      <a className="adm-button" href={seoLink("directories")}>
                        Fichas por contratista
                      </a>
                      <a className="adm-button" href={seoLink("audit")}>
                        Auditorías SEO
                      </a>
                    </>
                  )}
                  <button
                    className="adm-button"
                    onClick={() => void report("pdf")}
                  >
                    Descargar PDF
                  </button>
                  <button
                    className="adm-button"
                    onClick={() => void report("xlsx")}
                  >
                    Descargar Excel
                  </button>
                </div>
                <ul className="seo-directory-keywords">
                  {newest(keywords)
                    .slice(0, 5)
                    .map((record) => (
                      <li key={record.professionalId + ":" + record.keyword}>
                        {record.keyword}
                        <small>
                          {companies.get(record.professionalId)?.name}
                        </small>
                      </li>
                    ))}
                </ul>
              </AdminPanel>
              <AdminPanel
                title="Backlinks"
                icon={<PiLink />}
                action={
                  canEdit && (
                    <button
                      className="adm-button"
                      onClick={() => setEditor({ kind: "backlink" })}
                    >
                      Nuevo backlink
                    </button>
                  )
                }
              >
                <AdminTable
                  headings={["Origen / cliente", "Estado", "Acción"]}
                  empty="No hay backlinks registrados para esta selección."
                  rows={backlinks.slice(0, 10).map((record) => [
                    <div>
                      <a
                        href={record.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {new URL(record.sourceUrl).hostname}
                      </a>
                      <small>
                        {companies.get(record.professionalId)?.name}
                      </small>
                    </div>,
                    record.active ? (
                      <span className="seo-directory-chip" data-active="true">
                        <PiCheckCircle /> Activo
                      </span>
                    ) : (
                      "Inactivo"
                    ),
                    canEdit ? (
                      <button
                        className="adm-button"
                        onClick={() => setEditor({ kind: "backlink", record })}
                      >
                        Editar backlink
                      </button>
                    ) : (
                      "—"
                    ),
                  ])}
                />
              </AdminPanel>
            </div>
          </div>
          {editor && (
            <DirectoryEditor
              editor={editor}
              companies={data.companies}
              close={() => setEditor(undefined)}
              saved={() => {
                setEditor(undefined);
                setError("");
                setNotice("Registro guardado.");
                setRevision(revision + 1);
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
