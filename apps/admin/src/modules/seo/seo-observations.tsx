import { useState } from "react";
import type { SeoDirectoryDashboard } from "@/domain/seo-directory";
import "./directory-dashboard.css";

export function SeoObservations({
  observations,
  companyName,
  mapLink,
}: {
  observations: SeoDirectoryDashboard["observations"];
  companyName: (id: string) => string | undefined;
  mapLink?: (professionalId?: string) => string;
}) {
  const [observationKey, setObservationKey] = useState("");
  const observed =
    observations.find(({ id }) => id === observationKey) ?? observations[0];
  const date = new Intl.DateTimeFormat("es", { dateStyle: "medium" });
  const labelDate = (value: string) => date.format(new Date(value));
  return (
    <>
      {observed ? (
        <>
          <label className="seo-directory-observation">
            Medición
            <select
              value={observed.id}
              onChange={(event) => setObservationKey(event.target.value)}
            >
              {observations.map((record) => (
                <option key={record.id} value={record.id}>
                  {companyName(record.professionalId)} · {record.keyword} ·{" "}
                  {record.engine === "google_local" ? "Local Pack" : "Maps"} ·{" "}
                  {labelDate(record.observedAt)}
                </option>
              ))}
            </select>
          </label>
          <div className="seo-directory-pair">
            <div>
              <h3>
                {observed.engine === "google_local"
                  ? "Local Pack en el punto central"
                  : "Google Maps en el punto central"}
              </h3>
              {observed.results.length ? (
                <ul>
                  {observed.results.map(({ title, position }) => (
                    <li key={position}>
                      {position}. {title}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="adm-empty">
                  La medición no contiene resultados de negocios para el punto
                  central.
                </p>
              )}
              <p className="seo-directory-note">
                {labelDate(observed.observedAt)} · {observed.source}
              </p>
            </div>
            <div
              className="seo-directory-rank"
              aria-label="Cuadrícula de posiciones"
              style={{
                gridTemplateColumns: `repeat(${observed.size}, minmax(0, 1fr))`,
              }}
            >
              {Array.from({ length: observed.size ** 2 }, (_, index) => {
                const row = Math.floor(index / observed.size);
                const column = index % observed.size;
                const rank = observed.points.find(
                  (point) => point.row === row && point.column === column,
                )?.rank;
                const label =
                  rank === undefined
                    ? "Sin medir"
                    : rank === null
                      ? "Sin posición"
                      : `Puesto ${rank}`;
                return (
                  <span
                    key={index}
                    data-rank={
                      rank == null
                        ? "missing"
                        : rank <= 2
                          ? "top"
                          : rank <= 4
                            ? "mid"
                            : "low"
                    }
                    title={`Fila ${row + 1}, columna ${column + 1} · ${label}`}
                  >
                    {rank ?? (rank === null ? "—" : "·")}
                  </span>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <p className="adm-empty">
          Todavía no hay mediciones para esta selección. Registra una
          observación en SEO local / GBP.
        </p>
      )}
      {mapLink && (
        <a href={mapLink(observed?.professionalId)}>Abrir mediciones y mapa</a>
      )}
    </>
  );
}
