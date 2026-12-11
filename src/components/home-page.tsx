import { useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DiscoveryHero } from "./home-discovery-hero";
import { HomeSubcategories } from "./home-subcategories";
import { UsAreaMap } from "@/components/ecosystem/us-area-map";
import { Input } from "@/components/ui/input";
import {
  PiArrowUpRight,
  PiChatCircleDots,
  PiCompass,
  PiHandshake,
  PiArrowRight,
  PiHardHat,
  PiHouseLine,
} from "react-icons/pi";
import { Button } from "@/components/ui/button";
import { BlurFade } from "@/components/ui/blur-fade";
import { GlowingEffect } from "@/components/ui/glowing-effect";
import { ProfessionalCard } from "@/components/professional-card";
import type { SearchBarProps } from "@/components/search-bar";
import { categoryIcon } from "@/components/category-icons";
import { ServiceBox } from "@/components/service-box";
import translations from "@/data/translations.json";
import { homeCategories, publicCategories, categoryName } from "@/data/catalog";
import { normalize, type Professional } from "@/domain/types";
import { SponsoredCampaigns } from "./sponsored-campaigns";
import { ContractorCarousel } from "./contractor-carousel";
import { CredentialOverview } from "./credential-overview";

const featuredTrades = ["roofing", "plumbing", "hvac", "flooring", "electrical"];

