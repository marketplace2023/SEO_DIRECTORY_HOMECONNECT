import { useEffect } from "react";
import {
  CircleMarker,
  MapContainer,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

type DirectoryPoint = { id: string; name: string; center: [number, number] };

function FitDirectoryMap({ points }: { points: DirectoryPoint[] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0].center, 11);
    else if (points.length)
      map.fitBounds(
        points.map((point) => point.center),
        { padding: [24, 24], maxZoom: 12 },
      );
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, points]);
  return null;
}

export default function DirectoryMap({ points }: { points: DirectoryPoint[] }) {
  return (
    <MapContainer
      className="directory-preview-map"
      center={points[0].center}
      zoom={11}
      scrollWheelZoom={false}
    >
      <TileLayer
        url={
          import.meta.env.VITE_MAP_TILE_URL ||
          "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        }
        attribution={
          import.meta.env.VITE_MAP_TILE_ATTRIBUTION ||
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
        }
      />
      <FitDirectoryMap points={points} />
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
  );
}
