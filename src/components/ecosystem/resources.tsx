import { PiArrowLeft, PiArrowUpRight } from "react-icons/pi";
import type { Language } from "@/domain/types";
import { guides } from "@/data/homeowner-guides";
import { Button } from "@/components/ui/button";
import { navigate } from "@/lib/navigation";
import { PageTitle, Panel, copy } from "./primitives";
import { Missing } from "./public-pages";

export function Resources({
  language,
  id,
}: {
  language: Language;
  id?: string;
}) {
  const t = copy(language);
  const guide = guides.find((g) => g.id === id);
  if (id && !guide) return <Missing language={language} />;
  return guide ? (
    <>
      <button className="eco-back" onClick={() => navigate("/resources")}>
        <PiArrowLeft />
        {t("Volver a las guías", "Back to guides")}
      </button>
      <div className="guide-detail">
        <PageTitle
          eyebrow={t("IDEAS PARA EMPEZAR", "IDEAS TO GET STARTED")}
          title={guide.title[language]}
          description={guide.intro[language]}
        />
        <img src={guide.image} alt={guide.title[language]} />
        <Panel title={t("Paso a paso", "Step by step")}>
          <ol className="guide-steps">
            {guide.steps.map((step, i) => (
              <li key={i}>
                <span>0{i + 1}</span>
                <p>{step[language]}</p>
              </li>
            ))}
          </ol>
        </Panel>
        {guide.category && (
          <div className="eco-actions">
            <Button asChild className="market-orange-action">
              <a
                href={`#/quote?${new URLSearchParams(
                  guide.service
                    ? { service: guide.service }
                    : { category: guide.category },
                )}`}
              >
                {t("Solicitar presupuesto", "Request a quote")}
                <PiArrowUpRight aria-hidden="true" />
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={`#/professionals?category=${guide.category}`}>
                {t("Ver profesionales", "Find professionals")}
              </a>
            </Button>
          </div>
        )}
      </div>
    </>
  ) : (
    <>
      <PageTitle
        eyebrow={t("UN POCO DE CONTEXTO", "A LITTLE CONTEXT")}
        title={t("Buenas ideas para empezar.", "Good ideas to get started.")}
        description={t(
          "Guías breves para preparar tu proyecto y explorar el ecosistema.",
          "Short guides to prepare your project and explore the ecosystem.",
        )}
      />
      <div className="guide-grid">
        {guides.map((g) => (
          <button
            key={g.id}
            className="guide-card"
            onClick={() => navigate(`/resources/${g.id}`)}
          >
            <img src={g.image} alt={g.title[language]} />
            <div>
              <h2>{g.title[language]}</h2>
              <p>{g.intro[language]}</p>
              <span className="text-link">
                {t("Leer guía", "Read guide")}
                <PiArrowUpRight />
              </span>
            </div>
          </button>
        ))}
      </div>
    </>
  );
}
