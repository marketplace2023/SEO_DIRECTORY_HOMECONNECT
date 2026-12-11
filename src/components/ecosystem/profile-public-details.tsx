import { lazy, Suspense, useEffect, useState } from "react";
import {
  PiBuildings,
  PiCertificate,
  PiMapPin,
  PiShieldCheck,
} from "react-icons/pi";
import type { PublicCredentialPreview } from "@/domain/credentials";
import { CredentialBadgeIcon } from "@/components/credential-badge-icon";
import { cityLocation, displayedLocation } from "@/domain/geography";
import { normalize, type Language, type Professional } from "@/domain/types";
import { legacyCoverageNames, serviceCity } from "@/domain/service-cities";
import { apiRequest } from "@/lib/http";
import { copy, EvidenceBadge, Panel } from "./primitives";
import { LoadBoundary } from "@/components/load-boundary";

const ProfileLocationMap = lazy(() => import("./profile-location-map"));

export function ProfileTrust({
  professionalId,
  language,
}: {
  professionalId: string;
  language: Language;
}) {
  const t = copy(language);
  const [credentials, setCredentials] = useState<PublicCredentialPreview[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    apiRequest<{ credentials: PublicCredentialPreview[] }>(
      "/api/public/profile-trust?professional=" +
        encodeURIComponent(professionalId),
    )
      .then((result) => {
        if (current) setCredentials(result.credentials);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [professionalId]);
  const labels = {
    "business-registration": t("Registro empresarial", "Business registration"),
    license: t("Licencia", "License"),
    insurance: t("Seguro", "Insurance"),
    permit: t("Permiso", "Permit"),
    current: t("Vigente", "Current"),
    expiring: t("Vence pronto", "Expiring soon"),
    upcoming: t("Vigencia futura", "Upcoming"),
    expired: t("Vencida", "Expired"),
    unknown: t("Vigencia sin publicar", "Validity not published"),
  };
  return (
    <Panel title={t("Credenciales y confianza", "Credentials and trust")}>
      {failed ? (
        <p role="alert">
          {t(
            "No se pudieron consultar las credenciales.",
            "Credentials could not be loaded.",
          )}
        </p>
      ) : !credentials ? (
        <p role="status">
          {t("Consultando credenciales…", "Loading credentials…")}
        </p>
      ) : credentials.length === 0 ? (
        <p className="eco-note">
          {t(
              "Aún no hay credenciales verificadas para mostrar.",
              "Verified credentials will appear here.",
          )}
        </p>
      ) : (
        <div className="public-trust-list">
          {credentials.some(({ sample }) => sample) && (
            <p className="eco-note">
              {t(
                "Vistas previas ficticias para explorar cómo se muestran los estados.",
                "Fictional previews illustrating credential statuses.",
              )}
            </p>
          )}
          {credentials.map((row) => (
            <details className="public-trust-preview" key={row.id}>
              <summary>
                {row.kind && row.kind !== "permit" ? (
                  <CredentialBadgeIcon kind={row.kind} />
                ) : (
                  <PiShieldCheck aria-hidden="true" />
                )}
                <span>
                  <strong>{row.name[language]}</strong>
                  <small>{t("Vista previa", "Preview")}</small>
                </span>
                <EvidenceBadge status={row.status} language={language} />
              </summary>
              <div className="public-trust-preview-body">
                <PiCertificate aria-hidden="true" />
                <div>
                  <p>
                    {row.kind
                      ? labels[row.kind]
                      : t("Evidencia comercial", "Business evidence")}
                  </p>
                  <p>{labels[row.validity ?? "unknown"]}</p>
                  <small>
                    {row.sample
                      ? t(
                          "Documento ficticio · demostración",
                          "Fictional document · demo",
                        )
                      : t(
                          "Resumen público de la revisión",
                          "Public review summary",
                        )}
                  </small>
                </div>
              </div>
            </details>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function ProfileMap({
  person,
  language,
}: {
  person: Professional;
  language: Language;
}) {
  const t = copy(language);
  const location = displayedLocation(person);
  const exact =
    person.serviceAreaBusiness === false && location?.precision === "public";
  const point =
    location?.precision === "public" && !exact
      ? cityLocation(person.city, person.region, person.country)
      : location;
  return (
    <section aria-label={t("Mapa de ubicación", "Location map")}>
      <Panel title={t("Mapa de ubicación", "Location map")}>
        {point ? (
          <LoadBoundary language={language} scope="map">
            <Suspense
              fallback={
                <p className="profile-map-placeholder" role="status">
                  {t("Cargando mapa…", "Loading map…")}
                </p>
              }
            >
              <ProfileLocationMap
                key={`${point.latitude},${point.longitude}`}
                latitude={point.latitude}
                longitude={point.longitude}
                exact={exact}
                label={exact ? person.name : person.city}
              />
            </Suspense>
          </LoadBoundary>
        ) : (
          <p className="eco-note">
            {t(
              "La sede aún no tiene una ubicación disponible en el mapa.",
              "The office does not yet have a map location.",
            )}
          </p>
        )}
        <p className="profile-map-caption">
          <PiMapPin aria-hidden="true" />
          <span>
            <strong>
              {[person.city, person.region].filter(Boolean).join(", ")}
            </strong>
            {point && !exact && (
              <small>
                {t(
                  "Ubicación aproximada de la ciudad",
                  "Approximate city location",
                )}
              </small>
            )}
          </span>
        </p>
      </Panel>
    </section>
  );
}
export function ProfileCoverage({
  person,
  language,
}: {
  person: Professional;
  language: Language;
}) {
  const t = copy(language);
  const demo = !person.id.startsWith("pro-");
  const cities = person.coverageCityIds?.flatMap((id) => serviceCity(id) ?? []);
  const areas = [
    ...(cities ?? []).map((city) => ({ key: city.id, label: city.name })),
    ...[...new Map(legacyCoverageNames(person).map((area) => [normalize(area), area])).values()]
      .filter(Boolean).map((area) => ({ key: area, label: area })),
  ];
  const location = [person.city, person.region].filter(Boolean).join(", ");
  const firstCity = cities?.[0];
  const mapParams = new URLSearchParams({
    region: firstCity?.region || person.region || "all",
    category: person.categoryId,
    city: firstCity?.name || (cities ? "" : person.city),
    selected: person.id,
  });
  return (
    <Panel title={t("Sede y cobertura", "Office and service area")}>
      <div className="public-office">
        <PiBuildings aria-hidden="true" />
        <div>
          <strong>{location}</strong>
          <p>
            {person.country}
            {demo ? " · " + t("Sede de muestra", "Sample office") : ""}
          </p>
          {person.serviceAreaBusiness === false && person.address && (
            <p>
              {[person.address, person.postalCode].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
      </div>
      {areas.length ? (
        <ul
          className="coverage-chips"
          aria-label={t("Zonas de servicio", "Service areas")}
        >
          {areas.map((area) => (
            <li key={area.key}>
              <PiMapPin aria-hidden="true" />
              {area.label}
            </li>
          ))}
        </ul>
      ) : (
        <p className="eco-note">
          {t(
            "El contratista aún no ha indicado ciudades de cobertura.",
            "The contractor has yet to list service cities.",
          )}
        </p>
      )}
      <a className="text-link" href={"#/coverage?" + mapParams.toString()}>
        {t("Ver cobertura en el mapa", "View coverage on the map")}
      </a>
    </Panel>
  );
}
