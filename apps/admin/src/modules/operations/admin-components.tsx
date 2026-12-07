import { useState, type ReactNode } from "react";
import { PiMagnifyingGlass } from "react-icons/pi";
import { useStore } from "@/domain/store";
import { normalize, type Language } from "@/domain/types";
import { copy } from "@/components/ecosystem/primitives";
import { useAdminOperations } from "./admin-provider";
export const adminBase = "#/workspace/admin";
export const linkTo = (tab: string, query?: Record<string, string>) =>
  adminBase + "/" + tab + (query ? "?" + new URLSearchParams(query) : "");
export function AdminPanel({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="adm-panel">
      <h2>
        {icon}
        {title}
        {action}
      </h2>
      <div className="adm-panel-content">{children}</div>
    </section>
  );
}
export function AdminTable({
  headings,
  rows,
  empty,
}: {
  headings: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  if (!rows.length) return <p className="adm-empty">{empty}</p>;
  return (
    <div className="adm-table-scroll">
      <table>
        <thead>
          <tr>
            {headings.map((item) => (
              <th key={item} scope="col">
                {item}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, index) => (
            <tr key={index}>
              {cells.map((cell, column) => (
                <td key={column}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function AdminSearch({ language }: { language: Language }) {
  const t = copy(language);
  const [query, setQuery] = useState("");
  const { state } = useStore();
  const { data } = useAdminOperations();
  const search = normalize(query);
  const results =
    search.length < 2
      ? []
      : [
          ...(data?.accounts ?? []).map((row) => ({
            label: row.name,
            detail: row.email,
            match: [row.phone, row.area, row.county].join(" "),
            section: row.role === "owner" ? "users" : "profiles",
            search: row.email,
          })),
          ...state.professionals.map((row) => ({
            label: row.name,
            detail: row.fur,
            section: "profiles",
            search: row.name,
          })),
          ...state.requests.map((row) => ({
            label: row.title,
            detail: row.location,
            section: "leads",
            search: row.title,
          })),
          ...(data?.tickets ?? []).map((row) => ({
            label: row.number,
            detail: row.log,
            section: "support",
            search: row.number,
          })),
          ...(data?.reports ?? []).map((row) => ({
            label: t("Denuncia de moderación", "Moderation report"),
            detail: row.reason,
            match: [
              row.id,
              row.reviewId,
              state.professionals.find(({ id }) => id === row.professionalId)
                ?.name,
            ].join(" "),
            section: "reviews",
            search: row.id,
          })),
        ]
          .filter((row) =>
            normalize(
              [row.label, row.detail, "match" in row ? row.match : ""].join(
                " ",
              ),
            ).includes(search),
          )
          .slice(0, 8);
  return (
    <div className="adm-global-search">
      <label>
        <PiMagnifyingGlass aria-hidden="true" />
        <input
          type="search"
          aria-label={t("Buscar en el panel", "Search the dashboard")}
          placeholder={t(
            "Buscar usuario, contratista, solicitud o ticket…",
            "Search user, contractor, request or ticket…",
          )}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setQuery("");
          }}
        />
      </label>
      {search.length >= 2 && (
        <div className="adm-search-results">
          {results.length ? (
            <ul>
              {results.map((row) => (
                <li key={row.section + row.search + row.detail}>
                  <a
                    href={linkTo(
                      row.section,
                      row.section === "reviews"
                        ? { report: row.search }
                        : { q: row.search },
                    )}
                    onClick={() => setQuery("")}
                  >
                    <strong>{row.label}</strong>
                    <span>{row.detail}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("Sin resultados.", "No results.")}</p>
          )}
        </div>
      )}
    </div>
  );
}
