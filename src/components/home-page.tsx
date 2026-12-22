import { useEffect, useRef } from "react";
import { PiArrowRight, PiMapPin } from "react-icons/pi";
import { categoryIcon } from "@/components/category-icons";
import { CredentialOverview } from "@/components/credential-overview";
import { publicCategories } from "@/data/catalog";
import { useStore } from "@/domain/store";
import { normalize, type Professional } from "@/domain/types";
import { isMarketplaceProfessional, matchesUsArea } from "@/domain/us-area";
import type { SearchBarProps } from "./search-bar";
import { DiscoveryHero, HomeSectionLink } from "./home-discovery-hero";
import { SponsoredCampaigns } from "./sponsored-campaigns";
import { HomeActivity, HomeownerGuides } from "./home-editorial";
import "@/styles/market-home.css";

const tradeIds = [
  "roofing",
  "plumbing",
  "hvac",
  "electrical",
  "painting",
  "landscaping",
  "flooring",
  "remodeling",
];
const projects = [
  {
    service: "roofing-2",
    photo: "roofing",
    es: "Reparación de techos",
    en: "Roof repair",
  },
  {
    service: "remodeling-1",
    photo: "remodeling-installation",
    es: "Renovación de cocinas",
    en: "Kitchen renovation",
  },
  {
    service: "remodeling-2",
    photo: "remodeling-care",
    es: "Renovación de baños",
    en: "Bathroom renovation",
  },
  {
    category: "landscaping",
    photo: "landscaping",
    es: "Jardinería",
    en: "Landscaping",
  },
];
const cities = [
  "Suwanee",
  "Duluth",
  "Lawrenceville",
  "Buford",
  "Norcross",
  "Lilburn",
];

function featuredProfessionals(people: Professional[], city: string) {
  const location = normalize(city.split(",")[0].trim());
  const rank = (person: Professional) =>
    location &&
    [person.city, ...person.coverage].some(
      (place) => normalize(place) === location,
    )
      ? 2
      : Number(
          matchesUsArea(person, { state: "GA", county: "gwinnett", city: "" }),
        );
  const eligible = people
    .filter(
      (person) =>
        person.publication === "published" && isMarketplaceProfessional(person),
    )
    .sort(
      (a, b) =>
        rank(b) - rank(a) ||
        b.rating - a.rating ||
        a.name.localeCompare(b.name),
    );
  const byTrade = tradeIds.slice(0, 3).flatMap((trade) => {
    const person = eligible.find((candidate) => candidate.categoryId === trade);
    return person ? [person] : [];
  });
  return [
    ...byTrade,
    ...eligible.filter((person) => !byTrade.includes(person)),
  ].slice(0, 3);
}

export function HomePage({
  search,
  showProjects,
}: {
  search: SearchBarProps;
  showProjects: boolean;
}) {
  const projectSection = useRef<HTMLElement>(null);
  useEffect(() => {
    if (showProjects)
      projectSection.current?.scrollIntoView({ block: "start" });
  }, [showProjects]);
  const { state } = useStore();
  const { language } = search;
  const es = language === "es";
  const featured = featuredProfessionals(state.professionals, search.city);

  return (
    <div className="market-home">
      <DiscoveryHero search={search} />
      <section
        className="site-container market-section market-services"
        aria-labelledby="market-service-title"
      >
        <div className="market-section-head">
          <h2 id="market-service-title">
            {es ? "Explora servicios para el hogar" : "Explore home services"}
          </h2>
          <HomeSectionLink href="#/categories">
            {es ? "Ver todos los servicios" : "View all services"}
          </HomeSectionLink>
        </div>
        <ul>
          {tradeIds.map((id) => {
            const category = publicCategories.find((item) => item.id === id);
            if (!category) return null;
            const Icon = categoryIcon(id);
            return (
              <li key={id}>
                <a href={`#/categories/${id}`}>
                  <Icon aria-hidden="true" />
                  {category.name[language]}
                </a>
              </li>
            );
          })}
        </ul>
      </section>
      <CredentialOverview
        language={language}
        className="site-container"
        linkToGuide
      />
      <HomeActivity language={language} searchCity={search.city} />
      <section
        className="site-container market-section market-featured"
        aria-labelledby="market-featured-title"
      >
        <h2 id="market-featured-title">
          {es
            ? "Profesionales destacados cerca de ti"
            : "Featured professionals near you"}
        </h2>
        {featured.length ? (
          <div className="market-featured-grid">
            {featured.map((person) => {
              const category = publicCategories.find(
                (item) => item.id === person.categoryId,
              );
              return (
                <article key={person.id}>
                  <a
                    className="market-profile"
                    href={`#/professionals/${person.id}`}
                  >
                    <img
                      src={
                        person.categoryId === "roofing"
                          ? "/CATEGORY_PICS/compatible/roofing-care.jpg"
                          : category?.image || person.img
                      }
                      alt=""
                      loading="lazy"
                      width={640}
                      height={300}
                    />
                    <div className="market-profile-copy">
                      <h3>{person.name}</h3>
                      <div>
                        <span>
                          <PiMapPin aria-hidden="true" />
                          {[
                            person.city,
                            person.region === "Georgia" ? "GA" : person.region,
                          ]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                        <span className="market-section-link">
                          {es ? "Ver perfil" : "View profile"}{" "}
                          <PiArrowRight aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                  </a>
                </article>
              );
            })}
          </div>
        ) : (
          <HomeSectionLink href="#/professionals">
            {es ? "Explorar el directorio" : "Explore the directory"}
          </HomeSectionLink>
        )}
      </section>
      <SponsoredCampaigns language={language} location={search.city} />
      <section
        id="home-projects"
        ref={projectSection}
        className="site-container market-section market-projects"
        aria-labelledby="market-project-title"
      >
        <div className="market-section-head">
          <h2 id="market-project-title">
            {es ? "Proyectos populares para el hogar" : "Popular home projects"}
          </h2>
          <HomeSectionLink href="#/quote">
            {es ? "Publicar un proyecto" : "Post a project"}
          </HomeSectionLink>
        </div>
        <div className="market-project-grid">
          {projects.map((project) => (
            <a
              key={project.photo}
              href={
                project.service
                  ? `#/services/${project.service}`
                  : `#/categories/${project.category}`
              }
            >
              <img
                src={`/CATEGORY_PICS/compatible/${project.photo}.jpg`}
                alt=""
                loading="lazy"
                width={470}
                height={312}
              />
              <span>{project[language]}</span>
            </a>
          ))}
        </div>
      </section>
      <HomeownerGuides language={language} />
      <section
        className="site-container market-cities"
        aria-labelledby="market-city-title"
      >
        <h2 id="market-city-title">
          {es ? "Explora por ciudad" : "Explore by city"}
        </h2>
        <ul>
          {cities.map((city) => (
            <li key={city}>
              <a
                href={`#/professionals?us=1&state=GA&areaCity=${city.toLowerCase()}-ga`}
              >
                {city}, GA
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
