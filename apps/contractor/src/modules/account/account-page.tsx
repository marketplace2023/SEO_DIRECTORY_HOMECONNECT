import { useEffect, useState, type ReactNode } from "react";
import {
  PiBell,
  PiBuildings,
  PiCreditCard,
  PiDesktop,
  PiDownload,
  PiGear,
  PiLink,
  PiShieldCheck,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { readFileData } from "@/components/ecosystem/attachments-panel";
import { copy } from "@/components/ecosystem/primitives";
import {
  contractorNoticeKeys,
  defaultContractorPreferences,
  type CompanySettings,
  type ContractorIntegrations,
  type ContractorPreferences,
} from "@/domain/contractor-settings";
import { allows, type TeamModule } from "@/domain/contractor-team";
import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { downloadDocument } from "@/lib/contractor-documents";
import { contractorModules } from "../../app/routes";
import {
  AccountSecurity,
  settingsEndpoint,
  type SecurityInfo,
} from "@/components/ecosystem/account-security";
import "../projects/projects-page.css";
import "./account-page.css";

type Section =
  | "company"
  | "preferences"
  | "notices"
  | "security"
  | "billing"
  | "integrations";
type Settings = {
  preferences: ContractorPreferences;
  company?: CompanySettings;
  canEditCompany: boolean;
  integrations: ContractorIntegrations;
  security: SecurityInfo;
};
const base = "#/workspace/contractor/";
const themeNames = {
  light: { es: "Claro", en: "Light" },
  dark: { es: "Oscuro", en: "Dark" },
  system: { es: "Automático", en: "System" },
};
const timeZones = [
  ["America/New_York", "Nueva York / Atlanta"],
  ["America/Chicago", "Chicago"],
  ["America/Denver", "Denver"],
  ["America/Phoenix", "Phoenix"],
  ["America/Los_Angeles", "Los Ángeles"],
  ["America/Anchorage", "Anchorage"],
  ["Pacific/Honolulu", "Honolulu"],
  ["America/Caracas", "Caracas"],
  ["America/Mexico_City", "Ciudad de México"],
  ["UTC", "UTC"],
];
function Panel({
  title,
  icon,
  children,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="cp-panel">
      <h2>
        {icon}
        {title}
      </h2>
      <div className="cp-pad cp-flow">{children}</div>
    </section>
  );
}
export function AccountPage({ language }: { language: Language }) {
  const { user, refresh, logout } = useAuth();
  const { state } = useStore();
  const person = state.professionals.find(
    (item) => item.id === user?.professionalId,
  );
  const t = copy(language);
  const [settings, setSettings] = useState<Settings>();
  const [section, setSection] = useState<Section>(
    allows(user, "profile") ? "company" : "preferences",
  );
  const [preferences, setPreferences] = useState(defaultContractorPreferences);
  const [company, setCompany] = useState<CompanySettings>();
  const [coverage, setCoverage] = useState("");
  const [upload, setUpload] = useState<{ id: string; name: string }>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void apiRequest<Settings>(settingsEndpoint)
      .then((data) => {
        if (!active) return;
        setSettings(data);
        setPreferences(data.preferences);
        setCompany(data.company);
        setCoverage(data.company?.coverage.join(", ") ?? "");
      })
      .catch((cause: Error) => {
        if (active) setError(cause.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload, user?.id]);
  const companyDraft = company && {
    ...company,
    coverage: coverage
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  };
  const companyChanged = Boolean(
    settings?.canEditCompany &&
    companyDraft &&
    JSON.stringify(companyDraft) !== JSON.stringify(settings.company),
  );
  const changed =
    companyChanged ||
    Boolean(
      settings &&
      JSON.stringify(preferences) !== JSON.stringify(settings.preferences),
    );
  const logo =
    person?.portfolio.find((item) => item.id === company?.photoId)?.image ||
    person?.img;
  const sections: [Section, string, ReactNode][] = [
    ["company", t("Datos de empresa", "Company details"), <PiBuildings />],
    [
      "preferences",
      t("Preferencias del panel", "Dashboard preferences"),
      <PiDesktop />,
    ],
    ["notices", t("Notificaciones", "Notifications"), <PiBell />],
    ["security", t("Seguridad", "Security"), <PiShieldCheck />],
    ["billing", t("Facturación", "Billing"), <PiCreditCard />],
    ["integrations", t("Integraciones", "Integrations"), <PiLink />],
  ];
  const moduleName = (id: string) =>
    contractorModules.find((module) => module.key === id)?.[language] || id;
  const canOpen = (id: TeamModule) => allows(user, id);
  const noticeNames: Record<(typeof contractorNoticeKeys)[number], string> = {
    leads: t("Nuevas solicitudes", "New requests"),
    visits: t(
      "Visitas y actividades programadas",
      "Scheduled visits and activities",
    ),
    projects: t("Avances de proyectos", "Project progress"),
    billing: t("Facturas y vencimientos", "Invoices and due dates"),
    credentials: t(
      "Vencimientos de licencias y seguros",
      "License and insurance expirations",
    ),
    messages: t("Mensajes de clientes", "Customer messages"),
  };
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function save() {
    if (!settings || !changed) return;
    void run(async () => {
      await apiRequest(settingsEndpoint, {
        action: "save",
        preferences,
        ...(companyChanged ? { company: companyDraft } : {}),
      });
      setSettings({
        ...settings,
        preferences,
        company: companyChanged ? companyDraft : settings.company,
      });
      setCompany(companyDraft);
      setNotice(t("Configuración guardada.", "Settings saved."));
      await refresh();
    });
  }
  function reset() {
    if (!settings) return;
    setPreferences(settings.preferences);
    setCompany(settings.company);
    setCoverage(settings.company?.coverage.join(", ") ?? "");
    setError("");
    setNotice(
      t(
        "Se restauró la última configuración guardada.",
        "Restored the last saved settings.",
      ),
    );
  }
  function exportSettings() {
    if (!settings) return;
    downloadDocument(
      new Blob(
        [
          JSON.stringify(
            {
              preferences: settings.preferences,
              ...(settings.company ? { company: settings.company } : {}),
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
      "home-connect-configuracion.json",
    );
  }
  function uploadLogo(file?: File) {
    if (!file || !company || !user?.professionalId) return;
    void run(async () => {
      if (!file.size || file.size > 5 * 1024 * 1024)
        throw Error(
          t(
            "Selecciona una imagen de hasta 5 MB.",
            "Choose an image up to 5 MB.",
          ),
        );
      const result = await apiRequest<{ id: string }>("/api/files", {
        name: file.name.slice(0, 120),
        data: await readFileData(file),
        purpose: "portfolio",
        targetId: user.professionalId,
        publicConsent: true,
        portfolioKind: "photo",
      });
      setUpload({ id: result.id, name: file.name });
      setCompany({ ...company, photoId: result.id });
      setNotice(
        t(
          "Imagen subida a la galería. Guarda los cambios para usarla como logotipo.",
          "Image uploaded to the gallery. Save changes to use it as the logo.",
        ),
      );
    });
  }
  const connected = t("Conectado", "Connected");
  const pending = t("Sin configurar", "Not configured");
  const metrics = [
    [
      PiBuildings,
      t("Ficha de empresa", "Company profile"),
      company?.name || user?.name || "—",
    ],
    [
      PiBell,
      t("Alertas en la app", "In-app alerts"),
      preferences.inApp
        ? contractorNoticeKeys.filter((key) => preferences.notices[key]).length
        : 0,
    ],
    [
      PiShieldCheck,
      t("Autenticación multifactor", "Multifactor authentication"),
      user?.mfaEnabled ? t("Activa", "On") : t("Desactivada", "Off"),
    ],
    [
      PiCreditCard,
      t("Opciones de cobro", "Payment options"),
      Number(settings?.integrations.stripe ?? false) +
        Number(settings?.integrations.externalPayment ?? false),
    ],
    [
      PiLink,
      t("Conexiones activas", "Active connections"),
      Number(settings?.integrations.google ?? false) +
        Number(settings?.integrations.smtp ?? false) +
        Number(settings?.integrations.whatsapp ?? false),
    ],
  ] as const;
  const field = (
    key:
      | "name"
      | "legalName"
      | "email"
      | "phone"
      | "billingEmail"
      | "fiscalAddress",
    label: string,
    type = "text",
  ) => (
    <label>
      {label}
      <input
        name={key}
        type={type}
        maxLength={
          key === "fiscalAddress"
            ? 240
            : key === "phone"
              ? 32
              : type === "email"
                ? 254
                : 120
        }
        value={company?.[key] ?? ""}
        onChange={(event) =>
          company && setCompany({ ...company, [key]: event.target.value })
        }
        required={key === "name"}
      />
    </label>
  );
  return (
    <section className="cp-page settings-page">
      <header className="cp-title">
        <PiGear aria-hidden="true" />
        <h1>{t("Configuración", "Settings")}</h1>
      </header>
      <p>
        {t(
          "Administra los datos de tu negocio, tus preferencias de trabajo y la seguridad de tu cuenta.",
          "Manage your business information, workspace preferences and account security.",
        )}
      </p>
      <div className="cp-metrics settings-metrics">
        {metrics.map(([Icon, label, value]) => (
          <div key={label}>
            <Icon aria-hidden="true" />
            <span>
              <strong>{settings ? value : "—"}</strong>
              {label}
            </span>
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" className="settings-note">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="settings-note">
          {notice}
        </p>
      )}
      {loading && (
        <p role="status">{t("Cargando configuración…", "Loading settings…")}</p>
      )}
      {!loading && !settings && (
        <button className="cp-button" onClick={() => setReload(reload + 1)}>
          {t("Reintentar", "Retry")}
        </button>
      )}
      {settings && (
        <>
          <div className="cp-actions">
            {sections
              .filter(([value]) => value !== "company" || company)
              .map(([value, label, icon]) => (
                <button
                  className="cp-button"
                  key={value}
                  type="button"
                  aria-pressed={section === value}
                  onClick={() => {
                    setSection(value);
                    setPreview(false);
                  }}
                >
                  {icon}
                  {label}
                </button>
              ))}
          </div>
          <div className="settings-layout">
            <div className="cp-flow">
              {section === "company" && company && (
                <Panel
                  title={t("Datos de la empresa", "Company details")}
                  icon={<PiBuildings aria-hidden="true" />}
                >
                  <fieldset
                    className="settings-fields"
                    disabled={!settings.canEditCompany || busy}
                  >
                    <div className="settings-brand settings-wide">
                      {logo && <img src={logo} alt="" />}
                      <div>
                        <strong>
                          {t(
                            "Logotipo de la ficha pública",
                            "Public listing logo",
                          )}
                        </strong>
                        <label>
                          {t("Imagen de la galería", "Gallery image")}
                          <select
                            value={company.photoId}
                            onChange={(event) =>
                              setCompany({
                                ...company,
                                photoId: event.target.value,
                              })
                            }
                          >
                            <option value="">
                              {t("Imagen predeterminada", "Default image")}
                            </option>
                            {person?.portfolio.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.title[language]}
                              </option>
                            ))}
                            {upload &&
                              !person?.portfolio.some(
                                (item) => item.id === upload.id,
                              ) && (
                                <option value={upload.id}>{upload.name}</option>
                              )}
                          </select>
                        </label>
                        {settings.canEditCompany && (
                          <label>
                            {t(
                              "Subir imagen pública a la galería",
                              "Upload a public gallery image",
                            )}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={(event) => {
                                uploadLogo(event.target.files?.[0]);
                                event.target.value = "";
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                    {field("name", t("Nombre comercial", "Business name"))}
                    {field(
                      "legalName",
                      t("Razón social privada", "Private legal name"),
                    )}
                    {field(
                      "email",
                      t("Correo público de contacto", "Public contact email"),
                      "email",
                    )}
                    {field("phone", t("Teléfono público", "Public phone"))}
                    {field(
                      "fiscalAddress",
                      t("Dirección fiscal privada", "Private tax address"),
                    )}
                    {field(
                      "billingEmail",
                      t(
                        "Correo de facturación privado",
                        "Private billing email",
                      ),
                      "email",
                    )}
                    <label className="settings-wide">
                      {t(
                        "Cobertura de servicio (separada por comas)",
                        "Service areas (comma-separated)",
                      )}
                      <input
                        value={coverage}
                        onChange={(event) => setCoverage(event.target.value)}
                      />
                    </label>
                  </fieldset>
                  {!settings.canEditCompany && (
                    <p>
                      {t(
                        "Confirma tu correo y revisa los permisos de edición del perfil.",
                        "Confirm your email and check your profile editing permissions.",
                      )}
                    </p>
                  )}
                </Panel>
              )}
              {(section === "company" || section === "preferences") && (
                <Panel
                  title={t("Preferencias del panel", "Dashboard preferences")}
                  icon={<PiDesktop aria-hidden="true" />}
                >
                  <div className="settings-fields">
                    <label>
                      {t("Idioma del panel", "Dashboard language")}
                      <select
                        value={preferences.language}
                        onChange={(event) =>
                          setPreferences({
                            ...preferences,
                            language: event.target.value as Language,
                          })
                        }
                      >
                        <option value="es">Español</option>
                        <option value="en">English</option>
                      </select>
                    </label>
                    <label>
                      {t("Zona horaria", "Time zone")}
                      <select
                        value={preferences.timeZone}
                        onChange={(event) =>
                          setPreferences({
                            ...preferences,
                            timeZone: event.target.value,
                          })
                        }
                      >
                        {!timeZones.some(
                          ([key]) => key === preferences.timeZone,
                        ) && (
                          <option value={preferences.timeZone}>
                            {preferences.timeZone}
                          </option>
                        )}
                        {timeZones.map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {t("Vista predeterminada", "Default view")}
                      <select
                        value={preferences.startPage}
                        onChange={(event) =>
                          setPreferences({
                            ...preferences,
                            startPage: event.target.value as TeamModule,
                          })
                        }
                      >
                        {!canOpen(preferences.startPage) && (
                          <option value={preferences.startPage} disabled>
                            {moduleName(preferences.startPage)}
                          </option>
                        )}
                        {contractorModules
                          .filter((module) => canOpen(module.key as TeamModule))
                          .map((module) => (
                            <option key={module.key} value={module.key}>
                              {module[language]}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      {t("Tema del panel", "Dashboard theme")}
                      <select
                        value={preferences.theme}
                        onChange={(event) =>
                          setPreferences({
                            ...preferences,
                            theme: event.target
                              .value as ContractorPreferences["theme"],
                          })
                        }
                      >
                        {Object.entries(themeNames).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label[language]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div>
                      <strong>
                        {t("Moneda de facturación", "Billing currency")}
                      </strong>
                      <p>USD · {t("Dólar estadounidense", "US dollar")}</p>
                    </div>
                    <label className="cp-check">
                      <input
                        type="checkbox"
                        checked={preferences.reminders}
                        onChange={(event) =>
                          setPreferences({
                            ...preferences,
                            reminders: event.target.checked,
                          })
                        }
                      />
                      {t(
                        "Recordatorios automáticos de Agenda",
                        "Automatic calendar reminders",
                      )}
                    </label>
                  </div>
                </Panel>
              )}
              {section === "notices" && (
                <Panel
                  title={t(
                    "Notificaciones y alertas",
                    "Notifications and alerts",
                  )}
                  icon={<PiBell aria-hidden="true" />}
                >
                  <label className="cp-check">
                    <input
                      type="checkbox"
                      checked={preferences.inApp}
                      onChange={(event) =>
                        setPreferences({
                          ...preferences,
                          inApp: event.target.checked,
                        })
                      }
                    />
                    {t(
                      "Mostrar notificaciones en el panel",
                      "Show notifications in the dashboard",
                    )}
                  </label>
                  <fieldset className="cp-flow" disabled={!preferences.inApp}>
                    {contractorNoticeKeys.map((key) => (
                      <label key={key} className="cp-check">
                        <input
                          type="checkbox"
                          checked={preferences.notices[key]}
                          onChange={(event) =>
                            setPreferences({
                              ...preferences,
                              notices: {
                                ...preferences.notices,
                                [key]: event.target.checked,
                              },
                            })
                          }
                        />
                        {noticeNames[key]}
                      </label>
                    ))}
                  </fieldset>
                  <p>
                    {t(
                      "Las alertas de actividad se muestran en el panel. El correo se utiliza para los mensajes de cuenta e invitaciones.",
                      "Activity alerts appear in the dashboard. Email is used for account messages and invitations.",
                    )}
                  </p>
                </Panel>
              )}
              {section === "security" && (
                <AccountSecurity
                  initial={settings.security}
                  onChange={(security) =>
                    setSettings(
                      (current) => current && { ...current, security },
                    )
                  }
                  timeZone={settings.preferences.timeZone}
                  language={language}
                />
              )}
              {section === "billing" && (
                <Panel
                  title={t("Pagos y facturación", "Payments and billing")}
                  icon={<PiCreditCard aria-hidden="true" />}
                >
                  <div className="settings-row">
                    <div>
                      <strong>Stripe Checkout</strong>
                      <p>
                        {settings.integrations.stripe
                          ? t(
                              "Disponible para facturas elegibles.",
                              "Available for eligible invoices.",
                            )
                          : t(
                              "Sin cuenta de cobro Stripe configurada para esta empresa.",
                              "No Stripe payment account is configured for this company.",
                            )}
                      </p>
                    </div>
                  </div>
                  <div className="settings-row">
                    <div>
                      <strong>
                        {t(
                          "Pago en el sitio del contratista",
                          "Payment on the contractor’s site",
                        )}
                      </strong>
                      <p>
                        {settings.integrations.externalPayment
                          ? t(
                              "Hay un sitio web guardado en tu perfil público.",
                              "Your public profile has a website.",
                            )
                          : t(
                              "Agrega el sitio web desde Perfil público.",
                              "Add your website from Public profile.",
                            )}
                      </p>
                    </div>
                    {canOpen("profile") && (
                      <a className="cp-button" href={base + "profile"}>
                        {t("Editar sitio web", "Edit website")}
                      </a>
                    )}
                  </div>
                  {canOpen("billing") && (
                    <a className="cp-button" href={base + "billing"}>
                      {t("Abrir Facturación", "Open Billing")}
                    </a>
                  )}
                </Panel>
              )}
              {section === "integrations" && (
                <Panel
                  title={t(
                    "Integraciones y herramientas",
                    "Integrations and tools",
                  )}
                  icon={<PiLink aria-hidden="true" />}
                >
                  {[
                    [
                      "Google Business Profile",
                      settings.integrations.google === null
                        ? t(
                            "Gestionado por la cuenta titular",
                            "Managed by the primary account",
                          )
                        : settings.integrations.google
                          ? connected
                          : pending,
                      !user?.team ? "google" : "",
                      t("Gestionar conexión", "Manage connection"),
                    ],
                    [
                      "WhatsApp Business",
                      settings.integrations.whatsapp
                        ? t(
                            "Número publicado en el perfil",
                            "Number published on the listing",
                          )
                        : pending,
                      canOpen("profile") ? "profile" : "",
                      t("Editar número", "Edit number"),
                    ],
                    [
                      t("Correo SMTP", "SMTP email"),
                      settings.integrations.smtp
                        ? t(
                            "Configurado en el servidor",
                            "Configured on the server",
                          )
                        : pending,
                      "",
                      "",
                    ],
                    [
                      t("Calendario", "Calendar"),
                      t(
                        "Exportación de actividades en formato ICS",
                        "Export activities in ICS format",
                      ),
                      canOpen("agenda") ? "agenda" : "",
                      t("Abrir Agenda", "Open calendar"),
                    ],
                    [
                      t("Archivos de proyecto", "Project files"),
                      t(
                        "Almacenamiento de archivos en HOME CONNECT",
                        "File storage in HOME CONNECT",
                      ),
                      canOpen("projects") ? "projects" : "",
                      t("Abrir Proyectos", "Open Projects"),
                    ],
                  ].map(([name, status, href, label]) => (
                    <div key={name} className="settings-row">
                      <div>
                        <strong>{name}</strong>
                        <p>{status}</p>
                      </div>
                      {href && (
                        <a className="cp-button" href={base + href}>
                          {label}
                        </a>
                      )}
                    </div>
                  ))}
                </Panel>
              )}
            </div>
            <aside className="cp-flow settings-actions">
              <button
                type="button"
                className="cp-button cp-primary"
                disabled={!changed || busy}
                onClick={save}
              >
                {t("Guardar cambios", "Save changes")}
              </button>
              <button
                type="button"
                className="cp-button"
                disabled={!changed || busy}
                onClick={reset}
              >
                {t("Restablecer cambios", "Reset changes")}
              </button>
              <button
                type="button"
                className="cp-button"
                aria-expanded={preview}
                onClick={() => setPreview(!preview)}
              >
                {t("Vista previa", "Preview")}
              </button>
              <button
                type="button"
                className="cp-button"
                onClick={exportSettings}
              >
                <PiDownload aria-hidden="true" />
                {t("Exportar configuración", "Export settings")}
              </button>
              {preview && (
                <div
                  className="settings-preview"
                  data-preview-theme={preferences.theme}
                >
                  {logo && <img src={logo} alt="" />}
                  <strong>{company?.name || user?.name}</strong>
                  <p>
                    {themeNames[preferences.theme][language]} ·{" "}
                    {preferences.language === "es" ? "Español" : "English"}
                  </p>
                  <p>
                    {moduleName(preferences.startPage)} · {preferences.timeZone}
                  </p>
                </div>
              )}
              <hr />
              {canOpen("permissions") && (
                <a className="cp-button" href={base + "permissions"}>
                  {t("Usuarios y permisos", "Users and permissions")}
                </a>
              )}
              <a className="cp-button" href={base + "support"}>
                {t("Ayuda y soporte", "Help and support")}
              </a>
              <button
                type="button"
                className="cp-button"
                onClick={() => void logout()}
              >
                {t("Cerrar mi sesión", "Sign out")}
              </button>
            </aside>
          </div>
        </>
      )}
    </section>
  );
}
