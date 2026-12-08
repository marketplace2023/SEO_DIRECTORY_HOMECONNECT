import { useMarketplaceOperations } from "@/lib/marketplace-operations";
import { useStore } from "@/domain/store";
import { categoryName } from "@/data/catalog";
import translations from "@/data/translations.json";
import { ProfessionalCard } from "./professional-card";

export function SponsoredCampaigns({
  language,
  location,
  onProfile,
}: {
  language: "es" | "en";
  location: string;
  onProfile: (id: string) => void;
}) {
  const { ads } = useMarketplaceOperations(location, "marketplace");
  const { state } = useStore();
  const t = translations[language];
  const items = ads.flatMap((ad) => {
    const person = state.professionals.find(
      (entry) =>
        entry.id === ad.professionalId && entry.publication === "published",
    );
    return person ? [{ ad, person }] : [];
  });
  if (!items.length) return null;
  const label = language === "es" ? "Contratistas patrocinados" : "Sponsored contractors";
  const sponsored = language === "es" ? "Patrocinado" : "Sponsored";
  return (
    <section className="professionals-section" aria-labelledby="home-sponsored-title">
      <div className="site-container">
        <div className="section-heading">
          <h2 id="home-sponsored-title">{label}</h2>
        </div>
        <div className="home-professional-grid professional-grid">
          {items.map(({ ad, person }) => (
            <div className="home-featured-contractor" key={ad.id}>
              <ProfessionalCard
                person={person}
                language={language}
                category={categoryName(person.categoryId, language)}
                experience={t.experience}
                details={t.details}
                onOpen={() => onProfile(person.id)}
              />
              <p className="home-contractor-demand">
                <strong>{sponsored}</strong> · {ad.title}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
