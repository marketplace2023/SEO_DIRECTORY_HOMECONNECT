import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import {
  PiMagnifyingGlass,
  PiMapPin,
  PiHeart,
  PiUsers,
  PiStarFill,
  PiSealCheckFill,
  PiSquaresFour,
  PiList,
  PiMapTrifold,
} from "react-icons/pi";
import { publicCategories as categories, categoryName } from "@/data/catalog";
import { useStore } from "@/domain/store";
import { contains, locationOf, type MapBounds } from "@/domain/geography";
import {
  filtersFromParams,
  findProfessionals,
  initialRanges,
  orderProfessionals,
} from "@/domain/queries";
import { parseAreaQuery } from "@/domain/us-area";
import type { Language } from "@/domain/types";
import { navigate, type Route } from "@/lib/navigation";
import { MapViewport } from "./map-viewport";
import { copy } from "./primitives";
import "leaflet/dist/leaflet.css";
import "./owner-search.css";

const house = L.divIcon({
  className: "os-pin",
  html: '<span aria-hidden="true">⌂</span>',
  iconSize: [27, 27],
  iconAnchor: [13, 25],
});
type Position = [number, number];
function MapFrame({ positions }: { positions: Position[] }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length)
      map.fitBounds(L.latLngBounds(positions), {
        padding: [22, 22],
        maxZoom: 12,
        animate: false,
      });
  }, [map, positions]);
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map]);
  return null;
}

