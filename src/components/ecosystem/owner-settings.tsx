import { useEffect, useState } from "react";
import {
  PiGear,
  PiUser,
  PiShieldCheck,
  PiBell,
  PiSlidersHorizontal,
  PiSealCheckFill,
  PiLock,
  PiLaptop,
  PiClock,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { authRequest } from "@/auth/auth-client";
import { AccountClosure } from "@/auth/account-closure";
import type { AuthUser, OwnerSettings } from "@/auth/types";
import type { Language } from "@/domain/types";
import { copy } from "./primitives";
import "./owner-settings.css";
type Security = {
  sessions: { current: boolean; expires: number }[];
  recent: string[];
};
export function OwnerSettingsPage({
  user,
  language,
}: {
  user: AuthUser;
  language: Language;
}) {
  const t = copy(language),
    { refresh } = useAuth(),
    settings = user.settings ?? {},
    notices = settings.notices ?? { message: true, proposal: true };
  const [edit, setEdit] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [security, setSecurity] = useState<Security | null>(null),
    [expanded, setExpanded] = useState(""),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    authRequest<Security>("security")
      .then((s) => {
        if (live) setSecurity(s);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [revision]);
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    timeZone = settings.timeZone || localZone;
  const format = (at: number | string) =>
    new Date(at).toLocaleString(language, {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  async function run(task: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
      setNotice(message);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function save(input: OwnerSettings & { name?: string }) {
    return run(
      async () => {
        await authRequest("owner-settings", input);
        await refresh();
        setEdit(false);
      },
      t("Cambios guardados.", "Changes saved."),
    );
  }
  return (
    <section className="owner-settings">
      <h2>
        <PiGear />
        {t("Perfil y seguridad", "Profile and security")}
      </h2>
      <p>
        {t(
          "Administra tus datos personales, preferencias y accesos a Home Connect.",
          "Manage your personal details, preferences and access to Home Connect.",
        )}
      </p>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            onClick={() => {
              setError("");
              setRevision((v) => v + 1);
            }}
          >
            {t("Actualizar", "Refresh")}
          </button>
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="opref-grid">
        <div>
          <section>
            <h3>
              <PiUser />
              {t("Mi perfil", "My profile")}
            </h3>
            <header className="opref-identity">
              <span>
                {user.name
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((v) => v[0])
                  .join("")}
              </span>
              <div>
                <h4>{user.name}</h4>
                <small>
                  {user.emailVerified ? (
                    <>
                      <PiSealCheckFill />
                      {t("Correo verificado", "Verified email")}
                    </>
                  ) : (
                    t(
                      "Correo pendiente de verificación",
                      "Email awaiting verification",
                    )
                  )}
                </small>
                <p>{t("Propietario", "Homeowner")}</p>
              </div>
            </header>
            {edit ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  void save({
                    name: String(data.get("name")),
                    phone: String(data.get("phone")),
                    area: String(data.get("area")),
                  });
                }}
              >
                {(
                  [
                    ["name", t("Nombre completo", "Full name"), user.name],
                    ["phone", t("Teléfono", "Phone"), settings.phone || ""],
                    [
                      "area",
                      t("Dirección o zona", "Address or area"),
                      settings.area || "",
                    ],
                  ] as const
                ).map(([k, label, value]) => (
                  <label key={k}>
                    {label}
                    <input
                      name={k}
                      type={k === "phone" ? "tel" : "text"}
                      required={k === "name"}
                      minLength={k === "name" ? 2 : undefined}
                      maxLength={k === "name" ? 100 : k === "phone" ? 32 : 160}
                      defaultValue={value}
                    />
                  </label>
                ))}
                <footer>
                  <button disabled={busy}>
                    {t("Guardar cambios", "Save changes")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setEdit(false)}
                  >
                    {t("Cancelar", "Cancel")}
                  </button>
                </footer>
              </form>
            ) : (
              <>
                <dl>
                  {[
                    [t("Nombre completo", "Full name"), user.name],
                    [t("Correo electrónico", "Email"), user.email],
                    [t("Teléfono", "Phone"), settings.phone],
                    [t("Dirección o zona", "Address or area"), settings.area],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v || "—"}</dd>
                    </div>
                  ))}
                </dl>
                <footer>
                  <button
                    onClick={() => {
                      setEdit(true);
                      setNotice("");
                    }}
                  >
                    {t("Editar datos", "Edit details")}
                  </button>
                </footer>
              </>
            )}
          </section>
          <section>
            <h3>
              <PiSlidersHorizontal />
              {t("Configuración de la cuenta", "Account settings")}
            </h3>
            <label>
              {t("Idioma preferido", "Preferred language")}
              <select
                value={settings.language || language}
                disabled={busy}
                onChange={(e) =>
                  void save({ language: e.target.value as Language })
                }
              >
                <option value="es">Español</option>
                <option value="en">English</option>
              </select>
            </label>
            <label>
              {t(
                "Zona horaria de accesos y avisos",
                "Time zone for sign-ins and alerts",
              )}
              <select
                disabled={busy}
                value={timeZone}
                onChange={(e) => void save({ timeZone: e.target.value })}
              >
                {Array.from(
                  new Set([
                    localZone,
                    timeZone,
                    "America/New_York",
                    "America/Chicago",
                    "America/Denver",
                    "America/Los_Angeles",
                    "America/Caracas",
                    "UTC",
                  ]),
                ).map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </label>
          </section>
        </div>
        <div>
          <section>
            <h3>
              <PiShieldCheck />
              {t("Seguridad de la cuenta", "Account security")}
            </h3>
            <div className="opref-row">
              <PiLock />
              <strong>{t("Contraseña", "Password")}</strong>
              <a href="#/forgot-password">{t("Restablecer", "Reset")}</a>
            </div>
            {(
              [
                [
                  "sessions",
                  PiLaptop,
                  t("Sesiones activas", "Active sessions"),
                ],
                [
                  "history",
                  PiClock,
                  t("Historial de accesos", "Sign-in history"),
                ],
              ] as const
            ).map(([id, Icon, label]) => (
              <div key={id}>
                <div className="opref-row">
                  <Icon />
                  <strong>
                    {label}
                    {id === "sessions" && security
                      ? " (" + security.sessions.length + ")"
                      : ""}
                  </strong>
                  <button
                    aria-expanded={expanded === id}
                    onClick={() => setExpanded(expanded === id ? "" : id)}
                  >
                    {expanded === id ? t("Ocultar", "Hide") : t("Ver", "View")}
                  </button>
                </div>
                {expanded === id && (
                  <div className="opref-log">
                    {!security ? (
                      <p>{t("Consultando accesos…", "Loading sign-ins…")}</p>
                    ) : id === "sessions" ? (
                      <>
                        {security.sessions.map((s, i) => (
                          <p key={i}>
                            {s.current
                              ? t("Sesión actual", "Current session")
                              : t("Otra sesión", "Other session")}{" "}
                            · {t("Expira", "Expires")} {format(s.expires)}
                          </p>
                        ))}
                        {security.sessions.some((s) => !s.current) && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void run(
                                async () =>
                                  setSecurity(
                                    await authRequest<Security>(
                                      "revoke-others",
                                      {},
                                    ),
                                  ),
                                t(
                                  "Otras sesiones cerradas.",
                                  "Other sessions signed out.",
                                ),
                              )
                            }
                          >
                            {t(
                              "Cerrar las demás sesiones",
                              "Sign out other sessions",
                            )}
                          </button>
                        )}
                      </>
                    ) : security.recent.length ? (
                      security.recent.map((at, i) => (
                        <p key={i}>{format(at)}</p>
                      ))
                    ) : (
                      <p>
                        {t(
                          "Aún no hay accesos registrados.",
                          "No sign-ins recorded yet.",
                        )}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
          <section>
            <h3>
              <PiBell />
              {t("Preferencias de notificaciones", "Notification preferences")}
            </h3>
            <p>
              {t(
                "Elige qué avisos aparecen en tu campana de notificaciones.",
                "Choose which alerts appear in your notification bell.",
              )}
            </p>
            {(
              [
                ["proposal", t("Presupuestos recibidos", "Estimates received")],
                [
                  "message",
                  t("Mensajes de contratistas", "Contractor messages"),
                ],
              ] as const
            ).map(([k, label]) => (
              <label className="opref-toggle" key={k}>
                {label}
                <input
                  type="checkbox"
                  role="switch"
                  checked={notices[k]}
                  disabled={busy}
                  onChange={(e) =>
                    void save({
                      notices: { ...notices, [k]: e.target.checked },
                    })
                  }
                />
              </label>
            ))}
          </section>
        </div>
      </div>
      <details className="opref-close">
        <summary>
          {t("Baja definitiva de la cuenta", "Permanent account closure")}
        </summary>
        <AccountClosure language={language} />
      </details>
    </section>
  );
}
