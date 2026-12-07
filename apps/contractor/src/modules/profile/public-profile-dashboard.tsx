import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import {
  PiArrowSquareOut,
  PiCaretLeft,
  PiCaretRight,
  PiCheckCircle,
  PiEye,
  PiFolderOpen,
  PiImage,
  PiMapPin,
  PiPencilSimple,
  PiPhone,
  PiShareNetwork,
  PiShieldCheck,
  PiStar,
  PiUserCircle,
  PiWhatsappLogo,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { readToken } from "@/auth/auth-client";
import { AttachmentsPanel } from "@/components/ecosystem/attachments-panel";
import { copy, EvidenceBadge } from "@/components/ecosystem/primitives";
import { categoryName, serviceName } from "@/data/catalog";
import type { SeoWorkspace } from "@/domain/local-seo";
import type { MarketingPeriod } from "@/domain/marketing";
import { profileCover, profilePhoto } from "@/domain/public-profile";
import { socialContactUrl } from "@/domain/social-links";
import type { Language, Professional } from "@/domain/types";
import { isUsProfessional } from "@/domain/us-area";
import { apiRequest } from "@/lib/http";
import { apiEndpoint } from "@/lib/api";
import { portalHref } from "@/lib/portals";
import "../projects/projects-page.css";
import "./public-profile.css";

const CoveragePreview = lazy(() => import("../google/marketing-map"));
const base = "#/workspace/contractor";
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
function focusField(id: string) {
  const element = document.getElementById(id);
  element?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  const target = element?.matches("input, select, button, a")
    ? element
    : element?.querySelector<HTMLElement>("input, select, button, a");
  target?.focus({ preventScroll: true });
}

function PortfolioImage({
  src,
  library,
  live,
  alt,
}: {
  src: string;
  library: Professional["portfolio"];
  live: boolean;
  alt: string;
}) {
  const privateId = live
    ? undefined
    : library.find(
        (image) => image.image === src && /^[a-f0-9-]{36}$/i.test(image.id),
      )?.id;
  const [object, setObject] = useState<{ id: string; url: string }>();
  useEffect(() => {
    if (!privateId) return;
    const controller = new AbortController();
    let url = "";
    fetch(apiEndpoint("/media/" + privateId), {
      signal: controller.signal,
      headers: { Authorization: "Bearer " + readToken() },
    })
      .then((response) => {
        if (!response.ok) throw Error();
        return response.blob();
      })
      .then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setObject({ id: privateId, url });
      })
      .catch(() => {});
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [privateId]);
  if (privateId && object?.id !== privateId)
    return <PiImage aria-hidden="true" />;
  return <img src={privateId ? object!.url : src} alt={alt} loading="lazy" />;
}

