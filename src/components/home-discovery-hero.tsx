import { PiArrowRight } from "react-icons/pi";
import { SearchBar, type SearchBarProps } from "./search-bar";

export function DiscoveryHero({ search }: { search: SearchBarProps }) {
  const es = search.language === "es";
  const popular = [
    ["roofing", "Techos", "Roofing"],
    ["plumbing", "Plomería", "Plumbing"],
    ["hvac", "Climatización", "HVAC"],
    ["remodeling", "Renovación de cocina", "Kitchen renovation"],
    ["landscaping", "Jardinería", "Landscaping"],
  ];

  return (
    <section className="market-hero" aria-labelledby="hero-title">
      <img
        className="market-hero-photo"
        src="/images/home-connect-hero.webp"
        alt=""
        fetchPriority="high"
        width={2000}
        height={667}
      />
      <div className="site-container market-hero-content">
        <h1 id="hero-title">
          {es ? "Profesionales cerca de ti." : "Find local pros."}
          <br />
          {es ? "Construye con confianza." : "Build with confidence."}
        </h1>
        <p>
          {es
            ? "Descubre especialistas para tu hogar cerca de ti."
            : "Discover home service professionals in your community."}
        </p>
        <SearchBar {...search} compact showSubmitText />
        <div className="market-popular">
          <strong>{es ? "Búsquedas populares:" : "Popular searches:"}</strong>
          {popular.map(([id, spanish, english]) => (
            <a
              key={id}
              href={
                id === "remodeling"
                  ? "#/services/remodeling-1"
                  : `#/professionals?category=${id}`
              }
            >
              {es ? spanish : english}
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

export function HomeSectionLink({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
  return (
    <a className="market-section-link" href={href}>
      {children}
      <PiArrowRight aria-hidden="true" />
    </a>
  );
}
