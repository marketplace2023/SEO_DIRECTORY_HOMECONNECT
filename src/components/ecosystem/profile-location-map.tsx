import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import "leaflet/dist/leaflet.css";

export default function ProfileLocationMap({
  latitude,
  longitude,
  label,
  exact,
}: {
  latitude: number;
  longitude: number;
  label: string;
  exact: boolean;
}) {
  const center: [number, number] = [latitude, longitude];
  return (
    <MapContainer
      className="profile-location-map"
      center={center}
      zoom={exact ? 14 : 11}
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
      <CircleMarker
        center={center}
        radius={9}
        pathOptions={{ color: "#fff", fillColor: "#c41218", fillOpacity: 1 }}
      >
        <Tooltip>{label}</Tooltip>
      </CircleMarker>
    </MapContainer>
  );
}
