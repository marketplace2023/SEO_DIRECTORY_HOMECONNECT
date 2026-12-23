import {
  PiCheckCircleFill,
  PiMapPin,
  PiSealCheckFill,
  PiStarFill,
} from "react-icons/pi";
import { categoryName } from "@/data/catalog";
import { useStore } from "@/domain/store";
import { money, type Language, type Professional } from "@/domain/types";
import type { AiAnswer } from "@/domain/ai-mode";
import { navigate } from "@/lib/navigation";

const verified = (person: Professional) =>
  person.credentials.filter((c) => c.status === "verified").length;

export function useProfessionals(ids: string[]) {
  const { state } = useStore();
  return ids
    .map((id) => state.professionals.find((person) => person.id === id))
    .filter((person): person is Professional => !!person);
}

export function ProfessionalResults({
  ids,
  language,
  selected,
  onToggle,
}: {
  ids: string[];
  language: Language;
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const people = useProfessionals(ids);
  const es = language === "es";
  if (!people.length) return null;
  return (
    <div className="ai-results" role="list">
      {people.map((person) => {
        const checked = selected.includes(person.id);
        return (
          <article
            key={person.id}
            role="listitem"
            className={`ai-card${checked ? " is-selected" : ""}`}
          >
            <div className="ai-card-media">
              <img src={person.img} alt="" loading="lazy" />
              <label className="ai-card-select">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggle(person.id)}
                />
                {es ? "Seleccionar" : "Select"}
              </label>
            </div>
            <div className="ai-card-body">
              <span className="ai-card-category">
                {categoryName(person.categoryId, language)}
              </span>
              <h3>{person.name}</h3>
              <p className="ai-card-meta">
                <PiMapPin aria-hidden="true" />
                {person.city}, {person.region}
              </p>
              <p className="ai-card-facts">
                <span>
                  <PiStarFill aria-hidden="true" className="ai-star" />
                  {person.rating.toFixed(1)}
                </span>
                <span>
                  {person.years} {es ? "años" : "years"}
                </span>
                {verified(person) > 0 && (
                  <span className="ai-verified">
                    <PiSealCheckFill aria-hidden="true" />
                    {verified(person)} {es ? "verif." : "verified"}
                  </span>
                )}
              </p>
              <div className="ai-card-actions">
                <button
                  type="button"
                  className="ai-button-outline"
                  onClick={() => navigate(`/professionals/${person.id}`)}
                >
                  {es ? "Ver perfil" : "View profile"}
                </button>
                <button
                  type="button"
                  className="ai-button-dark"
                  onClick={() =>
                    navigate(
                      "/quote",
                      new URLSearchParams({ professional: person.id }),
                    )
                  }
                >
                  {es ? "Presupuesto" : "Get a quote"}
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function ComparisonTable({
  comparison,
  language,
}: {
  comparison: NonNullable<AiAnswer["comparison"]>;
  language: Language;
}) {
  const { state } = useStore();
  const people = useProfessionals(comparison.professionalIds);
  const es = language === "es";
  const proposals = (id: string) =>
    state.proposals.filter((p) => p.professionalId === id);
  const showProposals = people.some((p) => proposals(p.id).length);
  if (people.length < 2) return null;
  return (
    <section className="ai-comparison">
      <h3>{comparison.title}</h3>
      {comparison.recommendation && (
        <p className="ai-recommendation">
          <PiCheckCircleFill aria-hidden="true" />
          <span>{comparison.recommendation}</span>
        </p>
      )}
      <div className="ai-table-wrap">
        <table className="ai-table">
          <thead>
            <tr>
              <th>{es ? "Profesional" : "Professional"}</th>
              <th>{es ? "Valoración" : "Rating"}</th>
              <th>{es ? "Experiencia" : "Experience"}</th>
              <th>{es ? "Credenciales" : "Credentials"}</th>
              <th>{es ? "Cobertura" : "Coverage"}</th>
              {showProposals && <th>{es ? "Propuestas" : "Proposals"}</th>}
              <th>{es ? "Análisis IA" : "AI notes"}</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => {
              const offers = proposals(person.id);
              return (
                <tr key={person.id}>
                  <td>
                    <button
                      type="button"
                      className="ai-link"
                      onClick={() => navigate(`/professionals/${person.id}`)}
                    >
                      {person.name}
                    </button>
                    <small>{categoryName(person.categoryId, language)}</small>
                  </td>
                  <td>
                    <PiStarFill aria-hidden="true" className="ai-star" />{" "}
                    {person.rating.toFixed(1)}/5
                  </td>
                  <td>
                    {person.years} {es ? "años" : "years"}
                  </td>
                  <td>
                    {verified(person)}/{person.credentials.length}{" "}
                    {es ? "verificadas" : "verified"}
                  </td>
                  <td>
                    {[person.city, ...person.coverage]
                      .filter((v, i, all) => all.indexOf(v) === i)
                      .slice(0, 3)
                      .join(", ")}
                  </td>
                  {showProposals && (
                    <td>
                      {offers.length
                        ? offers
                            .map(
                              (p) =>
                                `${money(p.amount, language)} · ${p.days} ${es ? "días" : "days"}`,
                            )
                            .join("; ")
                        : "—"}
                    </td>
                  )}
                  <td>
                    {comparison.notes.find(
                      (n) => n.professionalId === person.id,
                    )?.note || "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ai-footnote">
        {es
          ? "Valoraciones, credenciales y cobertura provienen de las fichas del sitio (datos de muestra). Las propuestas solo aparecen cuando tu cuenta puede verlas."
          : "Ratings, credentials and coverage come from site profiles (sample data). Proposals appear only when your account can see them."}
      </p>
    </section>
  );
}