export function PublicProfileDashboard({
  person,
  preview,
  language,
  saving,
  editor,
  serviceEditor,
  coverageEditor,
}: {
  person: Professional;
  preview: Professional;
  language: Language;
  saving: boolean;
  editor: ReactNode;
  serviceEditor: ReactNode;
  coverageEditor: ReactNode;
}) {
  const t = copy(language);
  const { user } = useAuth();
  const [active, setActive] = useState(0);
  const [gallery, setGallery] = useState<"work" | "all">("work");
  const [adding, setAdding] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [stats, setStats] = useState<MarketingPeriod>();
  const [reputation, setReputation] = useState<SeoWorkspace["reputation"]>();
  const [unavailable, setUnavailable] = useState(false);
  const live = person.publication === "published" && isUsProfessional(person);
  const publicHref = portalHref(
    "web",
    "/professionals/" + encodeURIComponent(person.id),
  );
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  useEffect(() => {
    const controller = { active: true };
    if (user?.professionalId !== person.id) return;
    const params = new URLSearchParams({ professional: person.id });
    Promise.allSettled([
      apiRequest<MarketingPeriod>(
        "/api/local-seo/analytics?" + params + "&days=30",
      ),
      apiRequest<SeoWorkspace>("/api/local-seo/workspace?" + params),
    ]).then(([analytics, profile]) => {
      if (!controller.active) return;
      if (analytics.status === "fulfilled") setStats(analytics.value);
      if (profile.status === "fulfilled")
        setReputation(profile.value.reputation);
      setUnavailable(
        analytics.status === "rejected" || profile.status === "rejected",
      );
    });
    return () => {
      controller.active = false;
    };
  }, [person.id, user?.professionalId]);
  const cover = profileCover(preview);
  const slides = [
    ...new Set(
      [cover, ...preview.portfolio.map((item) => item.image)].filter(Boolean),
    ),
  ];
  const slide = Math.min(active, slides.length - 1);
  const stamp = (value: string) =>
    new Date(value).toLocaleDateString(language, { dateStyle: "medium" });
  const score =
    reputation?.average == null ? "—" : number.format(reputation.average);
  const today = credentialDate();
  const verified = person.credentials.length
    ? Math.round(
        (100 *
          person.credentials.filter((item) => credentialIsVerified(item, today))
            .length) /
          person.credentials.length,
      )
    : 0;
  const checks = [
    [
      t("Foto de perfil personalizada", "Custom profile photo"),
      preview.publicProfile?.photoId ? 100 : 0,
    ],
    [
      t("Descripción del negocio", "Business description"),
      preview.bio[language]?.trim() ? 100 : 0,
    ],
    [
      t("Servicios y categoría", "Services and category"),
      preview.categoryId && preview.serviceIds.length ? 100 : 0,
    ],
    [
      t("Galería y proyectos", "Gallery and projects"),
      person.portfolio.length ? 100 : 0,
    ],
    [t("Licencias y seguros", "Licenses and insurance"), verified],
    [
      t("Reseñas publicadas", "Published reviews"),
      reputation?.count ? 100 : reputation ? 0 : null,
    ],
    [
      t("Zonas de cobertura", "Service areas"),
      preview.coverage.length ? 100 : 0,
    ],
    [
      t("Datos de contacto", "Contact details"),
      preview.publicProfile?.phone ||
      preview.publicProfile?.email ||
      preview.socialLinks?.whatsapp ||
      preview.socialLinks?.website
        ? 100
        : 0,
    ],
  ] as const;
  const scored = checks.flatMap(([, value]) => (value === null ? [] : [value]));
  const progress = Math.round(
    scored.reduce<number>((sum, item) => sum + item, 0) / scored.length,
  );
  const work = person.portfolio.filter((item) => item.kind !== "photo");
  const images = gallery === "work" ? work : person.portfolio;
  const whatsapp = socialContactUrl("whatsapp", preview.socialLinks?.whatsapp);
  const publicQuote = portalHref(
    "web",
    "/quote?" +
      new URLSearchParams({
        professional: person.id,
        service: person.serviceIds[0] ?? "",
      }),
  );
  async function copyProfile() {
    setShareOpen(true);
    setNotice("");
    try {
      await navigator.clipboard.writeText(publicHref);
      setNotice(t("Enlace copiado.", "Link copied."));
    } catch {
      setNotice(
        t("Selecciona el enlace para copiarlo.", "Select the link to copy it."),
      );
    }
  }
  return (
    <section className="cp-page pp-page">
      <header className="cp-title">
        <PiUserCircle aria-hidden="true" />
        <h1>{t("Perfil público", "Public profile")}</h1>
        {live && (
          <a
            className="cp-button"
            href={publicHref}
            target="_blank"
            rel="noreferrer"
          >
            {t("Vista pública", "Public listing")} <PiArrowSquareOut />
          </a>
        )}
      </header>
      <div className="pp-top">
        <Panel
          title={t("Vista previa del perfil", "Profile preview")}
          icon={<PiEye />}
          className="pp-preview"
        >
          <div id="public-profile-preview" className="cp-flow">
            <div className="pp-cover">
              {slides.length > 0 && (
                <PortfolioImage
                  src={slides[slide]}
                  library={person.portfolio}
                  live={live}
                  alt=""
                />
              )}
              {slides.length > 1 && (
                <>
                  <button
                    type="button"
                    className="cp-button"
                    aria-label={t("Imagen anterior", "Previous photo")}
                    onClick={() =>
                      setActive((slide + slides.length - 1) % slides.length)
                    }
                  >
                    <PiCaretLeft />
                  </button>
                  <button
                    type="button"
                    className="cp-button"
                    aria-label={t("Imagen siguiente", "Next photo")}
                    onClick={() => setActive((slide + 1) % slides.length)}
                  >
                    <PiCaretRight />
                  </button>
                  <small>
                    {slide + 1}/{slides.length}
                  </small>
                </>
              )}
            </div>
            <div className="pp-identity">
              <PortfolioImage
                alt=""
                src={profilePhoto(preview)}
                library={person.portfolio}
                live={live}
              />
              <div>
                <h3>
                  {preview.name || t("Nombre del negocio", "Business name")}
                </h3>
                <span className="pp-stars">
                  <PiStar /> {score} <small>({reputation?.count ?? 0})</small>
                </span>
                {person.vip && <span className="cp-badge">VIP</span>}
                <span
                  className="cp-badge"
                  data-phase={live ? "completed" : "planned"}
                >
                  {live
                    ? t("Ficha publicada", "Profile published")
                    : t("Pendiente de publicación", "Publication pending")}
                </span>
              </div>
            </div>
            <p>{preview.bio[language]}</p>
            <div className="cp-actions">
              <span className="cp-badge">
                {categoryName(preview.categoryId, language)}
              </span>
              {preview.serviceIds.slice(0, 3).map((id) => (
                <span className="cp-badge" key={id}>
                  {serviceName(id, language)}
                </span>
              ))}
            </div>
            <p>
              <PiMapPin aria-hidden="true" />{" "}
              {preview.coverage.join(" · ") || person.city}
            </p>
            <div className="cp-actions">
              <a
                className="cp-button cp-primary"
                href={live ? publicQuote : undefined}
                aria-disabled={!live}
              >
                {t("Solicitar presupuesto", "Request a quote")}
              </a>
              {preview.publicProfile?.phone && (
                <a
                  className="cp-button"
                  href={
                    "tel:" + preview.publicProfile.phone.replace(/[^+\d]/g, "")
                  }
                >
                  <PiPhone /> {t("Llamar", "Call")}
                </a>
              )}
              {whatsapp && (
                <a
                  className="cp-button pp-whatsapp"
                  href={whatsapp}
                  target="_blank"
                  rel="noreferrer"
                >
                  <PiWhatsappLogo /> WhatsApp
                </a>
              )}
            </div>
          </div>
        </Panel>
        <Panel
          title={t("Completitud del perfil", "Profile completeness")}
          icon={<PiCheckCircle />}
          className="pp-complete"
        >
          <div className="pp-score">
            <div
              className="cp-ring"
              style={{
                background: `conic-gradient(#3c991b ${progress}%, #e0e8e2 0)`,
              }}
            >
              <b>{progress}%</b>
            </div>
            <strong>
              {progress === 100
                ? t("Perfil completo", "Profile complete")
                : t(
                    "Tu perfil se puede completar",
                    "Your profile can be completed",
                  )}
            </strong>
          </div>
          <ul>
            {checks.map(([label, value]) => (
              <li key={label}>
                <PiCheckCircle
                  aria-hidden="true"
                  data-complete={value === 100}
                />
                <span>{label}</span>
                <small>{value === null ? "—" : value + "%"}</small>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="pp-editor">{editor}</div>
        <div className="cp-flow pp-actions">
          <Panel
            title={t("Servicios y categorías", "Services and categories")}
            icon={<PiFolderOpen />}
          >
            {serviceEditor}
          </Panel>
          <Panel
            title={t("Acciones rápidas", "Quick actions")}
            icon={<PiPencilSimple />}
          >
            <button
              type="button"
              className="cp-button"
              onClick={() => focusField("public-profile-editor")}
            >
              <PiPencilSimple /> {t("Editar perfil", "Edit profile")}
            </button>
            <button
              type="button"
              className="cp-button"
              onClick={() => focusField("public-profile-preview")}
            >
              <PiEye /> {t("Vista previa", "Preview")}
            </button>
            <button
              disabled={saving}
              type="submit"
              form="public-profile-editor"
              className="cp-button cp-primary"
            >
              {live
                ? t("Publicar cambios", "Publish changes")
                : t("Guardar cambios", "Save changes")}
            </button>
            <button
              disabled={!live}
              type="button"
              className="cp-button"
              onClick={() => void copyProfile()}
            >
              <PiShareNetwork /> {t("Compartir perfil", "Share profile")}
            </button>
            {shareOpen && live && (
              <label>
                {t("Enlace público", "Public link")}
                <input
                  readOnly
                  value={publicHref}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
            )}
            {notice && <p role="status">{notice}</p>}
            {!live && (
              <small>
                {t(
                  "La ficha estará visible en el marketplace cuando se publique.",
                  "The listing becomes visible in the marketplace once published.",
                )}
              </small>
            )}
          </Panel>
        </div>
      </div>
      <div className="pp-bottom">
        <Panel
          title={t("Galería y proyectos", "Gallery and projects")}
          icon={<PiImage />}
        >
          <div className="cp-actions">
            <button
              className="cp-button"
              aria-pressed={gallery === "work"}
              onClick={() => setGallery("work")}
            >
              {t("Proyectos", "Projects")} ({work.length})
            </button>
            <button
              className="cp-button"
              aria-pressed={gallery === "all"}
              onClick={() => setGallery("all")}
            >
              {t("Galería", "Gallery")} ({person.portfolio.length})
            </button>
            <button
              className="cp-button"
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              {adding
                ? t("Cerrar carga", "Close upload")
                : t("Agregar imagen", "Add photo")}
            </button>
          </div>
          {adding && (
            <AttachmentsPanel targetId={person.id} purpose="portfolio" />
          )}
          <div className="pp-gallery">
            {images.map((item) => (
              <figure key={item.id}>
                {live ? (
                  <a href={item.image} target="_blank" rel="noreferrer">
                    <PortfolioImage
                      src={item.image}
                      library={person.portfolio}
                      live
                      alt={item.title[language]}
                    />
                  </a>
                ) : (
                  <PortfolioImage
                    src={item.image}
                    library={person.portfolio}
                    live={false}
                    alt={item.title[language]}
                  />
                )}
                <figcaption>{item.title[language]}</figcaption>
              </figure>
            ))}
          </div>
          {!images.length && (
            <p>
              {t(
                "No hay imágenes en esta sección.",
                "There are no photos in this section.",
              )}
            </p>
          )}
        </Panel>
        <Panel
          title={t("Licencias y seguros", "Licenses and insurance")}
          icon={<PiShieldCheck />}
        >
          {live && (
            <ul className="pp-credentials">
              {person.credentials.map((item) => (
                <li key={item.id}>
                  <b>{item.name[language]}</b>
                  {credentialValidity(item, today).status === "expired"
                    ? <span className="eco-badge rejected">{t("Vencido", "Expired")}</span>
                    : credentialValidity(item, today).status === "upcoming"
                      ? <span className="eco-badge declared">{t("Por iniciar", "Not yet effective")}</span>
                      : <EvidenceBadge language={language} status={item.status} />}
                </li>
              ))}
            </ul>
          )}
          <a className="cp-button" href={base + "/credentials"}>
            {t("Gestionar documentos", "Manage documents")}
          </a>
        </Panel>
        <Panel
          title={t("Reseñas y reputación", "Reviews and reputation")}
          icon={<PiStar />}
        >
          <div className="pp-stars">
            <PiStar aria-hidden="true" /> <strong>{score}</strong> ·{" "}
            {reputation?.count ?? "—"} {t("reseñas", "reviews")}
          </div>
          <ul className="pp-rating">
            {[5, 4, 3, 2, 1].map((star) => {
              const count =
                reputation?.reviews.filter((review) => review.rating === star)
                  .length ?? 0;
              return (
                <li key={star}>
                  <span>{star} ★</span>
                  <progress
                    aria-label={star + " " + t("estrellas", "stars")}
                    max={reputation?.count || 1}
                    value={count}
                  />
                  <small>{count}</small>
                </li>
              );
            })}
          </ul>
          {(reputation?.reviews ?? []).slice(0, 2).map((review) => (
            <article className="pp-review" key={review.id}>
              <b>{review.rating}/5</b>
              <time>{stamp(review.createdAt)}</time>
              <p>{review.text}</p>
            </article>
          ))}
          <a className="cp-button" href={base + "/reviews"}>
            {t("Ver todas las reseñas", "View all reviews")}
          </a>
        </Panel>
        <Panel
          title={t("Cobertura y mapa", "Coverage and map")}
          icon={<PiMapPin />}
        >
          {person.location ? (
            <Suspense
              fallback={
                <p role="status">{t("Cargando mapa…", "Loading map…")}</p>
              }
            >
              <CoveragePreview
                key={person.location.latitude + ":" + person.location.longitude}
                {...person.location}
                approximate={person.location.precision !== "public"}
                title={person.name}
                language={language}
              />
            </Suspense>
          ) : (
            <p>
              {t(
                "Tu perfil no tiene un marcador público.",
                "Your profile has no public map marker.",
              )}
            </p>
          )}
          <ul className="pp-areas">
            {preview.coverage.map((item) => (
              <li key={item}>
                <PiCheckCircle aria-hidden="true" /> {item}
              </li>
            ))}
          </ul>
          {coverageEditor}
          <button
            type="button"
            className="cp-button"
            onClick={() => focusField("profile-coverage")}
          >
            {t("Editar cobertura", "Edit coverage")}
          </button>
        </Panel>
        <Panel
          title={t("SEO y descubrimiento", "SEO and discovery")}
          icon={<PiEye />}
        >
          <p>
            {t(
              "Actividad del perfil público · últimos 30 días",
              "Public listing activity · last 30 days",
            )}
          </p>
          <dl className="cp-facts">
            {(
              [
                ["views", t("Visitas al perfil", "Profile visits")],
                ["contacts", t("Clics en contacto", "Contact clicks")],
                ["requests", t("Solicitudes recibidas", "Requests received")],
              ] as const
            ).map(([key, label]) => {
              const current = stats?.points.reduce(
                (sum, point) => sum + (point[key] ?? 0),
                0,
              );
              const prior = stats?.previous.reduce(
                (sum, point) => sum + (point[key] ?? 0),
                0,
              );
              const delta =
                current !== undefined && prior
                  ? Math.round((100 * (current - prior)) / prior)
                  : null;
              return (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    <b>
                      {current === undefined ? "—" : number.format(current)}
                    </b>{" "}
                    {delta !== null && (
                      <small>
                        ({delta > 0 ? "+" : ""}
                        {delta}%)
                      </small>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
          {unavailable && (
            <small>
              {t(
                "Parte de la actividad no está disponible.",
                "Some activity is unavailable.",
              )}
            </small>
          )}
          <a className="cp-link" href={base + "/local-seo"}>
            {t("Abrir Marketing / SEO local", "Open Marketing / Local SEO")}
          </a>
        </Panel>
      </div>
    </section>
  );
}
import { credentialDate, credentialIsVerified, credentialValidity } from "@/domain/credentials";
