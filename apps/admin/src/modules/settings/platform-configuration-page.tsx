import { useState, type FormEvent, type ReactNode } from "react";
import {
  PiArrowRight,
  PiBell,
  PiChartBar,
  PiCheckCircle,
  PiClock,
  PiDownload,
  PiGear,
  PiGlobe,
  PiHeadset,
  PiStack,
  PiPlug,
  PiShieldCheck,
  PiSlidersHorizontal,
  PiUsers,
  PiWallet,
} from "react-icons/pi";
import {
  adminAccents,
  adminTimeZones,
  defaultPlatformConfiguration,
  notificationRules,
  type PlatformConfiguration,
} from "@/domain/platform-configuration";
import { normalize } from "@/domain/types";
import { csvCell, download } from "@/modules/local-seo/export";
import { AdminPanel, AdminTable, linkTo } from "../operations/admin-components";
import { useAdminOperations } from "../operations/admin-provider";
import "./platform-configuration.css";

const links = [
  {
    title: "Catálogo y cobertura",
    icon: PiStack,
    items: [
      ["Categorías, oficios y servicios", "catalog"],
      ["Zonas, ciudades y códigos ZIP", "coverage"],
    ],
  },
  {
    title: "SEO local / GBP",
    icon: PiGlobe,
    items: [
      ["Directorios, citas y contenidos", "seo"],
      ["NAP, fichas GBP y posición local", "local-seo"],
    ],
  },
  {
    title: "Leads, tickets y notificaciones",
    icon: PiHeadset,
    items: [
      ["Distribución y asignación de leads", "leads"],
      ["Atención y plazos de soporte", "support"],
      ["Reglas de notificación del panel", "notifications"],
    ],
  },
  {
    title: "Planes, facturación y pagos",
    icon: PiWallet,
    items: [
      ["Planes y suscripciones", "plans"],
      ["Ciclos, facturas e impuestos SaaS", "saas"],
      ["Campañas y publicidad", "advertising"],
    ],
  },
  {
    title: "Integraciones y API",
    icon: PiPlug,
    items: [
      ["Inventario y estado de proveedores", "integrations"],
      ["Verificación de las credenciales del negocio", "verifications"],
    ],
  },
  {
    title: "Seguridad y cumplimiento",
    icon: PiShieldCheck,
    items: [
      ["Autenticación y sesiones", "account"],
      ["Accesos, alertas y respaldos", "activity"],
      ["Roles y privilegios", "roles"],
    ],
  },
  {
    title: "Auditoría y operaciones",
    icon: PiChartBar,
    items: [
      ["Historial de cambios de configuración", "history"],
      ["Actividad administrativa y seguridad", "activity"],
      ["Indicadores del ecosistema", "overview"],
      ["Aviso de mantenimiento", "maintenance"],
    ],
  },
] as const;
const sections = [
  "Resumen",
  "General",
  "Reglas",
  "Notificaciones",
  "Operaciones",
  "Historial",
] as const;
type Section = (typeof sections)[number];
const optionItems = (map: Record<string, string>) =>
  Object.entries(map).map(([key, value]) => (
    <option key={key} value={key}>
      {value}
    </option>
  ));

