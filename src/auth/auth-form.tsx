import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  PiArrowLeft,
  PiArrowRight,
  PiCheckCircle,
  PiEye,
  PiEyeSlash,
  PiHardHat,
  PiHouseLine,
  PiShieldCheck,
} from "react-icons/pi";
import { useAuth } from "./auth-provider";
import { authRequest } from "./auth-client";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { publicCategories as categories, publicSubcategories } from "@/data/catalog";
import { CoverageCityPicker } from "@/components/coverage-city-picker";
import { serviceCities } from "@/domain/service-cities";
import { normalize } from "@/domain/types";
import { portalHref, rolePortal } from "@/lib/portals";
import { demoAccountPassword, demoAccounts } from "@/data/demo-accounts";
import { registrationCounties } from "@/data/us-areas";
import { countyById } from "@/domain/us-area";
import "./auth.css";

const loginPanels = {
  web: { label: "Acceso para clientes y contratistas", photo: "/images/home-project.webp" },
  contractor: {
    label: "Panel del contratista",
    photo: "/images/professional-0.jpg",
  },
  admin: {
    label: "Panel de administración",
    photo: "/images/professional-5.jpg",
  },
};

const samplePassword = import.meta.env.DEV ? demoAccountPassword : "";
const demoRoles = import.meta.env.DEV ? [
  { id: "demo-owner", label: "Cliente", icon: PiHouseLine },
  { id: "demo-contractor", label: "Contratista", icon: PiHardHat },
  { id: "demo-admin", label: "Superadministrador", icon: PiShieldCheck },
].map(({ id, ...details }) => ({ ...demoAccounts.find((account) => account.id === id)!, ...details })) : [];