export function HomePage({
  search,
  professionals,
  onCategory,
  onProfile,
  onExplore,
  onQuote,
}: {
  search: SearchBarProps;
  professionals: { person: Professional; requests: number }[];
  onCategory: (id: string) => void;
  onProfile: (id: string) => void;
  onExplore: () => void;
  onQuote: () => void;
}) {
  const es = search.language === "es";
  const t = translations[search.language];
  const [family, setFamily] = useState("all");
  const [categoryQuery, setCategoryQuery] = useState("");
  const exterior = [
    "roofing",
    "landscaping",
    "trees",
    "fencing",
    "decks",
    "gutters",
    "siding",
    "pools",
    "pressure-washing",
  ];
  const systems = [
    "plumbing",
    "electrical",
    "hvac",
    "solar",
    "appliances",
    "septic",
  ];
  const catalog = homeCategories.filter(
    (c) =>
      normalize(`${c.name.es} ${c.name.en}`).includes(
        normalize(categoryQuery.trim()),
      ) &&
      (family === "all" ||
        (family === "outside"
          ? exterior.includes(c.id)
          : family === "systems"
            ? systems.includes(c.id)
            : !exterior.includes(c.id) && !systems.includes(c.id))),
  );
  const steps = [
    {
      icon: PiCompass,
      title: es ? "Cuéntanos qué imaginas" : "Tell us what you imagine",
      description: es
        ? "Una reparación pendiente o un cambio completo. Todo empieza con tu idea."
        : "A pending repair or a complete transformation. It all starts with your idea.",
    },
    {
      icon: PiChatCircleDots,
      title: es
        ? "Conoce a quien lo hará posible"
        : "Meet the people who can help",
      description: es
        ? "Explora especialidades, experiencia y perfiles. Encuentra tu conexión."
        : "Explore specialties, experience and profiles. Find your connection.",
    },
    {
      icon: PiHandshake,
      title: es ? "Da el siguiente paso" : "Take the next step",
      description: es
        ? "Describe tu proyecto y prepara una solicitud de presupuesto a tu medida."
        : "Describe your project and prepare a quote request that fits.",
    },
  ];
  return (
    <>
      <DiscoveryHero
        language={search.language}
        onExplore={onExplore}
        onQuote={onQuote}
      />
      <CredentialOverview language={search.language} className="site-container" />
      <section className="site-container home-featured-trades" aria-labelledby="home-featured-title">
        <h2 id="home-featured-title">
          {es ? "Encuentra al profesional ideal para tu proyecto" : "Find the right professional for your project"}
        </h2>
        <ul>
          {featuredTrades.flatMap((id) => publicCategories.filter((category) => category.id === id)).map((category) => (
            <li key={category.id}>
              <a href={`#/categories/${category.id}`}>
                <img src={category.image} alt="" width={480} height={260} loading="lazy" />
                <span>{category.name[search.language]}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      <section
        className="categories-section site-container rounded-2xl bg-white px-4 sm:px-6"
        aria-labelledby="category-title"
      >
        <div className="section-heading">
          <div>
            <h2 id="category-title">
              {es ? "Categorías de servicios" : "Service categories"}
            </h2>
          </div>
          <a className="text-link" href="#/areas">
            {es ? "Contratistas por zona" : "Contractors by area"}
            <PiArrowUpRight aria-hidden="true" />
          </a>
        </div>
        <Input
          type="search"
          aria-label={es ? "Filtrar categorías" : "Filter categories"}
          placeholder={es ? "Buscar una categoría…" : "Find a category…"}
          value={categoryQuery}
          onChange={(event) => setCategoryQuery(event.target.value)}
          className="mb-4 max-w-sm"
        />
        <Tabs value={family} onValueChange={setFamily} className="mb-6">
          <TabsList variant="line" className="max-w-full overflow-x-auto">
            <TabsTrigger value="all">{es ? "Todos" : "All"}</TabsTrigger>
            <TabsTrigger value="outside">
              {es ? "Exterior" : "Outside"}
            </TabsTrigger>
            <TabsTrigger value="inside">
              {es ? "Interior" : "Inside"}
            </TabsTrigger>
            <TabsTrigger value="systems">
              {es ? "Instalaciones" : "Systems"}
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="home-category-grid">
          {catalog.map((category) => (
            <ServiceBox
              key={category.id}
              icon={categoryIcon(category.id)}
              name={category.name[search.language]}
              onClick={() => onCategory(category.id)}
            />
          ))}
        </div>
        <p className="category-footnote" role="status">
          {catalog.length
            ? es
              ? `${catalog.length} de ${homeCategories.length} categorías`
              : `${catalog.length} of ${homeCategories.length} categories`
            : es
              ? "No hay categorías que coincidan con estos filtros."
              : "No categories match these filters."}
        </p>
      </section>
      <SponsoredCampaigns
        language={search.language}
        location={search.city}
      />
      <div className="site-container home-audiences">
        <a href="#/quote">
          <PiHouseLine className="home-audience-icon" aria-hidden="true" />
          <span>
            <strong>{es ? "Para propietarios" : "For homeowners"}</strong>
            <span>{es ? "Inicia un proyecto, compara contratistas y solicita cotizaciones." : "Start a project, compare contractors, and get quotes."}</span>
          </span>
          <PiArrowRight className="home-audience-arrow" aria-hidden="true" />
        </a>
        <a href="#/register?role=contractor">
          <PiHardHat className="home-audience-icon" aria-hidden="true" />
          <span>
            <strong>{es ? "Para contratistas" : "For contractors"}</strong>
            <span>{es ? "Registra tu empresa y conecta con propietarios de tu zona." : "Grow your business and connect with local homeowners."}</span>
          </span>
          <PiArrowRight className="home-audience-arrow" aria-hidden="true" />
        </a>
      </div>
      {professionals.length > 0 && (
        <ContractorCarousel
          title={es ? "Contratistas más cotizados" : "Most requested contractors"}
          subtitle={es ? "Ordenados por solicitudes de presupuesto recibidas." : "Ranked by quote requests received."}
          previousLabel={es ? "Contratistas anteriores" : "Previous contractors"}
          nextLabel={es ? "Contratistas siguientes" : "Next contractors"}
          sequence={professionals.map(({ person }) => person.id).join(",")}
          className="site-container home-requested-carousel"
          trackClassName="home-professional-grid"
        >
          {professionals.map(({ person, requests }) => (
            <div className="home-featured-contractor" key={person.id}>
              <ProfessionalCard
                person={person}
                language={search.language}
                category={categoryName(person.categoryId, search.language)}
                experience={t.experience}
                details={t.details}
                onOpen={() => onProfile(person.id)}
              />
              <p className="home-contractor-demand">
                {requests}{" "}
                {requests === 1
                  ? es
                    ? "solicitud de presupuesto"
                    : "quote request"
                  : es
                    ? "solicitudes de presupuesto"
                    : "quote requests"}
              </p>
            </div>
          ))}
        </ContractorCarousel>
      )}
      <HomeSubcategories language={search.language} />
      <section
        className="home-map-preview site-container us-home-map"
        aria-labelledby="home-area-title"
      >
        <div className="us-home-map-copy">
          <PiCompass aria-hidden="true" />
          <h2 id="home-area-title">
            {es ? "Explora el mapa de zonas" : "Explore the area map"}
          </h2>
          <p>
            {es
              ? "Encuentra profesionales en Estados Unidos por estado, ciudad o especialidad."
              : "Find professionals in the United States by state, city, or specialty."}
          </p>
          <Button asChild size="lg">
            <a href="#/areas">
              {es ? "Abrir mapa de zonas" : "Open area map"}
              <PiArrowUpRight />
            </a>
          </Button>
        </div>
        <UsAreaMap
          language={search.language}
          getHref={({ state }) => `#/areas?state=${state}`}
        />
      </section>
      <section
        id="how-it-works"
        className="how-section site-container"
        aria-labelledby="how-title"
      >
        <div className="how-image">
          <img
            src="/images/process.jpg"
            alt={
              es
                ? "Diseño arquitectónico y planos para preparar un proyecto"
                : "Architectural design and plans for a project"
            }
            loading="lazy"
          />
          <div className="how-image-caption">
            <span>
              {es
                ? "DE LA IDEA AL SIGUIENTE PASO"
                : "FROM IDEA TO THE NEXT STEP"}
            </span>
            <span>↗</span>
          </div>
        </div>
        <div className="how-content">
          <p className="eyebrow">
            {es
              ? "MENOS VUELTAS. MÁS CONEXIONES."
              : "LESS SEARCHING. MORE CONNECTING."}
          </p>
          <h2 id="how-title">
            {es ? (
              <>
                Hacerlo realidad
                <br />
                <em>empieza fácil.</em>
              </>
            ) : (
              <>
                Making it real
                <br />
                <em>starts simply.</em>
              </>
            )}
          </h2>
          <div className="how-steps">
            {steps.map(({ icon: Icon, title, description }, index) => (
              <BlurFade key={title} inView delay={index * 0.09}>
                <article className="how-step">
                  <span className="step-number">0{index + 1}</span>
                  <div>
                    <h3>
                      {title}
                      <Icon />
                    </h3>
                    <p>{description}</p>
                  </div>
                </article>
              </BlurFade>
            ))}
          </div>
          <button className="text-link" onClick={onQuote}>
            {es ? "Solicitar una cotización" : "Request a quote"}
            <PiArrowUpRight />
          </button>
        </div>
      </section>
      <section className="project-cta site-container">
        <div className="project-cta-inner">
          <GlowingEffect
            spread={40}
            glow
            disabled={false}
            proximity={100}
            inactiveZone={0.01}
            borderWidth={2}
            variant="white"
          />
          <div>
            <p className="eyebrow">
              {es ? "ESO QUE TIENES EN MENTE" : "THAT IDEA ON YOUR MIND"}
            </p>
            <h2>
              {es ? (
                <>
                  Que no se quede
                  <br />
                  en <em>“algún día”.</em>
                </>
              ) : (
                <>
                  Don’t leave it
                  <br />
                  for <em>“someday”.</em>
                </>
              )}
            </h2>
            <p className="cta-description">
              {es
                ? "Dale forma a tu idea. El primer paso es contarnos qué necesitas."
                : "Give your idea shape. The first step is telling us what you need."}
            </p>
            <Button onClick={onQuote} className="cta-button">
              {es ? "Empezar mi proyecto" : "Start my project"}
              <PiArrowUpRight />
            </Button>
          </div>
          <div className="cta-art" aria-hidden="true">
            <span className="cta-orbit orbit-one" />
            <span className="cta-orbit orbit-two" />
            <span className="cta-orbit orbit-three" />
            <PiArrowUpRight />
          </div>
          <span className="cta-bottom-note">
            {es
              ? "BUENAS CONEXIONES. NUEVOS COMIENZOS."
              : "GOOD CONNECTIONS. NEW BEGINNINGS."}
          </span>
        </div>
      </section>
    </>
  );
}
