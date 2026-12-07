import { useState, type FormEvent } from "react";
import { PiKey, PiShieldCheck } from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { AccountClosure } from "@/auth/account-closure";
import { copy } from "@/components/ecosystem/primitives";
import type { Language } from "@/domain/types";
import { apiRequest } from "@/lib/http";

export const settingsEndpoint = "/api/auth/contractor-settings";
export type SecurityInfo = {
  sessions: { current: boolean; expires: number }[];
  recent: string[];
  mfaEnabled: boolean;
  mfaAvailable: boolean;
  recoveryRemaining: number;
};
type Form = "password" | "begin-mfa" | "enable-mfa" | "disable-mfa";

export function AccountSecurity({
  initial,
  language,
  timeZone,
  onChange: setSecurity,
  endpoint = settingsEndpoint,
}: {
  initial: SecurityInfo;
  language: Language;
  timeZone: string;
  onChange: (security: SecurityInfo) => void;
  endpoint?: string;
}) {
  const t = copy(language);
  const { refresh } = useAuth();
  const security = initial;
  const [mode, setMode] = useState<Form>();
  const [secret, setSecret] = useState("");
  const [recovery, setRecovery] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const stamp = (value: number | string) =>
    new Intl.DateTimeFormat(language, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(new Date(value));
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
  function choose(value?: Form) {
    setMode(value);
    setSecret("");
    setNotice("");
    setError("");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (
      mode === "password" &&
      fields.get("next") !== fields.get("confirmation")
    ) {
      setError(
        t("Las contraseñas no coinciden.", "The passwords do not match."),
      );
      return;
    }
    void run(async () => {
      if (mode === "begin-mfa") {
        const result = await apiRequest<{ secret: string }>(endpoint, {
          action: mode,
          password: fields.get("password"),
        });
        setSecret(result.secret);
        setMode("enable-mfa");
        return;
      }
      if (mode === "enable-mfa") {
        const result = await apiRequest<{
          recovery: string[];
          security: SecurityInfo;
        }>(endpoint, { action: mode, code: fields.get("code") });
        setSecurity(result.security);
        setRecovery(result.recovery);
        setNotice(
          t(
            "Autenticación multifactor activada.",
            "Multifactor authentication enabled.",
          ),
        );
      } else {
        const result = await apiRequest<SecurityInfo>(endpoint, {
          action: mode,
          password: fields.get("password"),
          next: fields.get("next"),
          code: fields.get("code") || undefined,
        });
        setSecurity(result);
        setRecovery([]);
        setNotice(
          mode === "password"
            ? t(
                "Contraseña actualizada y otras sesiones cerradas.",
                "Password updated and other sessions signed out.",
              )
            : t(
                "Autenticación multifactor desactivada.",
                "Multifactor authentication disabled.",
              ),
        );
      }
      setMode(undefined);
      setSecret("");
      await refresh();
    });
  }
  return (
    <div className="cp-flow">
      <section className="cp-panel">
        <h2>
          <PiShieldCheck aria-hidden="true" />
          {t("Seguridad y acceso", "Security and access")}
        </h2>
        <div className="cp-pad cp-flow">
          <div className="settings-row">
            <div>
              <strong>
                {t("Autenticación multifactor", "Multifactor authentication")}
              </strong>
              <p>
                {security.mfaEnabled
                  ? t(
                      "Activa · Aplicación de autenticación",
                      "On · Authenticator app",
                    )
                  : security.mfaAvailable
                    ? t("Desactivada", "Off")
                    : t(
                        "Pendiente de configuración en el servidor",
                        "Server configuration required",
                      )}
              </p>
            </div>
            <button
              type="button"
              className="cp-button"
              disabled={
                busy || (!security.mfaAvailable && !security.mfaEnabled)
              }
              onClick={() =>
                choose(security.mfaEnabled ? "disable-mfa" : "begin-mfa")
              }
            >
              {security.mfaEnabled
                ? t("Desactivar MFA", "Disable MFA")
                : t("Activar MFA", "Enable MFA")}
            </button>
          </div>
          {security.mfaEnabled && (
            <p>
              {t(
                "Códigos de recuperación disponibles",
                "Recovery codes remaining",
              )}{" "}
              · {security.recoveryRemaining}
            </p>
          )}
          <div className="settings-row">
            <div>
              <strong>{t("Contraseña", "Password")}</strong>
              <p>
                {t(
                  "Actualiza tu contraseña de acceso al portal.",
                  "Update your portal sign-in password.",
                )}
              </p>
            </div>
            <button
              type="button"
              className="cp-button"
              disabled={busy}
              onClick={() => choose("password")}
            >
              <PiKey aria-hidden="true" />
              {t("Cambiar contraseña", "Change password")}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {mode && (
            <form
              key={mode}
              className="cp-form cp-flow settings-fields"
              onSubmit={submit}
            >
              {mode !== "enable-mfa" && (
                <label>
                  {t("Contraseña actual", "Current password")}
                  <input
                    autoFocus
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={128}
                  />
                </label>
              )}
              {mode === "password" && (
                <>
                  <label>
                    {t("Nueva contraseña", "New password")}
                    <input
                      name="next"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                    />
                  </label>
                  <label>
                    {t("Confirmar contraseña nueva", "Confirm new password")}
                    <input
                      name="confirmation"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                    />
                  </label>
                </>
              )}
              {mode === "enable-mfa" && (
                <div className="settings-wide">
                  <p>
                    {t(
                      "En tu aplicación de autenticación, agrega una cuenta de tipo «basada en el tiempo» e introduce esta clave.",
                      "In your authenticator app, add a time-based account and enter this key.",
                    )}
                  </p>
                  <code className="settings-secret">{secret}</code>
                </div>
              )}
              {(mode === "enable-mfa" ||
                mode === "disable-mfa" ||
                (mode === "password" && security.mfaEnabled)) && (
                <label>
                  {mode === "enable-mfa"
                    ? t("Código de seis dígitos", "Six-digit code")
                    : t(
                        "Código de autenticación o recuperación",
                        "Authentication or recovery code",
                      )}
                  <input
                    name="code"
                    required
                    inputMode={mode === "enable-mfa" ? "numeric" : "text"}
                    pattern={mode === "enable-mfa" ? "[0-9]{6}" : undefined}
                    maxLength={mode === "enable-mfa" ? 6 : 48}
                    autoComplete="one-time-code"
                  />
                </label>
              )}
              <div className="cp-actions settings-wide">
                <button className="cp-button cp-primary" disabled={busy}>
                  {mode === "begin-mfa"
                    ? t("Generar clave", "Generate key")
                    : mode === "enable-mfa"
                      ? t("Confirmar activación", "Confirm activation")
                      : mode === "disable-mfa"
                        ? t("Confirmar desactivación", "Confirm deactivation")
                        : t("Guardar contraseña", "Save password")}
                </button>
                <button
                  type="button"
                  className="cp-button"
                  disabled={busy}
                  onClick={() => choose()}
                >
                  {t("Cancelar", "Cancel")}
                </button>
              </div>
            </form>
          )}
          {recovery.length > 0 && (
            <section
              className="settings-note cp-flow"
              aria-label={t("Códigos de recuperación", "Recovery codes")}
            >
              <strong>
                {t(
                  "Guarda estos códigos de un solo uso. Se muestran una sola vez.",
                  "Save these one-time codes. They are shown once.",
                )}
              </strong>
              <ul className="settings-recovery">
                {recovery.map((code) => (
                  <li key={code}>
                    <code>{code}</code>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="cp-button"
                onClick={() => setRecovery([])}
              >
                {t("Ya guardé mis códigos", "I saved my codes")}
              </button>
            </section>
          )}
          <details className="cp-folder">
            <summary>
              {t("Sesiones activas", "Active sessions")} (
              {security.sessions.length})
            </summary>
            <ul>
              {security.sessions.map((session, index) => (
                <li key={index}>
                  {session.current
                    ? t("Esta sesión", "This session")
                    : t("Otra sesión", "Other session")}{" "}
                  · {t("Caduca", "Expires")} {stamp(session.expires)}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="cp-button"
              disabled={
                busy || !security.sessions.some((session) => !session.current)
              }
              onClick={() =>
                void run(async () => {
                  setSecurity(
                    await apiRequest<SecurityInfo>(endpoint, {
                      action: "revoke",
                    }),
                  );
                  setNotice(
                    t(
                      "Las otras sesiones se cerraron.",
                      "Other sessions were signed out.",
                    ),
                  );
                })
              }
            >
              {t("Cerrar otras sesiones", "Sign out other sessions")}
            </button>
          </details>
          <details className="cp-folder">
            <summary>{t("Historial de accesos", "Sign-in history")}</summary>
            <ul>
              {security.recent.map((value, index) => (
                <li key={index}>{stamp(value)}</li>
              ))}
            </ul>
          </details>
        </div>
      </section>
      <AccountClosure language={language} />
    </div>
  );
}
