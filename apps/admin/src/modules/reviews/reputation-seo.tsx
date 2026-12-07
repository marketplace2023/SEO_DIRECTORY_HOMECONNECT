import { PiChartBar, PiListChecks, PiMapPin } from "react-icons/pi";
import type { SeoDirectoryDashboard } from "@/domain/seo-directory";
import { AdminPanel, linkTo } from "../operations/admin-components";
import { SeoObservations } from "../seo/seo-observations";

export function citationSummary(data?: SeoDirectoryDashboard) {
  const audited =
    data?.citations.filter(({ status }) => status === "published") ?? [];
  return {
    audited: audited.length,
    consistent: audited.filter(({ matchesNap }) => matchesNap).length,
    directories: data?.directories.filter(({ active }) => active).length ?? 0,
    backlinks: data?.backlinks.filter(({ active }) => active).length ?? 0,
    social: data?.companies.filter(({ social }) => social).length ?? 0,
    gbp: data?.companies.filter(({ gbp }) => gbp).length ?? 0,
  };
}

export function ReputationSeo({
  data,
  localAccess,
  professionalId,
}: {
  data: SeoDirectoryDashboard;
  localAccess: boolean;
  professionalId: string;
}) {
  const clients = data.companies.filter(
    ({ id }) => !professionalId || professionalId === id,
  );
  const belongs = ({ professionalId: id }: { professionalId: string }) =>
    !professionalId || professionalId === id;
  const content = data.content.filter(belongs);
  const summary = citationSummary({
    ...data,
    companies: clients,
    citations: data.citations.filter(belongs),
    backlinks: data.backlinks.filter(belongs),
  });
  const inventory = [
    ["Fuentes del catálogo", data.directories.length],
    ["Citaciones registradas", data.citations.filter(belongs).length],
    ["Posts", content.filter(({ type }) => type === "post").length],
    [
      "Reseñas externas",
      content.filter(({ type }) => type === "review").length,
    ],
    [
      "Noticias y actualizaciones",
      content.filter(({ type }) => type === "news" || type === "update").length,
    ],
    [
      "Palabras clave activas",
      data.keywords.filter((row) => belongs(row) && row.active).length,
    ],
    ["Perfiles con NAP completo", clients.filter(({ nap }) => nap).length],
    ["Perfiles GBP registrados", summary.gbp],
    ["Perfiles con sitio web", clients.filter(({ website }) => website).length],
  ] as const;
  const metrics = [
    [
      "Consistencia NAP",
      summary.audited
        ? Math.round((summary.consistent * 100) / summary.audited) + "%"
        : "Sin datos",
    ],
    ["Citaciones comparadas", summary.audited],
    ["Directorios activos", summary.directories],
    ["Backlinks activos", summary.backlinks],
    ["Perfiles con redes sociales", summary.social],
  ] as const;
  return (
    <div className="moderation-seo">
      <AdminPanel title="Inventario SEO local" icon={<PiListChecks />}>
        <dl>
          {inventory.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <a className="adm-button" href={linkTo("seo")}>
          Gestionar directorio y contenidos
        </a>
      </AdminPanel>
      <AdminPanel title="Monitoreo SEO local" icon={<PiMapPin />}>
        <SeoObservations
          observations={data.observations
            .filter(belongs)
            .sort((a, b) => b.observedAt.localeCompare(a.observedAt))}
          companyName={(id) =>
            clients.find((company) => company.id === id)?.name
          }
          mapLink={
            localAccess
              ? (id) =>
                  linkTo("local-seo", {
                    section: "grid",
                    ...(id ? { professional: id } : {}),
                  })
              : undefined
          }
        />
      </AdminPanel>
      <AdminPanel title="Consistencia de citaciones" icon={<PiChartBar />}>
        <dl>
          {metrics.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {localAccess && (
          <a
            className="adm-button"
            href={linkTo("local-seo", {
              section: "observations",
              ...(professionalId ? { professional: professionalId } : {}),
            })}
          >
            Revisar citaciones
          </a>
        )}
      </AdminPanel>
    </div>
  );
}
