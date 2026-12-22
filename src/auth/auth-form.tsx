import type { Localized } from "@/domain/types";
import { AccountLanguage, type AccountLanguageProps } from "./account-language";
import { authErrorMessage } from "./auth-error-message";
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
import {
  categoryAvailable,
  publicCategories as categories,
  publicSubcategories,
} from "@/data/catalog";
import { CoverageCityPicker } from "@/components/coverage-city-picker";
import {
  registrationLocations,
  registrationPhysicalZips,
} from "@/data/contractor-registration-geography";
import { portalHref } from "@/lib/portals";
import { registrationCounties } from "@/data/us-areas";
import { countyById } from "@/domain/us-area";
import "./auth.css";

const loginPanels = {
  web: {
    label: {
      es: "Acceso para clientes y contratistas",
      en: "Sign in for customers and contractors",
    },
    photo: "/images/home-project.webp",
  },
  contractor: {
    label: { es: "Panel del contratista", en: "Contractor dashboard" },
    photo: "/images/professional-0.jpg",
  },
  admin: {
    label: { es: "Panel de administración", en: "Administration dashboard" },
    photo: "/images/professional-5.jpg",
  },
};

export function AuthForm({
  application,
  language,
  onLanguage,
  mode,
  title,
  description,
  benefits,
}: {
  application: "web" | "contractor" | "admin";
  mode: "login" | "register";
  title: Localized;
  description: Localized;
  benefits: Localized[];
} & AccountLanguageProps) {
  const t = (es: string, en: string) => (language === "es" ? es : en);
  const { user, login, register, checking, completeHandoff } = useAuth();
  const params = new URLSearchParams(window.location.hash.split("?")[1] || "");
  const [accountType, setAccountType] = useState<"owner" | "contractor" | "">(
    () => {
      if (application === "contractor") return "contractor";
      const choice = params.get("role");
      return choice === "owner" || choice === "contractor" ? choice : "";
    },
  );
  const [handoff] = useState(() =>
    application === "contractor" ? params.get("handoff") : null,
  );
  const [transferring, setTransferring] = useState(Boolean(handoff));
  const transferStarted = useRef(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [secondFactor, setSecondFactor] = useState(false);
  const [primary, setPrimary] = useState("");
  const [secondary, setSecondary] = useState<string[]>([]);
  const [coverage, setCoverage] = useState<string[]>([]);
  const [countySelection, setCountySelection] = useState(
    () => registrationCounties.find((id) => id === params.get("county")) ?? "",
  );
  const [citySelection, setCitySelection] = useState("");
  const [zipSelection, setZipSelection] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const locations = registrationLocations(countySelection);
  const zipOptions = [
    ...new Set(
      registrationPhysicalZips(
        locations
          .filter(({ city }) => !citySelection || city === citySelection)
          .flatMap(({ zips }) => zips),
      ),
    ),
  ].sort();
  const availableCategories = categories.filter(({ id }) =>
    categoryAvailable(id, countySelection || undefined),
  );
  const signingUp = mode === "register";
  const contractorRegistration =
    application === "contractor" ||
    (application === "web" && accountType === "contractor");
  const chooseRole = application !== "admin" && signingUp;
  const needsRole = chooseRole && application === "web" && !accountType;
  const panel =
    signingUp && contractorRegistration
      ? loginPanels.contractor
      : loginPanels[application];
  const [registrationEnabled, setRegistrationEnabled] = useState(true);
  useEffect(() => {
    if (!signingUp) return;
    let active = true;
    void authRequest<{ enabled: boolean }>("registration-status")
      .then(({ enabled }) => {
        if (active) setRegistrationEnabled(enabled);
      })
      .catch(() => { /* Submission also checks availability. */ });
    return () => { active = false; };
  }, [signingUp]);
  const role = application === "web" ? "owner" : application;
  const requested = params.get("next") || "";
  const wantsProfessionalAccess =
    application === "web" &&
    ((signingUp && accountType === "contractor") ||
      /^\/workspace\/contractor(?:[/?]|$)/.test(requested));
  const home = `/workspace/${role}`;
  const next =
    requested === home ||
    requested.startsWith(home + "/") ||
    requested.startsWith(home + "?") ||
    (application === "web" &&
      /^\/(quote|professionals|notifications|cart)(\/|\?|$)/.test(requested))
      ? requested
      : home;
  useEffect(() => {
    if (
      !checking &&
      !transferring &&
      !wantsProfessionalAccess &&
      (user?.role === role || (application === "admin" && user?.role === "seo"))
    )
      window.location.replace(
        "#" + (user?.role === "seo" ? "/workspace/admin/local-seo" : next),
      );
  }, [
    user,
    checking,
    transferring,
    wantsProfessionalAccess,
    next,
    role,
    application,
  ]);
  useEffect(() => {
    if (!handoff || transferStarted.current) return;
    transferStarted.current = true;
    const clean = new URLSearchParams(window.location.hash.split("?")[1] || "");
    clean.delete("handoff");
    window.history.replaceState(
      null,
      "",
      "#/login" + (clean.size ? "?" + clean : ""),
    );
    void completeHandoff(handoff)
      .catch((error) => setError(authErrorMessage(error, language)))
      .finally(() => setTransferring(false));
  }, [handoff, completeHandoff, language]);
  useEffect(() => {
    setError("");
    setFieldErrors({});
    setSecondFactor(false);
    setShowPassword(false);
    setPassword("");
  }, [mode]);
  useEffect(() => {
    setError("");
    setFieldErrors({});
  }, [language]);
  const fieldProps = (name: string) => ({
    "aria-labelledby": `register-label-${name}`,
    "aria-invalid": fieldErrors[name] ? true : undefined,
    "aria-describedby": fieldErrors[name]
      ? `register-error-${name}`
      : undefined,
  });
  const fieldError = (name: string) =>
    fieldErrors[name] && (
      <small
        id={`register-error-${name}`}
        className="registration-field-error"
        role="alert"
      >
        {fieldErrors[name]}
      </small>
    );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (signingUp && (!registrationEnabled || needsRole)) return;
    if (busy || transferring) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setError("");
    if (signingUp || language === "en") {
      const errors: Record<string, string> = {};
      if (signingUp && String(data.get("name") ?? "").trim().length < 2)
        errors.name = contractorRegistration
          ? t(
              "Ingresa el nombre profesional o de la empresa.",
              "Enter your professional or business name.",
            )
          : t("Ingresa tu nombre completo.", "Enter your full name.");
      const emailInput = form.elements.namedItem("email") as HTMLInputElement;
      if (!email || !emailInput.validity.valid)
        errors.email = t(
          "Ingresa un correo electrónico válido.",
          "Enter a valid email address.",
        );
      if (!password)
        errors.password = t("Ingresa tu contraseña.", "Enter your password.");
      else if (signingUp && !/^(?=.*[A-Za-z])(?=.*\d).{8,128}$/.test(password))
        errors.password = t(
          "Usa al menos 8 caracteres, una letra y un número.",
          "Use at least 8 characters, including a letter and a number.",
        );
      if (signingUp) {
        if (!data.get("confirmation"))
          errors.confirmation = t(
            "Confirma la contraseña.",
            "Confirm your password.",
          );
        else if (password !== data.get("confirmation"))
          errors.confirmation = t(
            "Las contraseñas no coinciden.",
            "Passwords do not match.",
          );
      }
      if (signingUp && contractorRegistration) {
        if (!countySelection)
          errors.registrationCounty = t(
            "Selecciona el condado de tu sede.",
            "Select the county where your business is based.",
          );
        else if (!citySelection && !zipSelection)
          errors.city = t(
            "Selecciona una ciudad o un código ZIP de este condado.",
            "Select a city or ZIP code in this county.",
          );
        if (!primary)
          errors.categoryId = t(
            "Selecciona tu especialidad principal.",
            "Select your primary specialty.",
          );
        if (!coverage.length)
          errors.coverage = t(
            "Añade al menos una ciudad de cobertura.",
            "Add at least one service city.",
          );
      }
      setFieldErrors(errors);
      const first = Object.keys(errors)[0];
      if (first) {
        if (first === "coverage")
          form
            .querySelector<HTMLInputElement>(".coverage-city-picker input")
            ?.focus();
        else (form.elements.namedItem(first) as HTMLElement | null)?.focus();
        return;
      }
    }
    setBusy(true);
    try {
      if (signingUp)
        await register(
          {
            name: String(data.get("name")).trim(),
            email,
            password,
            language,
            registrationCounty:
              String(data.get("registrationCounty") || "") || undefined,
            ...(contractorRegistration
              ? {
                  city: citySelection || undefined,
                  registrationZip: zipSelection || undefined,
                  categoryId: String(data.get("categoryId")),
                  coverageCityIds: coverage,
                  secondaryCategoryIds: secondary,
                  subcategoryIds: data.getAll("subcategoryIds").map(String),
                }
              : {}),
          },
          contractorRegistration ? "contractor" : "owner",
          requested,
        );
      else
        await login(
          email,
          password,
          String(data.get("code") || "") || undefined,
          requested,
        );
    } catch (error) {
      if ((error as { secondFactor?: boolean }).secondFactor)
        setSecondFactor(true);
      const message = authErrorMessage(error, language);
      const field = (error as { field?: string }).field;
      if (signingUp && contractorRegistration && field) {
        setFieldErrors({ [field]: message });
        if (field === "coverage")
          form
            .querySelector<HTMLInputElement>(".coverage-city-picker input")
            ?.focus();
        else (form.elements.namedItem(field) as HTMLElement | null)?.focus();
      } else setError(message);
    } finally {
      setBusy(false);
    }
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
        <Brand
          language={language}
          onClick={() => window.location.assign(portalHref("web", "/"))}
        />
        <div>
          <span className="account-kicker">
            {!signingUp
              ? panel.label[language]
              : application === "admin"
                ? t("CENTRO DE ADMINISTRACIÓN", "ADMINISTRATION CENTER")
                : contractorRegistration
                  ? t(
                      "HOME CONNECT PARA PROFESIONALES",
                      "HOME CONNECT FOR PROFESSIONALS",
                    )
                  : t(
                      "TU PRÓXIMO PROYECTO EMPIEZA AQUÍ",
                      "YOUR NEXT PROJECT STARTS HERE",
                    )}
          </span>
          <h1>{title[language]}</h1>
          <p>{description[language]}</p>
          <ul>
            {benefits.map((benefit) => (
              <li key={benefit.en}>
                <PiCheckCircle />
                {benefit[language]}
              </li>
            ))}
          </ul>
        </div>
        <a href={portalHref("web", "/")}>
          <PiArrowLeft />
          {t("Volver al marketplace", "Back to marketplace")}
        </a>
      </aside>
      <main className="account-main">
        <div className="account-form-container">
          <AccountLanguage language={language} onLanguage={onLanguage} />
          {application !== "admin" && (
            <nav
              className="account-modes"
              aria-label={t(
                "Acceso a Home Connect",
                "Home Connect account access",
              )}
            >
              <a
                href={`#/login${suffix}`}
                aria-current={!signingUp ? "page" : undefined}
              >
                {t("Iniciar sesión", "Sign in")}
              </a>
              <a
                href={`#/register${suffix}`}
                aria-current={signingUp ? "page" : undefined}
              >
                {t("Crear cuenta", "Create account")}
              </a>
            </nav>
          )}
          <span className="account-lock">
            <PiShieldCheck />
          </span>
          <h2>
            {signingUp
              ? t("Crea tu cuenta", "Create your account")
              : t("Inicia sesión", "Sign in")}
          </h2>
          <p>
            {signingUp
              ? needsRole
                ? t(
                    "Elige cómo quieres usar Home Connect.",
                    "Choose how you want to use Home Connect.",
                  )
                : t(
                    "Completa tus datos para empezar.",
                    "Enter your details to get started.",
                  )
              : application === "admin"
                ? t(
                    "Accede con tu cuenta de administración.",
                    "Sign in with your administrator account.",
                  )
                : t("Qué bueno tenerte de vuelta.", "Welcome back.")}
          </p>
          {params.get("closed") === "1" && (
            <p role="status" className="eco-success">
              {t(
                "Tu cuenta se ha dado de baja definitivamente.",
                "Your account has been permanently closed.",
              )}
            </p>
          )}
          {params.get("transfer") === "failed" && (
            <p role="alert" className="account-error">
              {t("El acceso ha caducado. Inicia sesión de nuevo.", "Your sign-in has expired. Sign in again.")}
            </p>
          )}
          {signingUp && !registrationEnabled && (
            <p
              role="status"
              className="mb-6 rounded-lg bg-neutral-50 p-4 text-sm leading-6"
            >
              {t(
                "El registro estará disponible cuando se habilite el correo de confirmación. Si ya tienes una cuenta, puedes iniciar sesión.",
                "Registration will be available when confirmation emails are enabled. If you already have an account, you can sign in.",
              )}
            </p>
          )}
          {chooseRole && registrationEnabled && (
            <fieldset className="account-role">
              <legend>
                {t(
                  "¿Qué tipo de cuenta quieres crear?",
                  "What type of account would you like to create?",
                )}
              </legend>
              <div>
                <button
                  type="button"
                  aria-pressed={accountType === "owner"}
                  disabled={busy}
                  onClick={() => {
                    if (application === "contractor") {
                      const target = new URLSearchParams(switchParams);
                      target.set("role", "owner");
                      window.location.assign(
                        portalHref("web", "/register?" + target),
                      );
                    } else setAccountType("owner");
                  }}
                >
                  <PiHouseLine aria-hidden="true" /> {t("Cliente", "Customer")}
                </button>
                <button
                  type="button"
                  aria-pressed={contractorRegistration}
                  disabled={busy}
                  onClick={() => setAccountType("contractor")}
                >
                  <PiHardHat aria-hidden="true" />{" "}
                  {t("Contratista", "Contractor")}
                </button>
              </div>
            </fieldset>
          )}
          {(!signingUp || (registrationEnabled && !needsRole)) && (
            <form
              onSubmit={submit}
              noValidate={signingUp || language === "en"}
              className="account-form"
              onChange={(event) => {
                const target: EventTarget = event.target;
                const name =
                  target instanceof HTMLInputElement ||
                  target instanceof HTMLSelectElement
                    ? target.name
                    : "";
                if (fieldErrors[name])
                  setFieldErrors((previous) => ({ ...previous, [name]: "" }));
              }}
            >
              {signingUp && (
                <label>
                  <span id="register-label-name">
                    {contractorRegistration
                      ? t(
                          "Nombre profesional o empresa",
                          "Professional or business name",
                        )
                      : t("Nombre completo", "Full name")}
                  </span>
                  <Input
                    name="name"
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="name"
                    {...fieldProps("name")}
                  />
                  {fieldError("name")}
                </label>
              )}
              <label>
                <span id="register-label-email">
                  {t("Correo electrónico", "Email address")}
                </span>
                <Input
                  type="email"
                  name="email"
                  required
                  maxLength={160}
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  {...fieldProps("email")}
                />
                {fieldError("email")}
              </label>
              <label>
                <span id="register-label-password">
                  {t("Contraseña", "Password")}
                </span>
                <div className="account-password">
                  <Input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete={
                      signingUp ? "new-password" : "current-password"
                    }
                    required
                    minLength={signingUp ? 8 : 1}
                    maxLength={128}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    {...fieldProps("password")}
                  />
                  <button
                    type="button"
                    aria-label={
                      showPassword
                        ? t("Ocultar contraseña", "Hide password")
                        : t("Mostrar contraseña", "Show password")
                    }
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <PiEyeSlash /> : <PiEye />}
                  </button>
                </div>
                {fieldError("password")}
                {signingUp && (
                  <small>
                    {t(
                      "Al menos 8 caracteres, una letra y un número.",
                      "At least 8 characters, including one letter and one number.",
                    )}
                  </small>
                )}
              </label>
              {signingUp && (
                <>
                  <label>
                    <span id="register-label-confirmation">
                      {t("Confirmar contraseña", "Confirm password")}
                    </span>
                    <Input
                      name="confirmation"
                      type="password"
                      required
                      autoComplete="new-password"
                      {...fieldProps("confirmation")}
                    />
                    {fieldError("confirmation")}
                  </label>
                  <label>
                    <span id="register-label-registrationCounty">
                      {t("Condado de registro", "Registration county")}
                    </span>
                    <select
                      name="registrationCounty"
                      value={countySelection}
                      required={contractorRegistration}
                      {...fieldProps("registrationCounty")}
                      onChange={(event) => {
                        setCountySelection(
                          registrationCounties.find(
                            (id) => id === event.currentTarget.value,
                          ) ?? "",
                        );
                        setCitySelection("");
                        setZipSelection("");
                        setPrimary("");
                        setSecondary([]);
                        setFieldErrors({});
                      }}
                    >
                      <option value="">
                        {contractorRegistration
                          ? t("Selecciona tu condado", "Select your county")
                          : t(
                              "Otro condado o sin especificar",
                              "Other county or not specified",
                            )}
                      </option>
                      {registrationCounties.map((id) => (
                        <option key={id} value={id}>
                          {countyById.get(id)} County, Georgia
                        </option>
                      ))}
                    </select>
                    {fieldError("registrationCounty")}
                  </label>
                  {contractorRegistration && (
                    <>
                      <div className="account-form-row">
                        <label>
                          <span id="register-label-city">
                            {t("Ciudad de la sede", "Business city")}
                          </span>
                          <select
                            name="city"
                            value={citySelection}
                            disabled={!countySelection}
                            {...fieldProps("city")}
                            onChange={(event) => {
                              setCitySelection(event.currentTarget.value);
                              setZipSelection("");
                            }}
                          >
                            <option value="">
                              {t("Selecciona una ciudad", "Select a city")}
                            </option>
                            {locations.map(({ city }) => (
                              <option key={city}>{city}</option>
                            ))}
                          </select>
                          {fieldError("city")}
                        </label>
                        <label>
                          <span id="register-label-registrationZip">
                            {t("Código ZIP de la sede", "Business ZIP code")}
                          </span>
                          <select
                            name="registrationZip"
                            value={zipSelection}
                            disabled={!countySelection}
                            {...fieldProps("registrationZip")}
                            onChange={(event) => {
                              setZipSelection(event.currentTarget.value);
                              if (event.currentTarget.value)
                                setFieldErrors((previous) => ({
                                  ...previous,
                                  city: "",
                                }));
                            }}
                          >
                            <option value="">
                              {t("Selecciona un ZIP", "Select a ZIP code")}
                            </option>
                            {zipOptions.map((zip) => (
                              <option key={zip}>{zip}</option>
                            ))}
                          </select>
                          {fieldError("registrationZip")}
                        </label>
                      </div>
                      <small>
                        {t(
                          "Georgia, Estados Unidos. Selecciona la ciudad de tu sede o un ZIP del condado. Si eliges ambos, deben coincidir.",
                          "Georgia, United States. Select a city or ZIP code in your county. If you choose both, they must match.",
                        )}
                      </small>
                      <label>
                        <span id="register-label-categoryId">
                          {t("Especialidad", "Specialty")}
                        </span>
                        <select
                          name="categoryId"
                          required
                          value={primary}
                          {...fieldProps("categoryId")}
                          onChange={(event) => {
                            const value = event.currentTarget.value;
                            setPrimary(value);
                            setSecondary(
                              secondary.filter((id) => id !== value),
                            );
                          }}
                        >
                          <option value="" disabled>
                            {t("Selecciona tu oficio", "Select your trade")}
                          </option>
                          {availableCategories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name[language]}
                            </option>
                          ))}
                        </select>
                        {fieldError("categoryId")}
                      </label>
                      <details>
                        <summary>
                          {t(
                            "Profesiones secundarias (opcional)",
                            "Secondary trades (optional)",
                          )}
                        </summary>
                        <div className="coverage-profession-options">
                          {availableCategories
                            .filter(({ id }) => id !== primary)
                            .map((item) => (
                              <label key={item.id}>
                                <input
                                  type="checkbox"
                                  checked={secondary.includes(item.id)}
                                  onChange={(event) =>
                                    setSecondary(
                                      event.currentTarget.checked
                                        ? [...secondary, item.id]
                                        : secondary.filter(
                                            (id) => id !== item.id,
                                          ),
                                    )
                                  }
                                />
                                {item.name[language]}
                              </label>
                            ))}
                        </div>
                      </details>
                      {primary && (
                        <details>
                          <summary>
                            {t(
                              "Subcategorías profesionales (opcional)",
                              "Trade subcategories (optional)",
                            )}
                          </summary>
                          <div className="coverage-profession-options">
                            {publicSubcategories
                              .filter(({ categoryId }) =>
                                [primary, ...secondary].includes(categoryId),
                              )
                              .map((item) => (
                                <label key={item.id}>
                                  <input
                                    type="checkbox"
                                    name="subcategoryIds"
                                    value={item.id}
                                  />
                                  {item.name[language]}
                                </label>
                              ))}
                          </div>
                        </details>
                      )}
                      <CoverageCityPicker
                        language={language}
                        ids={coverage}
                        onChange={(ids) => {
                          setCoverage(ids);
                          if (ids.length)
                            setFieldErrors((previous) => ({
                              ...previous,
                              coverage: "",
                            }));
                        }}
                        preferredCountry="United States"
                        errorId={
                          fieldErrors.coverage
                            ? "register-error-coverage"
                            : undefined
                        }
                      />
                      {fieldError("coverage")}
                    </>
                  )}
                </>
              )}
              {!signingUp && secondFactor && (
                <label>
                  {t(
                    "Código de autenticación o recuperación",
                    "Authentication or recovery code",
                  )}
                  <Input
                    name="code"
                    autoComplete="one-time-code"
                    maxLength={48}
                    autoFocus
                  />
                </label>
              )}
              {error && (
                <p className="account-error" role="alert">
                  {error}
                </p>
              )}
              <Button
                type="submit"
                disabled={
                  busy ||
                  checking ||
                  transferring ||
                  (signingUp && !registrationEnabled)
                }
              >
                {busy || transferring
                  ? t("Procesando…", "Processing…")
                  : signingUp
                    ? t("Crear cuenta", "Create account")
                    : t("Iniciar sesión", "Sign in")}
                <PiArrowRight />
              </Button>
            </form>
          )}
          {!signingUp && (
            <p className="account-switch">
              <a href="#/forgot-password">
                {t("Olvidé mi contraseña", "Forgot password")}
              </a>
            </p>
          )}
          {application === "admin" && (
            <p className="account-switch">
              {t(
                "Las cuentas administrativas se provisionan por el equipo de gestión.",
                "Administrator accounts are provisioned by the management team.",
              )}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
