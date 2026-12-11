import { useEffect, useState } from "react";
import type { GeoJsonObject } from "geojson";
import type { Language } from "@/domain/types";
import {
  CircleMarker,
  GeoJSON,
  MapContainer,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

type DirectoryPoint = { id: string; name: string; center: [number, number] };
type ProjectCenter = { coordinates: [number, number]; label: string };

function FitDirectoryMap({ points, center }: { points: DirectoryPoint[]; center?: ProjectCenter }) {
  const map = useMap();
  useEffect(() => {
    const coordinates = points.map((point) => point.center);
    if (center) coordinates.push(center.coordinates);
    if (coordinates.length === 1) map.setView(coordinates[0], 11);
    else if (coordinates.length)
      map.fitBounds(
        coordinates,
        { padding: [24, 24], maxZoom: 12 },
      );
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, points, center]);
  return null;
}

export default function DirectoryMap({ points, center, language }: { points: DirectoryPoint[]; center?: ProjectCenter; language: Language }) {
  const [tileError, setTileError] = useState(false);
  const [outlines, setOutlines] = useState<GeoJsonObject[]>([]);
  useEffect(() => {
    if (!tileError) return;
    const controller = new AbortController();
    void Promise.allSettled(["/maps/countries.geojson", "/maps/georgia-counties.geojson"].map(async (path) => {
      const response = await fetch(path, { signal: controller.signal });
      if (!response.ok) throw new Error("Map outlines unavailable");
      return response.json() as Promise<GeoJsonObject>;
    })).then((layers) => {
      if (!controller.signal.aborted)
        setOutlines(layers.flatMap((layer) => layer.status === "fulfilled" ? [layer.value] : []));
    });
    return () => controller.abort();
  }, [tileError]);
  return (
    <>
    <MapContainer
      className="directory-preview-map"
      center={center?.coordinates ?? points[0].center}
      zoom={11}
      scrollWheelZoom={false}
    >
      {!tileError && <TileLayer
        url={
          import.meta.env.VITE_MAP_TILE_URL ||
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        }
        attribution={
          import.meta.env.VITE_MAP_TILE_ATTRIBUTION ||
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        }
        eventHandlers={{ tileerror: () => setTileError(true) }}
      />}
      {outlines.map((data, index) => <GeoJSON key={index} data={data} interactive={false}
        style={{ color: "#91abc0", weight: 1, fillColor: "#dcebdc", fillOpacity: 0.45 }} />)}
      <FitDirectoryMap points={points} center={center} />
      {center && <CircleMarker center={center.coordinates} radius={9}
        pathOptions={{ color: "white", weight: 2, fillColor: "#f58220", fillOpacity: 1 }}>
        <Tooltip>{center.label}</Tooltip>
      </CircleMarker>}
      {points.map((point) => (
        <CircleMarker
          key={point.id}
          center={point.center}
          radius={7}
          pathOptions={{ color: "white", fillColor: "var(--brand-navy)", fillOpacity: 1 }}
        >
          <Tooltip>{point.name}</Tooltip>
          <Popup>
            <a href={`#/professionals/${encodeURIComponent(point.id)}`}>
              {point.name}
            </a>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
    {tileError && <p className="directory-map-status" role="status">
      {language === "es" ? "Mapa base simplificado. Los marcadores siguen disponibles." :
        "Simplified base map. Markers remain available."}
    </p>}
    </>
  );
}
