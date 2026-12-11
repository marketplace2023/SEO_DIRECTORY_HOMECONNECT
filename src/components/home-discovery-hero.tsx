import { PiArrowRight } from "react-icons/pi";
import type { Language } from "@/domain/types";

export function DiscoveryHero({ language, onExplore, onQuote }: {
  language: Language;
  onExplore: () => void;
  onQuote: () => void;
}) {
  const es = language === "es";
  return (
    <section className="home-welcome" aria-labelledby="hero-title">
      <div className="site-container home-welcome-inner">
        <div className="home-welcome-copy">
          <h1 id="hero-title">
            {es ? "Empieza tu proyecto con contratistas locales " : "Start your home project with trusted local "}
            <span>{es ? "de confianza." : "contractors."}</span>
          </h1>
          <p>{es
            ? "Encuentra profesionales, consulta sus credenciales y solicita cotizaciones para tu próximo proyecto."
            : "Find professionals, check business credentials, and request quotes for your next project."}</p>
          <div className="home-welcome-actions">
            <button type="button" className="home-quote-action" onClick={onQuote}>
              {es ? "Cuéntanos tu proyecto" : "Tell us about your project"}
            </button>
            <button type="button" className="home-directory-action" onClick={onExplore}>
              {es ? "Encontrar contratistas" : "Find contractors"}
              <PiArrowRight aria-hidden="true" />
            </button>
          </div>
        </div>
        <img className="home-welcome-image" src="/images/home-project.webp" width={1200} height={675}
          fetchPriority="high" alt={es
            ? "Un contratista y una propietaria revisan su proyecto en una tableta"
            : "A contractor and a homeowner review a project on a tablet"} />
      </div>
    </section>
  );
}
