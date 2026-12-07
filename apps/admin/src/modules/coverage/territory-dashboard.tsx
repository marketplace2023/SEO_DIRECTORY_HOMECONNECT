import { useState, type FormEvent, type ReactNode } from "react";
import {
  PiBuildings,
  PiChartBar,
  PiFunnel,
  PiMapPin,
  PiMapTrifold,
  PiPlus,
  PiUsers,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { usCounties } from "@/data/us-areas";
import { categories } from "@/data/catalog";
import { platformAllows } from "@/domain/platform-roles";
import { useStore } from "@/domain/store";
import { normalize, type Language } from "@/domain/types";
import { isUsProfessional, professionalState } from "@/domain/us-area";
import {
  cityIsActive,
  coverageColors,
  defaultTerritory,
  matchesTerritory,
  zipIsActive,
  zipStatus,
  type CoverageCity,
  type CoverageStatus,
  type CoverageZone,
} from "@/domain/coverage-network";
import type { CoverageZip } from "@/domain/admin-operations";
import { CountyRegistrations } from "@/components/ecosystem/county-registrations";
import { AdminPanel, AdminTable } from "../operations/admin-components";
import { useAdminOperations } from "../operations/admin-provider";
import { Donut, VerificationMap } from "../overview/executive-charts";
import { exportZips, importZips } from "./zip-transfer";
import "../operations/owner-directory.css";
import "./territory-dashboard.css";

const statusNames = {
  active: "Activo",
  inactive: "Inactivo",
  hidden: "Oculto",
};
const countyNames = new Map<string, string>(usCounties);
const number = new Intl.NumberFormat("es-US");
const percent = new Intl.NumberFormat("es-US", {
  style: "percent",
  maximumFractionDigits: 1,
});
const pageSize = 12;
type Tab = "zones" | "cities" | "zips";
type Editor =
  | { tab: "zones"; row?: CoverageZone }
  | { tab: "cities"; row?: CoverageCity }
  | { tab: "zips"; row?: CoverageZip };
const statusOptions = Object.entries(statusNames).map(([key, label]) => (
  <option key={key} value={key}>
    {label}
  </option>
));
function Badge({
  status,
  enabled = true,
}: {
  status: CoverageStatus;
  enabled?: boolean;
}) {
  return (
    <span
      className="adm-badge"
      data-status={enabled && status === "active" ? "ok" : "wait"}
    >
      {status === "active" && !enabled
        ? "Fuera de cobertura activa"
        : statusNames[status]}
    </span>
  );
}
const read = (fields: FormData, name: string) =>
  String(fields.get(name) ?? "").trim();
const zoneMark = (zone: CoverageZone) => (
  <i
    className="territory-dot"
    style={{ background: zone.color }}
    aria-hidden="true"
  />
);

export function TerritoryDashboard({ language }: { language: Language }) {
  const { user } = useAuth();
  const { data, mutate, error: unavailable, refresh } = useAdminOperations();
  const { state } = useStore();
  const territory = data?.coverage
    ? { ...data.coverage, zips: data.zips }
    : (state.territory ?? defaultTerritory(data?.zips));
  const canWrite = platformAllows(user?.platformAccess, "coverage", true);
  const [tab, setTab] = useState<Tab>("zones");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(false);
  const [status, setStatus] = useState("");
  const [county, setCounty] = useState("");
  const [selected, setSelected] = useState("");
  const [editor, setEditor] = useState<Editor>();
  const [confirm, setConfirm] = useState<CoverageZone>();
  const [assign, setAssign] = useState(false);
  const [contractor, setContractor] = useState("");
  const [transfer, setTransfer] = useState(false);
  const [imported, setImported] =
    useState<Awaited<ReturnType<typeof importZips>>>();
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const zoneById = new Map(territory.zones.map((row) => [row.id, row]));
  const cityById = new Map(territory.cities.map((row) => [row.id, row]));
  const members = state.professionals.filter(
    (row) => professionalState(row) === "GA" && isUsProfessional(row),
  );
  const contractors = members.filter((row) => row.publication === "published");
  const citiesCovered = new Set<string>();
  const contractorsCovered = new Set<string>();
  const byZone = territory.zones.map((zone) => {
    const cities = territory.cities.filter((row) => row.zoneId === zone.id);
    const zips = territory.zips.filter(
      (row) => cityById.get(row.cityId)?.zoneId === zone.id,
    );
    const members = new Set<string>();
    for (const city of cities) {
      if (!cityIsActive(city, territory)) continue;
      for (const person of contractors) {
        if (
          !matchesTerritory(
            person,
            { state: "GA", county: city.county, city: city.id },
            territory,
          )
        )
          continue;
        members.add(person.id);
        contractorsCovered.add(person.id);
        citiesCovered.add(city.id);
      }
    }
    return { zone, cities, zips, count: members.size };
  });
  const activeZips = territory.zips.filter((row) =>
    zipIsActive(row, territory),
  ).length;
  const activeZones = byZone.filter((row) => row.count > 0).length;
  const coverage = byZone.length
    ? percent.format(activeZones / byZone.length)
    : "—";
  const byCounty = Object.fromEntries(
    usCounties.map(([id]) => {
      const related = byZone.filter((row) =>
        row.cities.some(
          (city) => city.county === id && cityIsActive(city, territory),
        ),
      );
      return [
        id,
        (related.find((row) => row.zone.id === selected) ?? related[0])?.zone
          .color ?? "#d9e0e7",
      ];
    }),
  );
  const recent = territory.zips
    .slice()
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, 5);
  const q = normalize(query);
  const matches = (
    values: (string | undefined)[],
    value: CoverageStatus,
    counties: string[],
  ) =>
    (!status || status === value) &&
    (!county || counties.includes(county)) &&
    normalize(values.join(" ")).includes(q);
  const zones = byZone.filter(({ zone, cities, zips }) =>
    matches(
      [
        zone.name,
        ...cities.map((city) => city.name),
        ...zips.map((row) => row.zip),
      ],
      zone.status,
      cities.map((city) => city.county),
    ),
  );
  const cities = territory.cities.filter((city) =>
    matches(
      [
        city.name,
        city.id,
        countyNames.get(city.county),
        zoneById.get(city.zoneId)?.name,
      ],
      city.status,
      [city.county],
    ),
  );
  const zips = territory.zips.filter((row) => {
    const city = cityById.get(row.cityId);
    return matches(
      [
        row.zip,
        city?.name,
        countyNames.get(row.county),
        city && zoneById.get(city.zoneId)?.name,
      ],
      zipStatus(row),
      [row.county],
    );
  });
  const length = {
    zones: zones.length,
    cities: cities.length,
    zips: zips.length,
  }[tab];
  const pages = Math.max(1, Math.ceil(length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = <T,>(items: T[]) =>
    items.slice(current * pageSize, (current + 1) * pageSize);

  async function run(body: Record<string, unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await mutate(body);
      setEditor(undefined);
      setConfirm(undefined);
      if (body.action === "zip-import") {
        setImported(undefined);
        setTransfer(false);
      }
      setNotice(message);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function show(next: Tab) {
    setTab(next);
    setPage(0);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const input = new FormData(event.currentTarget);
    const status = read(input, "status");
    if (editor.tab === "zones")
      void run(
        {
          action: "coverage-zone",
          id: editor.row?.id ?? "zona-" + crypto.randomUUID(),
          name: read(input, "name"),
          color: read(input, "color"),
          categoryIds: input.getAll("categories"),
          status,
        },
        "Zona guardada.",
      );
    if (editor.tab === "cities")
      void run(
        {
          action: "coverage-city",
          id: editor.row?.id ?? "ciudad-" + crypto.randomUUID(),
          name: read(input, "name"),
          county: editor.row?.county ?? read(input, "county"),
          zoneId: read(input, "zone"),
          status,
        },
        "Ciudad guardada.",
      );
    if (editor.tab === "zips")
      void run(
        {
          action: "zip",
          zip: read(input, "zip"),
          cityId: read(input, "city"),
          status,
          active: status === "active",
        },
        "ZIP guardado.",
      );
  }
  function edit(kind: Tab, row?: CoverageZone | CoverageCity | CoverageZip) {
    show(kind);
    if (kind === "zones")
      setEditor({ tab: "zones", row: row as CoverageZone | undefined });
    if (kind === "cities")
      setEditor({ tab: "cities", row: row as CoverageCity | undefined });
    if (kind === "zips")
      setEditor({ tab: "zips", row: row as CoverageZip | undefined });
  }
  function zipRows(entries: CoverageZip[], actions: boolean) {
    return entries.map((row) => {
      const city = cityById.get(row.cityId);
      return [
        row.zip,
        city?.name ?? row.cityId,
        (city && zoneById.get(city.zoneId)?.name) ?? "—",
        <Badge status={zipStatus(row)} enabled={zipIsActive(row, territory)} />,
        ...(actions && canWrite
          ? [
              <button
                className="adm-button"
                aria-label={"Editar ZIP " + row.zip}
                onClick={() => edit("zips", row)}
              >
                Editar
              </button>,
            ]
          : []),
      ];
    });
  }

  const totals = [
    [PiMapTrifold, territory.zones.length, "Zonas", "blue"],
    [PiBuildings, territory.cities.length, "Ciudades", "green"],
    [PiMapPin, territory.zips.length, "Códigos ZIP", "gold"],
    [PiUsers, contractorsCovered.size, "Contratistas con cobertura", "purple"],
    [PiChartBar, coverage, "Zonas con cobertura", "green"],
  ] as const;
  const buttons = (row: CoverageZone) => (
    <div className="adm-actions">
      <button
        className="adm-button"
        onClick={() => setSelected(selected === row.id ? "" : row.id)}
      >
        Ver zona
      </button>
      {canWrite && (
        <>
          <button
            className="adm-button"
            aria-label={"Editar zona " + row.name}
            onClick={() => edit("zones", row)}
          >
            Editar
          </button>
          <button
            className="adm-button"
            aria-label={"Eliminar zona " + row.name}
            onClick={() => setConfirm(row)}
          >
            Eliminar
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="owner-admin territory-dashboard">
      <h1 className="owner-admin-title">
        <PiMapPin /> Zonas y ZIP
      </h1>
      <p className="owner-intro">
        Organiza la cobertura de Georgia por zona, ciudad y código postal.
      </p>
      {unavailable && (
        <p role="alert">
          {unavailable}{" "}
          <button className="adm-button" onClick={() => void refresh()}>
            Reintentar
          </button>
        </p>
      )}
      <div className="adm-metrics exec-metrics owner-metrics">
        {totals.map(([Icon, value, label, color]) => (
          <div className="adm-metric" data-color={color} key={label}>
            <Icon />
            <strong>
              {typeof value === "number" ? number.format(value) : value}
            </strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className="owner-toolbar">
        <div
          className="owner-tabs"
          role="group"
          aria-label="Listados de cobertura"
        >
          {(
            [
              ["zones", "Zonas", territory.zones.length],
              ["cities", "Ciudades", territory.cities.length],
              ["zips", "Códigos ZIP", territory.zips.length],
            ] as const
          ).map(([key, label, count]) => (
            <button
              className="adm-button"
              type="button"
              key={key}
              aria-pressed={tab === key}
              onClick={() => show(key)}
            >
              {label} ({number.format(count)})
            </button>
          ))}
        </div>
        <div className="owner-controls">
          <input
            type="search"
            aria-label="Buscar zona, ciudad o ZIP"
            placeholder="Zona, ciudad o ZIP…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
          />
          <button
            className="adm-button"
            aria-expanded={filters}
            aria-controls="territory-filters"
            onClick={() => setFilters(!filters)}
          >
            <PiFunnel /> Filtros
          </button>
        </div>
      </div>
      <div
        hidden={!filters}
        className="adm-filters owner-filters"
        id="territory-filters"
      >
        <label>
          Estado
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todos los estados</option>
            {statusOptions}
          </select>
        </label>
        <label>
          Condado
          <select
            value={county}
            onChange={(event) => {
              setCounty(event.target.value);
              setPage(0);
            }}
          >
            <option value="">Todos los condados</option>
            {usCounties.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button
          className="adm-button"
          onClick={() => {
            setCounty("");
            setStatus("");
            setQuery("");
            setPage(0);
          }}
        >
          Limpiar filtros
        </button>
      </div>
      <div className="owner-shortcuts">
        {canWrite && data && (
          <>
            <button
              className="adm-button primary"
              onClick={() => edit("zones")}
            >
              <PiPlus /> Nueva zona
            </button>
            <button
              className="adm-button"
              disabled={!territory.zones.length}
              onClick={() => edit("cities")}
            >
              <PiPlus /> Nueva ciudad
            </button>
            <button
              className="adm-button"
              disabled={!territory.cities.length}
              onClick={() => edit("zips")}
            >
              <PiPlus /> Nuevo ZIP
            </button>
            <button
              className="adm-button"
              aria-expanded={assign}
              onClick={() => setAssign(!assign)}
            >
              Asignar cobertura
            </button>
            <button
              className="adm-button"
              aria-expanded={transfer}
              onClick={() => setTransfer(!transfer)}
            >
              Importar ZIP
            </button>
          </>
        )}
        {(["xlsx", "csv"] as const).map((format) => (
          <button
            key={format}
            className="adm-button"
            disabled={busy}
            onClick={() => {
              setError("");
              void exportZips(zips, format).catch(() =>
                setError("No se pudo exportar el archivo."),
              );
            }}
          >
            Exportar ZIP {format === "xlsx" ? "Excel" : "CSV"}
          </button>
        ))}
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {editor && canWrite && (
        <AdminPanel
          title={
            editor.tab === "zones"
              ? "Datos de la zona"
              : editor.tab === "cities"
                ? "Datos de la ciudad"
                : "Datos del código ZIP"
          }
        >
          <form
            className="adm-form"
            key={
              editor.tab +
              (editor.tab === "zips" ? editor.row?.zip : editor.row?.id)
            }
            onSubmit={submit}
          >
            {editor.tab !== "zips" && (
              <label>
                {editor.tab === "zones"
                  ? "Nombre de la zona"
                  : "Nombre de la ciudad"}
                <input
                  name="name"
                  defaultValue={editor.row?.name}
                  minLength={2}
                  maxLength={100}
                  required
                />
              </label>
            )}
            {editor.tab === "zones" && (
              <label>
                Color del mapa
                <select
                  name="color"
                  defaultValue={editor.row?.color ?? coverageColors[0]}
                >
                  {coverageColors.map((color, index) => (
                    <option key={color} value={color}>
                      {["Azul", "Rojo", "Amarillo", "Morado", "Verde"][index]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {editor.tab === "zones" && (
              <details className="territory-zone-categories">
                <summary>Categorías habilitadas en la zona</summary>
                <p>
                  Sin selección se ofrecen las categorías disponibles para el
                  condado.
                </p>
                <div>
                  {categories.map((item) => (
                    <label key={item.id}>
                      <input
                        type="checkbox"
                        name="categories"
                        value={item.id}
                        defaultChecked={editor.row?.categoryIds?.includes(
                          item.id,
                        )}
                      />
                      {item.name[language]}
                    </label>
                  ))}
                </div>
              </details>
            )}
            {editor.tab === "cities" && (
              <>
                <label>
                  Condado de la ciudad
                  <select
                    name="county"
                    defaultValue={editor.row?.county}
                    disabled={Boolean(editor.row)}
                  >
                    {usCounties.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Zona de la ciudad
                  <select
                    name="zone"
                    defaultValue={editor.row?.zoneId ?? selected}
                  >
                    {territory.zones.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {editor.tab === "zips" && (
              <>
                <label>
                  Código postal ZIP
                  <input
                    name="zip"
                    inputMode="numeric"
                    pattern="[0-9]{5}"
                    required
                    defaultValue={editor.row?.zip}
                    readOnly={Boolean(editor.row)}
                  />
                </label>
                <label>
                  Ciudad objetivo
                  <select
                    required
                    name="city"
                    defaultValue={editor.row?.cityId}
                  >
                    {territory.cities.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name} · {countyNames.get(row.county)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label>
              Estado de publicación
              <select
                name="status"
                defaultValue={
                  editor.tab === "zips" && editor.row
                    ? zipStatus(editor.row)
                    : (editor.row?.status ?? "active")
                }
              >
                {statusOptions}
              </select>
            </label>
            <div className="adm-form-actions">
              <button className="adm-button primary" disabled={busy}>
                {editor.tab === "zones"
                  ? "Guardar zona"
                  : editor.tab === "cities"
                    ? "Guardar ciudad"
                    : "Guardar ZIP"}
              </button>
              <button
                className="adm-button"
                type="button"
                onClick={() => setEditor(undefined)}
              >
                Cancelar
              </button>
            </div>
          </form>
        </AdminPanel>
      )}
      {confirm && canWrite && (
        <AdminPanel title={"Eliminar zona · " + confirm.name}>
          <p>La zona debe estar libre de ciudades y asignaciones.</p>
          <div className="adm-actions">
            <button
              className="adm-button primary"
              disabled={busy}
              onClick={() =>
                void run(
                  { action: "coverage-zone-delete", id: confirm.id },
                  "Zona eliminada.",
                )
              }
            >
              Confirmar eliminación
            </button>
            <button
              className="adm-button"
              onClick={() => setConfirm(undefined)}
            >
              Cancelar
            </button>
          </div>
        </AdminPanel>
      )}
      {assign && canWrite && (
        <AdminPanel title="Asignar zonas a contratistas" icon={<PiUsers />}>
          <form
            className="adm-form"
            onSubmit={(event) => {
              event.preventDefault();
              const fields = new FormData(event.currentTarget);
              void run(
                {
                  action: "coverage-assign",
                  professionalId: contractor,
                  zoneIds: fields.getAll("zones"),
                },
                "Cobertura asignada.",
              );
            }}
          >
            <label>
              Contratista
              <select
                required
                value={contractor}
                onChange={(event) => setContractor(event.target.value)}
              >
                <option value="">Seleccionar contratista</option>
                {members.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name} · {person.city}
                  </option>
                ))}
              </select>
            </label>
            {contractor && (
              <fieldset
                className="territory-zone-options"
                key={
                  contractor +
                  (territory.assignments[contractor] ?? []).join(",")
                }
              >
                <legend>Zonas asignadas</legend>
                {territory.zones.map((row) => (
                  <label key={row.id}>
                    <input
                      type="checkbox"
                      name="zones"
                      value={row.id}
                      defaultChecked={territory.assignments[
                        contractor
                      ]?.includes(row.id)}
                    />
                    {row.name}{" "}
                    {row.status !== "active" && "· " + statusNames[row.status]}
                  </label>
                ))}
              </fieldset>
            )}
            <p>
              Si no eliges zonas, el contratista conserva la cobertura declarada
              en su ficha.
            </p>
            <div className="adm-form-actions">
              <button
                className="adm-button primary"
                disabled={!contractor || busy}
              >
                Guardar cobertura
              </button>
            </div>
          </form>
        </AdminPanel>
      )}
      {transfer && canWrite && (
        <AdminPanel title="Importar códigos ZIP" icon={<PiMapPin />}>
          <p>
            Usa Excel o CSV con las columnas ZIP, Ciudad ID y Estado. Los
            identificadores de ciudad aparecen en la pestaña Ciudades.
          </p>
          <label className="territory-file">
            Archivo ZIP
            <input
              type="file"
              accept=".csv,.xlsx"
              disabled={busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                setImported(undefined);
                if (!file) return;
                setError("");
                setBusy(true);
                void importZips(file)
                  .then(setImported)
                  .catch((cause: Error) => setError(cause.message))
                  .finally(() => setBusy(false));
              }}
            />
          </label>
          {imported && (
            <button
              className="adm-button primary"
              disabled={busy}
              onClick={() =>
                void run(
                  { action: "zip-import", rows: imported },
                  number.format(imported.length) + " ZIP importados.",
                )
              }
            >
              Aplicar importación
            </button>
          )}
        </AdminPanel>
      )}
      <div className="territory-main">
        <AdminPanel
          title={
            tab === "zones"
              ? "Listado de zonas"
              : tab === "cities"
                ? "Listado de ciudades"
                : "Listado de códigos ZIP"
          }
          icon={<PiMapTrifold />}
        >
          {tab === "zones" && (
            <AdminTable
              headings={[
                "Zona",
                "Ciudades",
                "ZIP",
                "Contratistas",
                "Estado",
                "Acciones",
              ]}
              empty="No hay zonas para estos filtros."
              rows={visible(zones).map(({ zone, cities, zips, count }) => [
                <span className="territory-name">
                  {zoneMark(zone)}
                  <b>{zone.name}</b>
                </span>,
                cities.length,
                zips.length,
                count,
                <Badge status={zone.status} />,
                buttons(zone),
              ])}
            />
          )}
          {tab === "cities" && (
            <AdminTable
              headings={[
                "Ciudad",
                "Condado",
                "Zona",
                "Estado",
                ...(canWrite ? ["Acciones"] : []),
              ]}
              empty="No hay ciudades para estos filtros."
              rows={visible(cities).map((row) => [
                <>
                  <b>{row.name}</b>
                  <small>{row.id}</small>
                </>,
                countyNames.get(row.county),
                zoneById.get(row.zoneId)?.name,
                <Badge
                  status={row.status}
                  enabled={cityIsActive(row, territory)}
                />,
                ...(canWrite
                  ? [
                      <button
                        className="adm-button"
                        aria-label={"Editar ciudad " + row.name}
                        onClick={() => edit("cities", row)}
                      >
                        Editar
                      </button>,
                    ]
                  : []),
              ])}
            />
          )}
          {tab === "zips" && (
            <AdminTable
              headings={[
                "ZIP",
                "Ciudad",
                "Zona",
                "Estado",
                ...(canWrite ? ["Acciones"] : []),
              ]}
              empty="No hay códigos ZIP para estos filtros."
              rows={zipRows(visible(zips), true)}
            />
          )}
          {!!length && (
            <div className="owner-pagination">
              <span>
                {current * pageSize + 1}–
                {Math.min((current + 1) * pageSize, length)} de{" "}
                {number.format(length)}
              </span>
              <button
                className="adm-button"
                disabled={!current}
                onClick={() => setPage(current - 1)}
              >
                Anterior
              </button>
              <button
                className="adm-button"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                Siguiente
              </button>
            </div>
          )}
        </AdminPanel>
        <AdminPanel title="Mapa de cobertura por zonas" icon={<PiMapTrifold />}>
          <VerificationMap
            language={language}
            county={county}
            countyColors={byCounty}
            onChange={(value) => {
              setCounty(value);
              setFilters(true);
              setPage(0);
            }}
          />
          <ul className="territory-legend">
            {byZone.map(({ zone, cities }) => (
              <li key={zone.id}>
                <button
                  className="adm-button"
                  aria-pressed={selected === zone.id}
                  onClick={() =>
                    setSelected(selected === zone.id ? "" : zone.id)
                  }
                >
                  {zoneMark(zone)} {zone.name} · {cities.length} ciudades
                </button>
              </li>
            ))}
          </ul>
          {selected && zoneById.has(selected) && (
            <p>
              <strong>Zona seleccionada</strong> {zoneById.get(selected)?.name}
            </p>
          )}
          <small>
            El mapa usa los límites de los condados piloto. El color indica la
            zona activa seleccionada o la primera que tiene ciudades en el
            condado.
          </small>
        </AdminPanel>
      </div>
      <div className="owner-analytics">
        <AdminPanel title="ZIP por zona" icon={<PiMapPin />}>
          <Donut
            total={territory.zips.length}
            caption="ZIP"
            language={language}
            segments={byZone
              .filter(({ zips }) => zips.length > 0)
              .map(({ zone, zips }) => ({
                label: zone.name,
                count: zips.length,
                color: zone.color,
              }))}
          />
        </AdminPanel>
        <AdminPanel title="Códigos ZIP recientes" icon={<PiMapPin />}>
          <AdminTable
            headings={["ZIP", "Ciudad", "Zona", "Estado"]}
            empty="Todavía no hay ZIP registrados."
            rows={zipRows(recent, false)}
          />
        </AdminPanel>
        <AdminPanel title="Cobertura y asignación" icon={<PiUsers />}>
          <ul className="owner-activity">
            {(
              [
                ["Contratistas con cobertura", contractorsCovered.size],
                [
                  "Zonas con cobertura",
                  activeZones + " / " + territory.zones.length,
                ],
                ["Ciudades cubiertas", citiesCovered.size],
                ["ZIP activos", activeZips],
                ["Cobertura por zona", coverage],
              ] as [string, ReactNode][]
            ).map(([label, value]) => (
              <li key={label}>
                <PiMapPin />
                <span>{label}</span>
                <b>{value}</b>
              </li>
            ))}
          </ul>
        </AdminPanel>
      </div>
      <details className="territory-registrations">
        <summary>Registros por condado</summary>
        <CountyRegistrations language={language} />
      </details>
    </div>
  );
}
