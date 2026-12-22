import { useState, useEffect } from "react";
import {
  PiScales,
  PiHeart,
  PiHeartFill,
  PiTrash,
  PiMapPin,
  PiStar,
  PiShieldCheck,
  PiClock,
  PiCalendar,
  PiCertificate,
  PiLightning,
  PiStack,
  PiTag,
  PiChatDots,
  PiBriefcase,
  PiPlus,
  PiX,
  PiSealCheckFill,
} from "react-icons/pi";
import { categoryName, services } from "@/data/catalog";
import { useStore } from "@/domain/store";
import { isMarketplaceProfessional } from "@/domain/us-area";
import {
  evidenceNames,
  type Professional,
  type Language,
} from "@/domain/types";
import { apiRequest } from "@/lib/http";
import { navigate, type Route } from "@/lib/navigation";
import { copy } from "./primitives";
import "./owner-compare.css";

export function ReviewCount({ id, language }: { id: string; language: Language }) {
  const [count, setCount] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    apiRequest<{ reviews: unknown[] }>(
      "/api/reviews?professional=" + encodeURIComponent(id),
    )
      .then((r) => {
        if (active) setCount(r.reviews.length);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id]);
  return (
    <>{failed ? copy(language)("Sin datos", "Unavailable") : (count ?? "…")}</>
  );
}
const keys = ["first", "second", "third"];
export function CompareProfessionals({
  route,
  language,
  favoritesOnly = false,
}: {
  route: Route;
  language: Language;
  favoritesOnly?: boolean;
}) {
  const { state, send } = useStore(),
    t = copy(language);
  const available = state.professionals.filter(
    (p) =>
      p.publication === "published" &&
      isMarketplaceProfessional(p) &&
      (!favoritesOnly || state.favorites.includes(p.id)),
  );
  const hasSelection = keys.some((k) => route.params.has(k));
  const chosen = keys.map((k, i) =>
    hasSelection
      ? available.find((p) => p.id === route.params.get(k))
      : available[i],
  );
  function select(slot: number, id: string) {
    const params = new URLSearchParams();
    keys.forEach((key, i) =>
      params.set(key, i === slot ? id : (chosen[i]?.id ?? "")),
    );
    navigate(route.path, params);
  }
  const confirm = t("A consultar", "Ask contractor");
  const criteria = [
    {
      icon: PiStar,
      label: t("Calificación del perfil", "Profile rating"),
      value: (p: Professional) => (
        <strong className="oc-rating">★ {p.rating.toFixed(1)} / 5</strong>
      ),
    },
    {
      icon: PiChatDots,
      label: t("Número de reseñas", "Review count"),
      value: (p: Professional) => (
        <ReviewCount key={p.id} id={p.id} language={language} />
      ),
    },
    {
      icon: PiBriefcase,
      label: t("Experiencia", "Experience"),
      value: (p: Professional) => p.years + " " + t("años", "years"),
    },
    {
      icon: PiShieldCheck,
      label: t("Licencias y seguros", "Licenses and insurance"),
      value: (p: Professional) =>
        p.credentials
          .filter((c) =>
            /licen|insurance|seguro/i.test(c.name.es + " " + c.name.en),
          )
          .map(
            (c) => c.name[language] + " · " + evidenceNames[c.status][language],
          )
          .join(", ") || t("Sin registrar", "Not listed"),
    },
    {
      icon: PiStack,
      label: t("Servicios ofrecidos", "Services offered"),
      value: (p: Professional) =>
        services
          .filter((s) => p.serviceIds.includes(s.id))
          .map((s) => s.name[language])
          .join(", ") || categoryName(p.categoryId, language),
    },
    {
      icon: PiMapPin,
      label: t("Área de cobertura", "Service area"),
      value: (p: Professional) => p.coverage.join(", ") || p.city,
    },
    {
      icon: PiTag,
      label: t("Precio estimado", "Estimated price"),
      value: () => t("Según presupuesto", "By quote"),
    },
    {
      icon: PiClock,
      label: t("Plazo de ejecución", "Project duration"),
      value: () => t("Según proyecto", "Project specific"),
    },
    {
      icon: PiCalendar,
      label: t("Disponibilidad", "Availability"),
      value: () => confirm,
    },
    {
      icon: PiCertificate,
      label: t("Garantía de trabajo", "Work warranty"),
      value: () => confirm,
    },
    {
      icon: favoritesOnly ? PiMapPin : PiLightning,
      label: favoritesOnly
        ? t("Distancia a tu ubicación", "Distance from you")
        : t("Respuesta promedio", "Average response time"),
      value: () =>
        favoritesOnly
          ? t("Sin ubicación de origen", "Origin not provided")
          : t("Sin datos", "Unavailable"),
    },
  ];
  const title = favoritesOnly
    ? t("Comparar favoritos", "Compare favorites")
    : t("Comparar perfiles de contratistas", "Compare contractor profiles");
  const searchLink = (
    <a className="oc-find" href={route.path === "/favorites" ? "#/professionals" : "#/workspace/owner/search"}>
      {t("Buscar contratistas", "Find contractors")} →
    </a>
  );
  if (favoritesOnly && !available.length)
    return (
      <section className="oc-empty">
        <PiHeart />
        <h2>{t("Aún no tienes favoritos", "No favorites yet")}</h2>
        <p>
          {t(
            "Marca el corazón de un contratista para añadirlo aquí y comparar hasta tres perfiles.",
            "Select the heart on a contractor to add them here and compare up to three profiles.",
          )}
        </p>
        {searchLink}
      </section>
    );
  return (
    <section className="owner-compare">
      <div
        className="oc-scroll"
        role="region"
        aria-label={t("Comparación de contratistas", "Contractor comparison")}
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th className="oc-intro" scope="col">
                {favoritesOnly ? <PiHeart /> : <PiScales />}
                <h2>{title}</h2>
                <p>
                  {favoritesOnly
                    ? t(
                        "Compara hasta tres de tus contratistas favoritos para elegir a quién pedir presupuesto.",
                        "Compare up to three favorite contractors and choose who to ask for a quote.",
                      )
                    : t(
                        "Elige hasta tres profesionales y compara sus servicios, experiencia y credenciales.",
                        "Choose up to three professionals to compare services, experience and credentials.",
                      )}
                </p>
                {favoritesOnly && searchLink}
              </th>
              {chosen.map((p, i) => (
                <th scope="col" key={i}>
                  <div className="oc-card">
                    {p ? (
                      <>
                        <div className="oc-photo">
                          <img src={p.img} alt="" />
                          <button
                            aria-label={
                              favoritesOnly
                                ? t(
                                    "Retirar de favoritos: ",
                                    "Remove from favorites: ",
                                  ) + p.name
                                : t("Quitar a ", "Remove ") + p.name
                            }
                            title={
                              favoritesOnly
                                ? t(
                                    "Retirar de favoritos",
                                    "Remove from favorites",
                                  )
                                : t(
                                    "Quitar de la comparación",
                                    "Remove from comparison",
                                  )
                            }
                            onClick={() =>
                              favoritesOnly
                                ? send({
                                    type: "favorite",
                                    professionalId: p.id,
                                  })
                                : select(i, "")
                            }
                          >
                            {favoritesOnly ? <PiHeartFill /> : <PiX />}
                          </button>
                          {p.credentials.some(
                            (c) => c.status === "verified",
                          ) && (
                            <span>
                              <PiSealCheckFill />
                              {t(
                                "Credencial verificada",
                                "Verified credential",
                              )}
                            </span>
                          )}
                        </div>
                        <div className="oc-person">
                          <strong>{p.name}</strong>
                          <small>
                            <PiMapPin />
                            {p.city}, {p.region}
                          </small>
                          {favoritesOnly && (
                            <button
                              className="oc-exclude"
                              aria-label={
                                t(
                                  "Quitar de la comparación: ",
                                  "Remove from comparison: ",
                                ) + p.name
                              }
                              title={t(
                                "Quitar de la comparación",
                                "Remove from comparison",
                              )}
                              onClick={() => select(i, "")}
                            >
                              <PiTrash />
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="oc-placeholder">
                        <PiPlus />
                        {t("Añadir contratista", "Add contractor")}
                      </div>
                    )}
                    <select
                      aria-label={
                        t("Seleccionar contratista", "Select contractor") +
                        " " +
                        (i + 1)
                      }
                      value={p?.id || ""}
                      onChange={(e) => select(i, e.target.value)}
                    >
                      <option value="">
                        {t("Seleccionar perfil", "Select profile")}
                      </option>
                      {available
                        .filter(
                          (a) =>
                            a.id === p?.id ||
                            !chosen.some((c) => c?.id === a.id),
                        )
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                    </select>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {favoritesOnly && (
              <tr className="oc-criteria-band">
                <th colSpan={4}>
                  {t("Criterios de comparación", "Comparison criteria")}
                </th>
              </tr>
            )}
            {criteria.map(({ icon: Icon, label, value }) => (
              <tr key={label}>
                <th scope="row">
                  <span>
                    <Icon />
                    {label}
                  </span>
                </th>
                {chosen.map((p, i) => (
                  <td key={i}>{p ? value(p) : "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t("Próximo paso", "Next step")}</th>
              {chosen.map((p, i) => (
                <td key={i}>
                  {p && (
                    <>
                      <a href={"#/professionals/" + p.id}>
                        {t("Ver perfil completo", "View full profile")}
                      </a>
                      <a
                        href={
                          "#/quote?" +
                          new URLSearchParams({
                            professional: p.id,
                            ...(p.serviceIds[0]
                              ? { service: p.serviceIds[0] }
                              : {}),
                          })
                        }
                      >
                        {t("Solicitar presupuesto", "Request a quote")}
                      </a>
                    </>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
