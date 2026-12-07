import { useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import { copy } from "@/components/ecosystem/primitives";
import type { Language } from "@/domain/types";
import "leaflet/dist/leaflet.css";

export default function MarketingMap({
  latitude,
  longitude,
  title,
  approximate,
  language,
}: {
  latitude: number;
  longitude: number;
  title: string;
  approximate: boolean;
  language: Language;
}) {
  const [tileError, setTileError] = useState(false);
  const t = copy(language);
  const center: [number, number] = [latitude, longitude];
  return (
    <>
      <MapContainer
        center={center}
        zoom={approximate ? 10 : 15}
        scrollWheelZoom={false}
        className="mk-map"
      >
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          eventHandlers={{ tileerror: () => setTileError(true) }}
        />
        <CircleMarker
          center={center}
          radius={9}
          pathOptions={{
            color: "#fff",
            fillColor: "#b71b24",
            fillOpacity: 1,
            weight: 3,
          }}
        >
          <Tooltip permanent direction="top" offset={[0, -8]}>
            {title}
          </Tooltip>
        </CircleMarker>
      </MapContainer>
      <small>
        {approximate
          ? t(
              "Ubicación aproximada del área de servicio.",
              "Approximate service-area location.",
            )
          : t("Ubicación pública del negocio.", "Public business location.")}
      </small>
      {tileError && (
        <small>
          {t(
            "La cartografía no está disponible en este momento.",
            "Map tiles are temporarily unavailable.",
          )}
        </small>
      )}
    </>
  );
}