export function PlatformConfigurationPage({
  area,
  vip,
  tooling,
  moduleCount,
}: {
  area: ReactNode;
  vip: ReactNode;
  tooling: ReactNode;
  moduleCount: number;
}) {
  const { data, error: loadError, refresh, mutate } = useAdminOperations();
  const [tab, setTab] = useState<Section>("Resumen");
  const [query, setQuery] = useState("");
  const [historyQuery, setHistoryQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{
    value: PlatformConfiguration;
    revision: string | null;
  }>();
  const summary = data?.configurationSummary;
  const current = data?.configuration ?? defaultPlatformConfiguration;
  const revisions = data?.configurationHistory ?? [];
  const latest = revisions.find((row) => !row.sample)?.id ?? null;
  const form = draft?.value ?? current;

  function patch(change: Partial<PlatformConfiguration>) {
    setNotice("");
    setDraft({
      value: { ...form, ...change },
      revision: draft ? draft.revision : latest,
    });
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setFailure("");
    setNotice("");
    try {
      await mutate({
        action: "configure-platform",
        configuration: form,
        revision: draft.revision,
      });
      setDraft(undefined);
      setNotice("Configuración guardada.");
    } catch (error) {
      setFailure((error as Error).message);
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  function switchTo(value: Section) {
    setTab(value);
    setNotice("");
  }
  const saveButtons = (
    <div className="cfg-actions">
      <button className="adm-button primary" disabled={!draft || busy}>
        Guardar cambios
      </button>
      <button
        type="button"
        className="adm-button"
        disabled={!draft || busy}
        onClick={() => {
          setDraft(undefined);
          setFailure("");
          setNotice("");
        }}
      >
        Descartar cambios
      </button>
    </div>
  );
  if (!summary)
    return (
      <AdminPanel title="Configuración" icon={<PiGear />}>
        {loadError ? (
          <p role="alert">
            {loadError}{" "}
            <button className="adm-button" onClick={() => void refresh()}>
              Reintentar
            </button>
          </p>
        ) : (
          <p role="status">Consultando configuración…</p>
        )}
      </AdminPanel>
    );

  const visible = links.filter(({ title, items }) =>
    normalize([title, ...items.map(([label]) => label)].join(" ")).includes(
      normalize(query),
    ),
  );
  const historyRows = revisions.filter((entry) =>
    normalize([entry.actor, ...entry.changes].join(" ")).includes(
      normalize(historyQuery),
    ),
  );
  const dateLabel = (at: string) =>
    new Date(at).toLocaleString(current.language === "es" ? "es-US" : "en-US", {
      timeZone: current.timeZone,
      dateStyle: "short",
      timeStyle: "short",
    });
  const rows = historyRows.map((entry) => [
    dateLabel(entry.at),
    entry.actor,
    entry.changes.join(" · "),
    entry.sample ? "Muestra ficticia" : "Registrado",
  ]);
  const enabledRules = Object.values(current.notifications).filter(
    Boolean,
  ).length;
  const stats = [
    [PiStack, "Módulos del panel", moduleCount, "blue"],
    [
      PiSlidersHorizontal,
      "Parámetros administrables",
      Object.keys(current).length + Object.keys(current.notifications).length,
      "green",
    ],
    [PiUsers, "Roles y perfiles", summary.roles.length, "purple"],
    [
      PiPlug,
      data?.sampleWorkspace
        ? "Integraciones habilitadas · incluye muestras"
        : "Integraciones habilitadas",
      summary.integrations,
      "amber",
    ],
    [PiBell, "Notificaciones activas", enabledRules, "red"],
    [PiCheckCircle, "Estado de configuración", "Disponible", "green"],
  ] as const;
  function routeLink(label: string, target: string) {
    if (
      target === "notifications" ||
      target === "history" ||
      target === "maintenance"
    ) {
      const to =
        target === "notifications"
          ? "Notificaciones"
          : target === "history"
            ? "Historial"
            : "Operaciones";
      return (
        <button key={label} className="cfg-link" onClick={() => switchTo(to)}>
          <span>{label}</span>
          <PiArrowRight aria-hidden="true" />
        </button>
      );
    }
    return (
      <a
        key={label}
        className="cfg-link"
        href={
          target === "account"
            ? linkTo("activity", { view: "account" })
            : target === "support"
              ? linkTo("support", { view: "policy" })
              : linkTo(target)
        }
      >
        <span>{label}</span>
        <PiArrowRight aria-hidden="true" />
      </a>
    );
  }
  return (
    <div className="cfg-dashboard">
      <header className="cfg-heading">
        <div>
          <h1>
            <PiGear /> Configuración
          </h1>
          <p>
            Gestiona las preferencias del panel y accede a las reglas de
            operación del ecosistema.
          </p>
        </div>
        <button
          className="adm-button primary"
          onClick={() => switchTo("General")}
        >
          Editar configuración
        </button>
      </header>
      {loadError && (
        <div role="alert" className="cfg-note error">
          {loadError}
        </div>
      )}
      {failure && (
        <div role="alert" className="cfg-note error">
          {failure}
        </div>
      )}
      {notice && (
        <div role="status" className="cfg-note">
          {notice}
        </div>
      )}
      <div className="cfg-kpis">
        {stats.map(([Icon, title, value, tone]) => (
          <div key={title} data-tone={tone}>
            <Icon aria-hidden="true" />
            <span>{title}</span>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <nav className="cfg-tabs" aria-label="Secciones de configuración">
        {sections.map((name) => (
          <button
            key={name}
            aria-pressed={tab === name}
            onClick={() => switchTo(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      {tab === "Resumen" && (
        <>
          <label className="cfg-search">
            Buscar configuración
            <input
              type="search"
              placeholder="Módulo, regla o parámetro"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="cfg-grid">
            {!query && (
              <>
                <AdminPanel title="Configuración general" icon={<PiGear />}>
                  <dl className="cfg-facts">
                    <div>
                      <dt>Ecosistema</dt>
                      <dd>{current.name}</dd>
                    </div>
                    <div>
                      <dt>Idioma inicial</dt>
                      <dd>
                        {current.language === "es" ? "Español" : "English"}
                      </dd>
                    </div>
                    <div>
                      <dt>Zona horaria del historial</dt>
                      <dd>{adminTimeZones[current.timeZone]}</dd>
                    </div>
                    <div>
                      <dt>Apariencia</dt>
                      <dd>{adminAccents[current.accent]}</dd>
                    </div>
                  </dl>
                  <button
                    className="cfg-link"
                    onClick={() => switchTo("General")}
                  >
                    <span>Editar datos del ecosistema</span>
                    <PiArrowRight aria-hidden="true" />
                  </button>
                </AdminPanel>
                <AdminPanel
                  title="Usuarios, roles y permisos"
                  icon={<PiUsers />}
                >
                  <AdminTable
                    headings={["Rol", "Cuentas", "Alcance"]}
                    rows={summary.roles.map((row) => [
                      row.name + (row.sample ? " · Ficticio" : ""),
                      row.accounts,
                      row.scope,
                    ])}
                    empty="No hay roles configurados."
                  />
                  {routeLink("Gestionar roles y permisos", "roles")}
                </AdminPanel>
              </>
            )}
            {visible.map(({ title, icon: Icon, items }) => (
              <AdminPanel key={title} title={title} icon={<Icon />}>
                {items.map(([label, target]) => routeLink(label, target))}
              </AdminPanel>
            ))}
          </div>
          {query &&
            !visible.length &&
            !normalize(
              "Configuración general marca moneda idioma zona horaria preferencias",
            ).includes(normalize(query)) && (
              <p>No hay módulos para esta búsqueda.</p>
            )}
          {query &&
            normalize(
              "Configuración general marca moneda idioma zona horaria preferencias",
            ).includes(normalize(query)) && (
              <button
                className="adm-button"
                onClick={() => switchTo("General")}
              >
                Abrir configuración general
              </button>
            )}
        </>
      )}
      {tab === "General" && (
        <AdminPanel title="Datos y apariencia del panel" icon={<PiGear />}>
          <form className="cfg-form" onSubmit={save}>
            <label>
              Nombre del ecosistema
              <input
                value={form.name}
                required
                minLength={2}
                maxLength={55}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              Idioma inicial del panel
              <select
                value={form.language}
                onChange={(e) =>
                  patch({
                    language: e.target
                      .value as PlatformConfiguration["language"],
                  })
                }
              >
                {optionItems({ es: "Español", en: "English" })}
              </select>
            </label>
            <label>
              Zona horaria del historial
              <select
                value={form.timeZone}
                onChange={(e) =>
                  patch({
                    timeZone: e.target
                      .value as PlatformConfiguration["timeZone"],
                  })
                }
              >
                {optionItems(adminTimeZones)}
              </select>
            </label>
            <label>
              Color de cabecera
              <select
                value={form.accent}
                onChange={(e) =>
                  patch({
                    accent: e.target.value as PlatformConfiguration["accent"],
                  })
                }
              >
                {optionItems(adminAccents)}
              </select>
            </label>
            <dl className="cfg-facts cfg-wide">
              <div>
                <dt>Origen público del despliegue</dt>
                <dd>{summary.origin}</dd>
              </div>
              <div>
                <dt>Moneda operativa</dt>
                <dd>USD</dd>
              </div>
            </dl>
            {area}
            {saveButtons}
          </form>
        </AdminPanel>
      )}
      {tab === "Reglas" && (
        <>
          {vip}
          <AdminPanel title="Reglas por módulo" icon={<PiSlidersHorizontal />}>
            {routeLink("Asignación de leads", "leads")}
            {routeLink("SLA de soporte", "support")}
            {routeLink("Cobertura territorial", "coverage")}
            {routeLink("Facturación e impuestos", "saas")}
          </AdminPanel>
        </>
      )}
      {tab === "Notificaciones" && (
        <AdminPanel title="Notificaciones administrativas" icon={<PiBell />}>
          <form className="cfg-form" onSubmit={save}>
            <p className="cfg-wide">
              Elige qué avisos aparecen en la campana del Superadministrador.
            </p>
            {(
              Object.entries(notificationRules) as [
                keyof typeof notificationRules,
                string,
              ][]
            ).map(([key, name]) => (
              <label key={key} className="cfg-wide cfg-checkbox">
                <input
                  type="checkbox"
                  checked={form.notifications[key]}
                  onChange={(e) =>
                    patch({
                      notifications: {
                        ...form.notifications,
                        [key]: e.target.checked,
                      },
                    })
                  }
                />
                {name}
              </label>
            ))}
            {saveButtons}
          </form>
        </AdminPanel>
      )}
      {tab === "Operaciones" && (
        <>
          <AdminPanel title="Entorno y mantenimiento" icon={<PiGear />}>
            <form className="cfg-form" onSubmit={save}>
              <p className="cfg-wide">
                Entorno de{" "}
                {summary.environment === "production"
                  ? "producción"
                  : "desarrollo"}
                . El aviso se muestra al equipo de superadministración.
              </p>
              <label className="cfg-wide">
                Aviso de mantenimiento
                <textarea
                  rows={3}
                  maxLength={300}
                  value={form.maintenance}
                  placeholder="Deja vacío para retirar el aviso"
                  onChange={(e) => patch({ maintenance: e.target.value })}
                />
              </label>
              {saveButtons}
            </form>
          </AdminPanel>
          {tooling}
        </>
      )}
      {tab === "Historial" && (
        <AdminPanel
          title="Historial de cambios"
          icon={<PiClock />}
          action={
            <button
              className="adm-button"
              disabled={!rows.length}
              onClick={() =>
                download(
                  "homeconnect-configuracion.csv",
                  "\uFEFF" +
                    [["Fecha", "Responsable", "Cambios", "Origen"], ...rows]
                      .map((row) => row.map(csvCell).join(","))
                      .join("\r\n"),
                  "text/csv;charset=utf-8",
                )
              }
            >
              <PiDownload /> Exportar CSV
            </button>
          }
        >
          <label className="cfg-search">
            Buscar cambios
            <input
              type="search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Responsable o parámetro"
            />
          </label>
          <AdminTable
            headings={["Fecha", "Responsable", "Cambios", "Origen"]}
            rows={rows}
            empty="No hay cambios para estos filtros."
          />
        </AdminPanel>
      )}
    </div>
  );
}