export function OwnerSearch({
  route,
  language,
}: {
  route: Route;
  language: Language;
}) {
  const { state, send } = useStore(),
    t = copy(language),
    params = route.params;
  const applied = params.toString();
  const [query, setQuery] = useState(params.get("q") || ""),
    [city, setCity] = useState(params.get("city") || "");
  const [view, setView] = useState<"cards" | "list" | "map">("cards");
  const [bounds, setBounds] = useState<MapBounds>();
  useEffect(() => {
    setQuery(params.get("q") || "");
    setCity(params.get("city") || "");
  }, [applied]);
  function update(values: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values))
      value.trim() ? next.set(key, value.trim()) : next.delete(key);
    navigate(route.path, next);
  }
  const people = useMemo(() => {
    const filters = filtersFromParams(params),
      place = filters.city || "",
      area = parseAreaQuery(place).area;
    const found = findProfessionals(state, {
      ...filters,
      city: area || /^\d{5}$/.test(place) ? "" : place,
      usArea: area,
    }).filter((p) => {
      if (/^\d{5}$/.test(place) && p.postalCode !== place) return false;
      return ["license", "insurance"].every(
        (key) =>
          !params.has(key) ||
          p.credentials.some(
            (c) =>
              c.status === "verified" &&
              (key === "license" ? /licen/i : /insurance|seguro/i).test(
                c.name.en + " " + c.name.es,
              ),
          ),
      );
    });
    return orderProfessionals(found, params.get("sort"), language);
  }, [state, applied, language]);
  const pins = useMemo(() => {
    const groups = new Map<
      string,
      { position: Position; people: typeof people }
    >();
    for (const p of people) {
      const pt = locationOf(p);
      if (!pt) continue;
      const position: Position = [pt.latitude, pt.longitude],
        key = position.join(",");
      const existing = groups.get(key);
      if (existing) existing.people.push(p);
      else groups.set(key, { position, people: [p] });
    }
    return [...groups.values()];
  }, [people]);
  const positions = useMemo(() => pins.map((pin) => pin.position), [pins]);
  const visible = people.filter((p) => {
    const pt = locationOf(p);
    return !pt || !bounds || contains(bounds, pt);
  });
  const options: { key: string; label: string; items: [string, string][] }[] = [
    {
      key: "category",
      label: t("Categoría", "Category"),
      items: categories.map((c) => [c.id, c.name[language]]),
    },
    {
      key: "rating",
      label: t("Calificación", "Rating"),
      items: [
        ["4", "★ 4.0+"],
        ["4.5", "★ 4.5+"],
      ],
    },
    {
      key: "verified",
      label: t("Credenciales", "Credentials"),
      items: [["1", t("Credencial verificada", "Verified credential")]],
    },
    {
      key: "license",
      label: t("Licencias", "Licenses"),
      items: [["1", t("Licencia verificada", "Verified license")]],
    },
    {
      key: "insurance",
      label: t("Seguro", "Insurance"),
      items: [["1", t("Seguro verificado", "Verified insurance")]],
    },
    {
      key: "initials",
      label: t("Inicial", "Initial"),
      items: initialRanges.map((i) => [i, i]),
    },
    {
      key: "sort",
      label: t("Ordenar", "Sort"),
      items: [
        ["best", t("Mejor calificados", "Top rated")],
        ["name", "A–Z"],
      ],
    },
  ];
  return (
    <section className="owner-search">
      <h2>
        <PiMagnifyingGlass />
        {t("Buscar contratistas", "Find contractors")}
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: query, city });
        }}
      >
        <label>
          {t("¿Qué servicio necesitas?", "What service do you need?")}
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(
              "Servicio o nombre del contratista",
              "Service or contractor name",
            )}
          />
        </label>
        <label>
          {t("Ciudad, condado o ZIP", "City, county or ZIP")}
          <input
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Gwinnett, GA"
          />
        </label>
        <button className="os-primary">{t("Buscar", "Search")}</button>
      </form>
      <div className="os-filters">
        {options.map((o) => (
          <select
            key={o.key}
            aria-label={o.label}
            value={params.get(o.key) || ""}
            onChange={(e) => update({ [o.key]: e.target.value })}
          >
            <option value="">{o.label}</option>
            {o.items.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        ))}
      </div>
      {params.size > 0 && (
        <div className="os-chips">
          {Array.from(params).map(([k, v]) => (
            <button key={k} onClick={() => update({ [k]: "" })}>
              {options
                .find((o) => o.key === k)
                ?.items.find(([key]) => key === v)?.[1] || v}{" "}
              ×
            </button>
          ))}
          <button onClick={() => navigate(route.path)}>
            {t("Limpiar filtros", "Clear filters")}
          </button>
        </div>
      )}
      <div className="os-toolbar">
        <strong role="status">
          {t("Resultados", "Results")} · {visible.length}
        </strong>
        <div>
          {(
            [
              ["cards", PiSquaresFour, t("Tarjetas", "Cards")],
              ["list", PiList, t("Lista", "List")],
              ["map", PiMapTrifold, t("Mapa", "Map")],
            ] as const
          ).map(([key, Icon, label]) => (
            <button
              key={key}
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="os-layout" data-view={view}>
        {view !== "map" && (
          <div className="os-results">
            {visible.map((p) => (
              <article key={p.id}>
                {view === "cards" && <img loading="lazy" src={p.img} alt="" />}
                <div className="os-details">
                  <h3>{p.name}</h3>
                  {p.credentials.some((c) => c.status === "verified") && (
                    <small className="os-verified">
                      <PiSealCheckFill />
                      {t("Credencial verificada", "Verified credential")}
                    </small>
                  )}
                  <small>
                    <PiStarFill className="os-star" />
                    {p.rating.toFixed(1)} / 5
                  </small>
                  <small>
                    <PiMapPin />
                    {p.city}, {p.region}
                  </small>
                  <span>{categoryName(p.categoryId, language)}</span>
                  {view === "cards" && <p>{p.bio[language]}</p>}
                </div>
                <div className="os-actions">
                  <a href={"#/professionals/" + p.id}>
                    {t("Ver perfil", "View profile")}
                  </a>
                  <a
                    href={
                      "#/workspace/owner/compare?first=" +
                      encodeURIComponent(p.id)
                    }
                  >
                    <PiUsers />
                    {t("Comparar", "Compare")}
                  </a>
                  <button
                    aria-pressed={state.favorites.includes(p.id)}
                    onClick={() =>
                      send({ type: "favorite", professionalId: p.id })
                    }
                  >
                    <PiHeart />
                    {t("Favorito", "Favorite")}
                  </button>
                </div>
              </article>
            ))}
            {!visible.length && (
              <p className="os-empty">
                {t(
                  "Sin resultados. Prueba otra zona del mapa o ajusta los filtros.",
                  "No results. Try another map area or adjust the filters.",
                )}
              </p>
            )}
          </div>
        )}
        <aside aria-label={t("Mapa de contratistas", "Contractor map")}>
          <MapContainer center={[33.9, -84.2]} zoom={9} className="os-map">
            <MapFrame positions={positions} />
            <MapViewport onChange={setBounds} />
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {pins.map((pin) => (
              <Marker
                key={pin.position.join(",")}
                position={pin.position}
                icon={house}
                title={pin.people.map((p) => p.name).join(", ")}
              >
                <Popup>
                  {pin.people.map((p) => (
                    <div key={p.id}>
                      <a href={"#/professionals/" + p.id}>{p.name}</a>
                    </div>
                  ))}
                </Popup>
              </Marker>
            ))}
          </MapContainer>
          <small>{t("Ubicaciones aproximadas", "Approximate locations")}</small>
        </aside>
      </div>
    </section>
  );
}
