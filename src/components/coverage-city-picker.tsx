import { useId, useState } from "react";
import { PiX } from "react-icons/pi";
import { Input } from "./ui/input";
import { normalize, type Language } from "@/domain/types";
import { serviceCities, serviceCity } from "@/domain/service-cities";
import "@/styles/coverage-city-picker.css";

export function CoverageCityPicker({ ids, onChange, language = "es", preferredCountry, errorId }: {
  ids: string[];
  onChange: (ids: string[]) => void;
  language?: Language;
  preferredCountry?: string;
  errorId?: string;
}) {
  const es = language === "es";
  const list = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const search = normalize(query.trim());
  const options = serviceCities
    .filter((city) => !ids.includes(city.id) && normalize([city.name, city.region, city.country].join(" ")).includes(search))
    .sort((a, b) => Number(b.country === preferredCountry) - Number(a.country === preferredCountry) || a.name.localeCompare(b.name, language))
    .slice(0, 12);
  const select = (id: string) => {
    onChange([...ids, id]);
    setQuery("");
    setActive(0);
    setOpen(false);
  };
  return (
    <fieldset className="coverage-city-picker">
      <legend>{es ? "Área de cobertura" : "Service area"}</legend>
      <label htmlFor={list + "-input"}>{es ? "Buscar ciudad de cobertura" : "Search for a service city"}</label>
      <div className="coverage-city-field">
        <Input id={list + "-input"} role="combobox" aria-autocomplete="list"
          aria-invalid={errorId ? true : undefined} aria-describedby={errorId}
          aria-expanded={open} aria-controls={list}
          aria-activedescendant={open && options[active] ? list + "-" + active : undefined}
          autoComplete="off" value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => { setQuery(event.currentTarget.value); setActive(0); setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setOpen(false);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              const step = event.key === "ArrowDown" ? 1 : -1;
              setActive(open ? Math.max(0, Math.min(options.length - 1, active + step)) : 0);
            }
            if (event.key === "Enter" && open) {
              event.preventDefault();
              if (options[active]) select(options[active].id);
            }
          }} />
        <ul id={list} role="listbox" hidden={!open || !options.length} className="coverage-city-options"
          aria-label={es ? "Ciudades disponibles" : "Available cities"}>
          {options.map((city, index) => (
            <li key={city.id} id={list + "-" + index} role="option" aria-selected={index === active}
              onMouseDown={(event) => event.preventDefault()} onClick={() => select(city.id)}>
              {city.name} <small>{city.region} · {city.country === "España"
                ? (es ? "España" : "Spain")
                : (es ? "Estados Unidos" : "United States")}</small>
            </li>
          ))}
        </ul>
        {open && !options.length && <p role="status">{es ? "No hay coincidencias." : "No matches."}</p>}
      </div>
      <ul className="coverage-city-selected" aria-label={es ? "Ciudades seleccionadas" : "Selected cities"}>
        {ids.map((id) => {
          const city = serviceCity(id);
          return city && (
            <li key={id}>
              <button type="button" aria-label={(es ? "Quitar " : "Remove ") + city.name}
                onClick={() => onChange(ids.filter((item) => item !== id))}>
                {city.name} <PiX aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