export function AuthForm({
  application,
  mode,
  title,
  description,
  benefits,
}: {
  application: "web" | "contractor" | "admin";
  mode: "login" | "register";
  title: string;
  description: string;
  benefits: string[];
}) {
  const { user, login, register, checking, completeHandoff } = useAuth();
  const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
  const [accountType, setAccountType] = useState<"owner" | "contractor" | "">(() => {
    if (application === "contractor") return "contractor";
    const choice = params.get("role");
    return choice === "owner" || choice === "contractor" ? choice : "";
  });
  const [handoff] = useState(() => application === "contractor" ? params.get("handoff") : null);
  const [transferring, setTransferring] = useState(Boolean(handoff));
  const transferStarted = useRef(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [showPassword, setShowPassword] = useState(false);
  const [selectedDemo, setSelectedDemo] = useState(() =>
    import.meta.env.DEV && mode === "login"
      ? demoRoles.find((account) => account.id === params.get("demo") && rolePortal(account.role) === application)
      : undefined,
  );
  const [email, setEmail] = useState(selectedDemo?.email ?? ""),
    [password, setPassword] = useState("");
  const [secondFactor, setSecondFactor] = useState(false);
  const [primary, setPrimary] = useState("");
  const [secondary, setSecondary] = useState<string[]>([]);
  const [coverage, setCoverage] = useState<string[]>([]);
  const [country, setCountry] = useState<"United States" | "España">("United States");
  const signingUp = mode === "register";
  const contractorRegistration = application === "contractor" ||
    (application === "web" && accountType === "contractor");
  const chooseRole = application !== "admin" && signingUp;
  const needsRole = chooseRole && application === "web" && !accountType;
  const panel = signingUp && contractorRegistration ? loginPanels.contractor : loginPanels[application];
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  useEffect(() => {
    if (!signingUp) return;
    let current = true;
    void authRequest<{ enabled: boolean }>("registration-status")
      .then(({ enabled }) => { if (current) setRegistrationEnabled(enabled); })
      .catch(() => { /* Submission also checks availability. */ });
    return () => { current = false; };
  }, [signingUp]);
  const role = application === "web" ? "owner" : application;
  const requested = params.get("next") || "";
  const wantsProfessionalAccess = application === "web" &&
    ((signingUp && accountType === "contractor") ||
      /^\/workspace\/contractor(?:[/?]|$)/.test(requested));
  const home = `/workspace/${role}`;
  const next =
    (requested === home || requested.startsWith(home + "/") || requested.startsWith(home + "?")) ||
    (application === "web" &&
      /^\/(quote|professionals|notifications|cart)(\/|\?|$)/.test(requested))
      ? requested
      : home;
  useEffect(() => {
    if (
      !checking && !transferring && !wantsProfessionalAccess &&
      (user?.role === role || (application === "admin" && user?.role === "seo"))
    )
      window.location.replace(
        "#" + (user?.role === "seo" ? "/workspace/admin/local-seo" : next),
      );
  }, [user, checking, transferring, wantsProfessionalAccess, next, role, application]);
  useEffect(() => {
    if (!handoff || transferStarted.current) return;
    transferStarted.current = true;
    const clean = new URLSearchParams(window.location.hash.split("?")[1] || "");
    clean.delete("handoff");
    window.history.replaceState(null, "", "#/login" + (clean.size ? "?" + clean : ""));
    void completeHandoff(handoff)
      .catch((error: Error) => setError(error.message))
      .finally(() => setTransferring(false));
  }, [handoff, completeHandoff]);
  useEffect(() => {
    setError("");
    setSecondFactor(false);
    setShowPassword(false);
    if (mode === "register" && selectedDemo) {
      setSelectedDemo(undefined);
      setEmail("");
    }
    setPassword(mode === "login" && selectedDemo ? samplePassword : "");
  }, [mode, selectedDemo]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signingUp && (!registrationEnabled || needsRole)) return;
    if (busy || transferring) return;
    const data = new FormData(event.currentTarget);
    const submittedEmail = String(data.get("email") ?? "").trim();
    const submittedPassword = String(data.get("password") ?? "");
    setError("");
    if (signingUp && submittedPassword !== data.get("confirmation")) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    try {
      if (signingUp)
        await register({
          name: String(data.get("name")).trim(),
          email: submittedEmail,
          password: submittedPassword,
          registrationCounty:
            String(data.get("registrationCounty") || "") || undefined,
          ...(contractorRegistration
            ? {
                city: String(data.get("city")).trim(),
                categoryId: String(data.get("categoryId")),
                residenceCountry: country,
                residenceCityId: serviceCities.find((city) =>
                  city.country === country && normalize(city.name) === normalize(String(data.get("city")).trim()),
                )?.id,
                coverageCityIds: coverage,
                secondaryCategoryIds: secondary,
                subcategoryIds: data.getAll("subcategoryIds").map(String),
              }
            : {}),
        }, contractorRegistration ? "contractor" : "owner", requested);
      else {
        await login(submittedEmail, submittedPassword, String(data.get("code") || "") || undefined, requested);
      }
    } catch (error) {
      if ((error as { secondFactor?: boolean }).secondFactor) setSecondFactor(true);
      setError(
        error instanceof Error
          ? error.message
          : "No pudimos completar el acceso.",
      );
    } finally {
      setBusy(false);
    }
  }
  function chooseDemo(account: (typeof demoRoles)[number]) {
    const portal = rolePortal(account.role);
    if (portal !== application && !(application === "web" && portal === "contractor")) {
      window.location.assign(portalHref(portal, "/login?" + new URLSearchParams({ demo: account.id })));
      return;
    }
    setSelectedDemo(account);
    setEmail(account.email);
    setPassword(samplePassword);
    setError("");
    setSecondFactor(false);
    setShowPassword(false);
  }
  const switchParams = new URLSearchParams();
  if (requested) switchParams.set("next", requested);
  const county = params.get("county");
  if (county) switchParams.set("county", county);
  if (accountType) switchParams.set("role", accountType);
  const suffix = switchParams.size ? "?" + switchParams : "";
  return (
    <div
      className={`account-page account-${application}`}
      data-auth-application={application}
    >
      <aside
        className={
          signingUp ? "account-intro" : "account-intro account-login-intro"
        }
      >
        {!signingUp && (
          <img className="account-intro-photo" src={panel.photo} alt="" />
        )}
        <Brand onClick={() => window.location.assign(portalHref("web", "/"))} />
        <div>
          <span className="account-kicker">
            {!signingUp
              ? panel.label
              : application === "admin"
                ? "CENTRO DE ADMINISTRACIÓN"
                : contractorRegistration
                  ? "HOME CONNECT PARA PROFESIONALES"
                  : "TU PRÓXIMO PROYECTO EMPIEZA AQUÍ"}
          </span>
          <h1>{title}</h1>
          <p>{description}</p>
          <ul>
            {benefits.map((benefit) => (
              <li key={benefit}>
                <PiCheckCircle />
                {benefit}
              </li>
            ))}
          </ul>
        </div>
        <a href={portalHref("web", "/")}>
          <PiArrowLeft />
          Volver al marketplace
        </a>
      </aside>
      <main className="account-main">
        <div className="account-form-container">
          {application !== "admin" && (
            <nav className="account-modes" aria-label="Acceso a Home Connect">
              <a href={`#/login${suffix}`} aria-current={!signingUp ? "page" : undefined}>Iniciar sesión</a>
              <a href={`#/register${suffix}`} aria-current={signingUp ? "page" : undefined}>Crear cuenta</a>
            </nav>
          )}
          <span className="account-lock">
            <PiShieldCheck />
          </span>
          <h2>{signingUp ? "Crea tu cuenta" : "Inicia sesión"}</h2>
          <p>
            {signingUp
              ? needsRole ? "Elige cómo quieres usar Home Connect." : "Completa tus datos para empezar."
              : application === "admin"
                ? "Accede con tu cuenta de administración."
                : "Qué bueno tenerte de vuelta."}
          </p>
          {params.get("closed") === "1" && (
            <p role="status" className="eco-success">
              Tu cuenta se ha dado de baja definitivamente.
            </p>
          )}
          {signingUp && !registrationEnabled && (
            <p
              role="status"
              className="mb-6 rounded-lg bg-neutral-50 p-4 text-sm leading-6"
            >
              El registro estará disponible cuando se habilite el correo de
              confirmación. Si ya tienes una cuenta, puedes iniciar sesión.
            </p>
          )}
          {chooseRole && registrationEnabled && (
            <fieldset className="account-role">
              <legend>¿Qué tipo de cuenta quieres crear?</legend>
              <div>
                <button type="button" aria-pressed={accountType === "owner"} disabled={busy}
                  onClick={() => {
                    if (application === "contractor") {
                      const target = new URLSearchParams(switchParams);
                      target.set("role", "owner");
                      window.location.assign(portalHref("web", "/register?" + target));
                    } else setAccountType("owner");
                  }}>
                  <PiHouseLine aria-hidden="true" /> Cliente
                </button>
                <button type="button" aria-pressed={contractorRegistration} disabled={busy}
                  onClick={() => setAccountType("contractor")}>
                  <PiHardHat aria-hidden="true" /> Contratista
                </button>
              </div>
            </fieldset>
          )}
          {(!signingUp || (registrationEnabled && !needsRole)) && <form onSubmit={submit} className="account-form">
            {signingUp && (
              <label>
                {contractorRegistration
                  ? "Nombre profesional o empresa"
                  : "Nombre completo"}
                <Input
                  name="name"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                />
              </label>
            )}
            <label>
              Correo electrónico
              <Input
                type="email"
                name="email"
                required
                maxLength={160}
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              Contraseña
              <div className="account-password">
                <Input
                  type={showPassword ? "text" : "password"}
                  name="password"
                  autoComplete={signingUp ? "new-password" : "current-password"}
                  required
                  minLength={signingUp ? 8 : 1}
                  pattern={signingUp ? "(?=.*[A-Za-z])(?=.*[0-9]).{8,128}" : undefined}
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button
                  type="button"
                  aria-label={
                    showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                  }
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <PiEyeSlash /> : <PiEye />}
                </button>
              </div>
              {signingUp && (
                <small>Al menos 8 caracteres, una letra y un número.</small>
              )}
            </label>
            {signingUp && (
              <>
                <label>
                  Confirmar contraseña
                  <Input
                    name="confirmation"
                    type="password"
                    required
                    autoComplete="new-password"
                  />
                </label>
                <label>
                  Condado de registro
                  <select
                    name="registrationCounty"
                    defaultValue={
                      registrationCounties.find(
                        (id) => id === params.get("county"),
                      ) ?? ""
                    }
                  >
                    <option value="">Otro condado o sin especificar</option>
                    {registrationCounties.map((id) => (
                      <option key={id} value={id}>
                        {countyById.get(id)} County, Georgia
                      </option>
                    ))}
                  </select>
                </label>
                {contractorRegistration && (
                  <>
                  <div className="account-form-row">
                    <label>
                      Especialidad
                      <select name="categoryId" required value={primary} onChange={(event) => {
                        const value = event.currentTarget.value;
                        setPrimary(value);
                        setSecondary(secondary.filter((id) => id !== value));
                      }}>
                        <option value="" disabled>
                          Selecciona tu oficio
                        </option>
                        {categories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {category.name.es}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Ciudad de residencia o sede
                      <Input name="city" required maxLength={100} list="residence-cities" />
                      <datalist id="residence-cities">
                        {serviceCities.filter((city) => city.country === country).map((city) =>
                          <option key={city.id} value={city.name} />)}
                      </datalist>
                    </label>
                  </div>
                  <label>País de residencia
                    <select value={country} onChange={(event) => setCountry(event.currentTarget.value === "España" ? "España" : "United States")}>
                      <option value="United States">Estados Unidos</option>
                      <option value="España">España</option>
                    </select>
                  </label>
                  <details>
                    <summary>Profesiones secundarias</summary>
                    <div className="coverage-profession-options">
                      {categories.filter(({ id }) => id !== primary).map((item) => (
                        <label key={item.id}>
                          <input type="checkbox" checked={secondary.includes(item.id)} onChange={(event) =>
                            setSecondary(event.currentTarget.checked ? [...secondary, item.id] : secondary.filter((id) => id !== item.id))
                          } />
                          {item.name.es}
                        </label>
                      ))}
                    </div>
                  </details>
                  {primary && (
                    <details>
                      <summary>Subcategorías profesionales</summary>
                      <div className="coverage-profession-options">
                        {publicSubcategories.filter(({ categoryId }) => [primary, ...secondary].includes(categoryId)).map((item) => (
                          <label key={item.id}>
                            <input type="checkbox" name="subcategoryIds" value={item.id} />
                            {item.name.es}
                          </label>
                        ))}
                      </div>
                    </details>
                  )}
                  <CoverageCityPicker ids={coverage} onChange={setCoverage} preferredCountry={country} />
                  </>
                )}
                {import.meta.env.DEV && <label className="account-terms">
                  <input type="checkbox" required />
                  Entiendo que usaré datos ficticios en este prototipo.
                </label>}
              </>
            )}
            {!signingUp && secondFactor && <label>
              Código de autenticación o recuperación
              <Input name="code" autoComplete="one-time-code" maxLength={48} required autoFocus />
            </label>}
            {error && (
              <p className="account-error" role="alert">
                {error}
              </p>
            )}
            <Button
              type="submit"
              disabled={busy || checking || transferring || (signingUp && !registrationEnabled)}
            >
              {busy || transferring
                ? "Procesando…"
                : checking
                  ? "Comprobando sesión…"
                : signingUp
                  ? "Crear cuenta"
                  : "Iniciar sesión"}
              <PiArrowRight />
            </Button>
          </form>}
          {!signingUp && (
            <p className="account-switch">
              <a href="#/forgot-password">Olvidé mi contraseña</a>
            </p>
          )}
          {application === "admin" && (
            <p className="account-switch">
              Las cuentas administrativas se provisionan por el equipo de
              gestión.
            </p>
          )}
          {!signingUp && import.meta.env.DEV && (
            <section className="account-demo" aria-label="Cuentas de demostración">
              <h3>Cuentas de demostración</h3>
              <p>Selecciona un perfil para completar sus datos de acceso.</p>
              <div className="account-demo-list">
                {demoRoles.map((account) => (
                  <button key={account.id} type="button" disabled={busy || checking || transferring}
                    aria-pressed={selectedDemo?.id === account.id}
                    onClick={() => chooseDemo(account)}>
                    <account.icon aria-hidden="true" />
                    <span><strong>{account.label}</strong><span>{account.name} · {account.email}</span></span>
                  </button>
                ))}
              </div>
              <p>Contraseña de las tres cuentas: <strong>{samplePassword}</strong></p>
            </section>
          )}
          <p className="account-note">
            {import.meta.env.DEV
              ? "Prototipo local · Cuentas de prueba · Sesiones de 24 horas"
              : "HOME CONNECT · Sesiones de 24 horas"}
          </p>
        </div>
      </main>
    </div>
  );
}
