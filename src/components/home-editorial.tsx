import { useEffect, useState } from "react";
import { PiArrowRight, PiChats, PiMapPin, PiStarFill } from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { ContractorFavorite } from "@/components/professional-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { categoryName } from "@/data/catalog";
import { featuredGuides } from "@/data/homeowner-guides";
import { profileCover } from "@/domain/public-profile";
import type { PublicReview } from "@/domain/reputation";
import { useStore } from "@/domain/store";
import type { Language } from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { HomeSectionLink } from "./home-discovery-hero";

export function HomeownerGuides({ language }: { language: Language }) {
  const es = language === "es";
  return (
    <section className="market-guides" aria-labelledby="market-guides-title">
      <div className="site-container market-section">
        <div className="market-section-head">
          <div>
            <h2 id="market-guides-title">
              {es ? "Guías para cuidar tu hogar" : "Home care guides"}
            </h2>
            <p>
              {es
                ? "Prepara tu proyecto, compara presupuestos y decide qué preguntar antes de contratar."
                : "Plan your project, compare quotes, and know what to ask before hiring."}
            </p>
          </div>
          <Button asChild variant="outline" className="market-guide-index">
            <a href="#/resources">
              {es ? "Ver todos los artículos" : "View all articles"}
              <PiArrowRight aria-hidden="true" />
            </a>
          </Button>
        </div>
        <div className="market-guide-grid">
          {featuredGuides.map((guide) => (
            <article key={guide.id}>
              <a href={`#/resources/${guide.id}`}>
                <img
                  src={guide.image}
                  width={640}
                  height={360}
                  alt=""
                  loading="lazy"
                />
                <div className="market-editorial-copy">
                  <p className="market-editorial-category">
                    {categoryName(guide.category!, language)}
                  </p>
                  <h3>{guide.title[language]}</h3>
                  <p>{guide.intro[language]}</p>
                  <span className="market-section-link">
                    {es ? "Leer artículo" : "Read article"}
                    <PiArrowRight aria-hidden="true" />
                  </span>
                </div>
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

const activityScopes = [
  ["community", "Comunidad", "Community"],
  ["nearby", "Cerca de ti", "Nearby"],
  ["favorites", "Favoritos", "Favorites"],
] as const;
type ActivityScope = (typeof activityScopes)[number][0];
type ActivityReview = PublicReview & { professionalId: string };
type ActivityResult = { reviews: ActivityReview[]; error?: boolean };

export function HomeActivity({
  language,
  searchCity,
}: {
  language: Language;
  searchCity: string;
}) {
  const [scope, setScope] = useState<ActivityScope>("community");
  const [location, setLocation] = useState("");
  const [locationQuery, setLocationQuery] = useState<string>();
  const es = language === "es";
  const nearby = locationQuery ?? (searchCity.trim() || "Gwinnett, GA");
  const activeLocation = scope === "nearby" ? nearby : "";
  const { user } = useAuth();
  const { state } = useStore();
  const favoritesVersion =
    scope === "favorites" ? state.favorites.join(",") : "";
  return (
    <section
      className="site-container market-section market-activity"
      aria-labelledby="market-activity-title"
    >
      <h2 id="market-activity-title">
        {es ? "Actividad reciente" : "Recent activity"}
      </h2>
      <Tabs
        value={scope}
        onValueChange={(value) => setScope(value as ActivityScope)}
      >
        <TabsList
          variant="line"
          aria-label={es ? "Filtrar actividad" : "Filter activity"}
        >
          {activityScopes.map(([id, spanish, english]) => (
            <TabsTrigger key={id} value={id}>
              {es ? spanish : english}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent key={scope} value={scope}>
          {scope === "nearby" && (
            <form
              className="market-activity-location"
              onSubmit={(event) => {
                event.preventDefault();
                setLocationQuery(location.trim() || undefined);
              }}
            >
              <label htmlFor="market-activity-location">
                {es ? "Ciudad o código postal" : "City or ZIP code"}
              </label>
              <div>
                <Input
                  id="market-activity-location"
                  value={location}
                  placeholder={nearby}
                  maxLength={100}
                  onChange={(event) => setLocation(event.target.value)}
                />
                <Button className="market-orange-action" type="submit">
                  {es ? "Aplicar" : "Apply"}
                </Button>
              </div>
              <p>
                {es ? "Actividad en" : "Activity in"} {nearby}
              </p>
            </form>
          )}
          {scope === "favorites" && user?.role !== "owner" && user?.role !== "contractor" ? (
            <div className="market-activity-empty">
              <p>
                {es
                  ? "Accede como cliente para ver la actividad de tus contratistas favoritos."
                  : "Sign in as a customer to see recent activity from your favorite contractors."}
              </p>
              {!user && (
                <HomeSectionLink href="#/login">
                  {es ? "Iniciar sesión" : "Log in"}
                </HomeSectionLink>
              )}
            </div>
          ) : (
            <ActivityFeed
              key={JSON.stringify([
                scope,
                activeLocation,
                favoritesVersion,
                user?.id,
              ])}
              language={language}
              scope={scope}
              location={activeLocation}
            />
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}

function ActivityFeed({
  language,
  scope,
  location,
}: {
  language: Language;
  scope: ActivityScope;
  location: string;
}) {
  const es = language === "es";
  const { state } = useStore();
  const [result, setResult] = useState<ActivityResult>();
  const [retry, setRetry] = useState(0);
  const [limit, setLimit] = useState(3);
  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ scope });
    if (location) params.set("location", location);
    void apiRequest<{ reviews: ActivityReview[] }>(
      `/api/public/review-activity?${params}`,
    )
      .then((data) => {
        if (active) setResult(data);
      })
      .catch(() => {
        if (active) setResult({ reviews: [], error: true });
      });
    return () => {
      active = false;
    };
  }, [location, retry, scope]);

  if (!result)
    return (
      <p className="market-activity-empty" role="status">
        {es ? "Cargando actividad…" : "Loading activity…"}
      </p>
    );
  if (result.error)
    return (
      <div className="market-activity-empty">
        <p role="alert">
          {es
            ? "No se pudo cargar la actividad."
            : "Activity could not be loaded."}
        </p>
        <Button
          variant="outline"
          onClick={() => {
            setResult(undefined);
            setRetry(retry + 1);
          }}
        >
          {es ? "Reintentar" : "Try again"}
        </Button>
      </div>
    );

  const people = new Map(
    state.professionals.map((person) => [person.id, person]),
  );
  const entries = result.reviews.flatMap((review) => {
    const person = people.get(review.professionalId);
    return person?.publication === "published" ? [{ review, person }] : [];
  });
  const dateFormat = new Intl.DateTimeFormat(es ? "es-US" : "en-US", {
    dateStyle: "medium",
  });
  if (!entries.length)
    return (
      <div className="market-activity-empty">
        <PiChats aria-hidden="true" />
        <p>
          {scope === "favorites"
            ? es
              ? "Aún no hay reseñas recientes de tus favoritos."
              : "There are no recent reviews from your favorites yet."
            : es
              ? "Aún no hay reseñas recientes para esta selección."
              : "There are no recent reviews for this selection yet."}
        </p>
        <HomeSectionLink href="#/professionals">
          {es ? "Explorar perfiles" : "Explore profiles"}
        </HomeSectionLink>
      </div>
    );
  return (
    <>
      <div className="market-activity-grid">
        {entries.slice(0, limit).map(({ review, person }) => {
          const profile = `#/professionals/${encodeURIComponent(person.id)}`;
          const cover = profileCover(person);
          const hasGallery = person.portfolio.length > 0;
          return (
            <article key={review.id}>
              <div className="market-activity-meta">
                <span>
                  {review.authorName ||
                    (es ? "Cliente de Home Connect" : "Home Connect customer")}
                </span>
                <time dateTime={review.createdAt}>
                  {dateFormat.format(new Date(review.createdAt))}
                </time>
              </div>
              <a
                href={hasGallery ? `${profile}?portfolio=1` : profile}
                className="market-activity-photo"
                aria-label={`${hasGallery
                  ? (es ? "Ver galería" : "View gallery")
                  : (es ? "Ver perfil" : "View profile")} · ${person.name}`}
              >
                <img
                  src={cover}
                  width={640}
                  height={360}
                  alt=""
                  loading="lazy"
                />
                {hasGallery && (
                  <span>{es ? "Ver galería" : "View gallery"} <PiArrowRight aria-hidden="true" /></span>
                )}
              </a>
              <div className="market-editorial-copy">
                <h3>
                  <a href={profile}>{person.name}</a>
                </h3>
                <p className="market-activity-place">
                  <PiMapPin aria-hidden="true" />
                  {person.city} · {categoryName(person.categoryId, language)}
                </p>
                <div className="market-rating">
                  <PiStarFill aria-hidden="true" />
                  {review.rating}/5
                  {review.sample && (
                    <small>{es ? "Reseña ficticia" : "Sample review"}</small>
                  )}
                  {!review.sample && review.verifiedInteraction && (
                    <small>
                      {es ? "Proyecto verificado" : "Verified project"}
                    </small>
                  )}
                </div>
                <p className="market-activity-review">{review.text}</p>
                <div className="market-activity-actions">
                  <HomeSectionLink href={`${profile}?review=1`}>
                    {es ? "Ver reseñas" : "View reviews"}
                  </HomeSectionLink>
                  <ContractorFavorite
                    id={person.id}
                    name={person.name}
                    language={language}
                  />
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {entries.length > limit && (
        <Button
          variant="outline"
          className="market-activity-more"
          onClick={() => setLimit(limit + 3)}
        >
          {es ? "Ver más actividad" : "Show more activity"}
        </Button>
      )}
    </>
  );
}
