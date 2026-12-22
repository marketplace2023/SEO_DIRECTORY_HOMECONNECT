import type { Language } from "@/domain/types";
import { AccountLanguage, type AccountLanguageProps } from "./account-language";
import { authErrorMessage } from "./auth-error-message";
import { useEffect, useState, type FormEvent } from "react";
import { authRequest } from "./auth-client";
import { useAuth } from "./auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Brand } from "@/components/brand";
import { portalHref } from "@/lib/portals";
import "./auth.css";
export function VerificationNotice({ language }: { language: Language }) {
  const t = (es: string, en: string) => (language === "es" ? es : en);
  const { user, refresh } = useAuth();
  const [message, setMessage] = useState(""),
    [mail, setMail] = useState<{ subject: string; text: string }[]>([]);
  useEffect(() => setMessage(""), [language]);
  if (!user || user.emailVerified) return null;
  return (
    <section className="eco-panel" style={{ marginBottom: 24 }}>
      <h2>
        {t("Confirma tu correo electrónico", "Verify your email address")}
      </h2>
      <p>
        {t(
          `Revisa el enlace de confirmación para ${user.email}. Confirma tu email antes de publicar solicitudes, enviar propuestas o conectar Google.`,
          `Check the confirmation link sent to ${user.email}. Verify your email before posting requests, sending proposals, or connecting Google.`,
        )}
      </p>
      <div className="eco-actions">
        <Button
          variant="outline"
          onClick={() =>
            void refresh()
              .then(() =>
                setMessage(
                  t(
                    "Si ya confirmaste el correo, podrás continuar con tu solicitud.",
                    "If you have already verified your email, you can continue with your request.",
                  ),
                ),
              )
              .catch((error) => setMessage(authErrorMessage(error, language)))
          }
        >
          {t("Ya confirmé mi correo", "I’ve verified my email")}
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            void authRequest("resend-verification", {
              language,
              application: user.role === "owner" ? "web" : user.role,
            })
              .then(() =>
                setMessage(
                  t(
                    "Solicitud de envío registrada. Revisa tu correo.",
                    "Confirmation requested. Check your email.",
                  ),
                ),
              )
              .catch((error) => setMessage(authErrorMessage(error, language)))
          }
        >
          {t("Reenviar confirmación", "Resend confirmation")}
        </Button>
        {import.meta.env.DEV && (
          <Button
            variant="ghost"
            onClick={() =>
              void authRequest<{ messages: typeof mail }>("local-inbox")
                .then((data) => setMail(data.messages))
                .catch((error) => setMessage(authErrorMessage(error, language)))
            }
          >
            {t("Ver buzón de pruebas local", "View local test inbox")}
          </Button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {mail.map((item, index) => {
        const url = item.text.match(/https?:\/\/\S+/)?.[0];
        return (
          <article key={index}>
            <h3>{item.subject}</h3>
            {url && (
              <a href={url}>{t("Abrir enlace de prueba", "Open test link")}</a>
            )}
          </article>
        );
      })}
    </section>
  );
}
export function EmailPage({
  mode,
  application,
  language,
  onLanguage,
}: {
  mode: "verify-email" | "forgot-password" | "reset-password";
  application: "web" | "contractor" | "admin" | "public";
} & AccountLanguageProps) {
  const t = (es: string, en: string) => (language === "es" ? es : en);
  const auth = useAuth();
  const [completed, setCompleted] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const message = !completed
    ? ""
    : mode === "verify-email"
      ? t(
          "Correo confirmado. Ya puedes iniciar sesión.",
          "Email verified. You can now sign in.",
        )
      : mode === "forgot-password"
        ? t(
            "Si existe una cuenta con ese correo, recibirás un enlace para restablecerla.",
            "If an account exists for this address, you’ll receive a password reset link.",
          )
        : t(
            "Contraseña actualizada. Inicia sesión con tu nueva contraseña.",
            "Password updated. Sign in with your new password.",
          );
  const params = new URLSearchParams(window.location.hash.split("?")[1] || ""),
    token = params.get("token") || "";
  const targetSession = params.get("session");
  const [contactReturn] = useState(() => {
    try {
      const next = sessionStorage.getItem("homeconnect.contact-return");
      return next &&
        (/^\/(?:quote|workspace\/owner\/messages)(?:\?|$)/.test(next) ||
          /^\/professionals\/[\w-]+\?review=1$/.test(next))
        ? next
        : "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    if (targetSession && /^[\w-]{1,80}$/.test(targetSession))
      localStorage.setItem("servinexo.demo-session", targetSession);
  }, [targetSession]);
  useEffect(() => setError(""), [language]);
  useEffect(() => setCompleted(false), [mode, token]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      if (mode === "verify-email") {
        await authRequest("verify-email", { token });
        if (auth.user) await auth.refresh();
      } else if (mode === "forgot-password") {
        const email = form.elements.namedItem("email") as HTMLInputElement;
        if (!email.validity.valid) {
          setError(
            t(
              "Ingresa un correo electrónico válido.",
              "Enter a valid email address.",
            ),
          );
          email.focus();
          return;
        }
        await authRequest("forgot-password", {
          email: data.get("email"),
          application,
          language,
        });
      } else {
        if (
          !/^(?=.*[A-Za-z])(?=.*\d).{8,128}$/.test(
            String(data.get("password") ?? ""),
          )
        ) {
          setError(
            t(
              "Usa al menos 8 caracteres, una letra y un número.",
              "Use at least 8 characters, including a letter and a number.",
            ),
          );
          (form.elements.namedItem("password") as HTMLInputElement).focus();
          return;
        }
        if (data.get("password") !== data.get("confirmation")) {
          setError(
            t("Las contraseñas no coinciden.", "Passwords do not match."),
          );
          (form.elements.namedItem("confirmation") as HTMLInputElement).focus();
          return;
        }
        await authRequest("reset-password", {
          token,
          password: data.get("password"),
        });
        await auth.logout();
      }
      setCompleted(true);
    } catch (error) {
      setError(authErrorMessage(error, language));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="account-main" style={{ minHeight: "100dvh" }}>
      <div className="account-form-container">
        <AccountLanguage language={language} onLanguage={onLanguage} />
        <Brand
          language={language}
          onClick={() => window.location.assign(portalHref("web", "/"))}
        />
        <h1 style={{ fontSize: 26, marginTop: 32 }}>
          {mode === "verify-email"
            ? t("Confirmar email", "Verify your email")
            : mode === "forgot-password"
              ? t("Recuperar contraseña", "Reset your password")
              : t("Nueva contraseña", "New password")}
        </h1>
        <form className="account-form" onSubmit={submit} noValidate>
          {mode === "forgot-password" ? (
            <label>
              {t("Correo electrónico", "Email address")}
              <Input name="email" type="email" required autoComplete="email" />
            </label>
          ) : mode === "reset-password" ? (
            <>
              <label>
                {t("Nueva contraseña", "New password")}
                <Input
                  type="password"
                  name="password"
                  minLength={8}
                  maxLength={128}
                  required
                  autoComplete="new-password"
                />
              </label>
              <label>
                {t("Confirmar contraseña", "Confirm password")}
                <Input
                  type="password"
                  name="confirmation"
                  required
                  autoComplete="new-password"
                />
              </label>
            </>
          ) : (
            <p>
              {t(
                "Confirma el correo asociado a tu cuenta de HOME CONNECT.",
                "Verify the email address associated with your HOME CONNECT account.",
              )}
            </p>
          )}
          {!message && (
            <Button disabled={busy || (mode !== "forgot-password" && !token)}>
              {busy
                ? t("Procesando…", "Processing…")
                : mode === "verify-email"
                  ? t("Confirmar mi correo", "Verify my email")
                  : t("Continuar", "Continue")}
            </Button>
          )}
          {error && (
            <p role="alert" className="account-error">
              {error}
            </p>
          )}
          {message && <p role="status">{message}</p>}
        </form>
        {mode === "verify-email" &&
        message &&
        application === "web" &&
        auth.user?.role === "owner" ? (
          <a
            href={`#${contactReturn || "/workspace/owner"}`}
            onClick={() => {
              try {
                sessionStorage.removeItem("homeconnect.contact-return");
              } catch {
                /* Continue without storage. */
              }
            }}
          >
            {t("Continuar a HOME CONNECT", "Continue to HOME CONNECT")}
          </a>
        ) : (
          <a href="#/login">
            {t("Volver al inicio de sesión", "Back to sign in")}
          </a>
        )}
      </div>
    </main>
  );
}
