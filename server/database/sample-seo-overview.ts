import type {
  SeoCampaign,
  SeoCitation,
  SeoContent,
  SeoDirectory,
  SeoKeyword,
  SeoListing,
  SeoProject,
  SeoRun,
} from "../../src/domain/local-seo";
import type { Database } from "./database";
import { normalizeKeyword } from "../local-seo/management";
import {
  sampleAdmin,
  sampleAt,
  sampleCompany,
  sampleId,
} from "./sample-scenario";

const demonstration = "Medición manual · muestra ficticia";
const unique = <T extends { id: string }>(rows: T[] = [], additions: T[]) => [
  ...rows,
  ...additions.filter((addition) => !rows.some(({ id }) => addition.id === id)),
];

export async function seedSeoOverviewSamples(db: Database, namespace: string) {
  const key = "demo:seo-overview-samples:v1";
  await db.sql.transaction(async (tx) => {
    if (
      (
        await tx.query(
          "SELECT 1 FROM ir_config_parameter WHERE namespace=$1 AND id=$2",
          [namespace, key],
        )
      ).rows.length
    )
      return;
    for (const [index, client] of [sampleCompany, "demo-gwinnett"].entries()) {
      const base = 500 + index * 100;
      const locality = index === 0 ? "Miami" : "Dacula";
      const { rows } = await tx.query<{ data: SeoProject }>(
        "SELECT data FROM local_seo_project WHERE namespace=$1 AND id=$2",
        [namespace, client],
      );
      const stored = rows[0]?.data;
      const project: SeoProject = stored ?? {
        professionalId: client,
        status: "configured",
        serviceAreaBusiness: false,
        reviewUrl: "",
        nap: {
          name: "Gwinnett Home Demo",
          address: "100 Avenida de Muestra, Dacula, GA 30019",
          phone: "+1 470 555 0101",
          website: "https://gwinnett.example.test",
        },
        campaigns: [],
        tasks: [],
        competitors: [],
        citations: [],
        plans: [],
        exportAllowed: true,
      };
      await tx.query(
        "INSERT INTO local_seo_project(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [namespace, client, JSON.stringify(project)],
      );
      const subjects = [
        `renovación residencial ${locality}`,
        `acabados de cocina ${locality}`,
        `remodelación de baño ${locality}`,
      ];
      const campaigns: SeoCampaign[] = [];
      const runs: SeoRun[] = [];
      for (const [n, keyword] of subjects.entries()) {
        const normalized = normalizeKeyword(keyword);
        const { rows: existing } = await tx.query<{ id: string }>(
          "SELECT id FROM local_seo_keyword WHERE namespace=$1 AND professional_id=$2 AND normalized=$3",
          [namespace, client, normalized],
        );
        const term: SeoKeyword = {
          id: existing[0]?.id ?? sampleId(base + n),
          keyword,
          normalized,
          active: true,
          createdAt: sampleAt(-80),
          updatedAt: sampleAt(-3),
          createdBy: sampleAdmin,
        };
        if (!existing.length)
          await tx.query(
            "INSERT INTO local_seo_keyword(namespace,id,professional_id,normalized,active,data) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
            [
              namespace,
              term.id,
              client,
              normalized,
              true,
              JSON.stringify(term),
            ],
          );
        const campaign: SeoCampaign = {
          id: sampleId(base + 10 + n),
          keyword,
          keywordId: term.id,
          size: 5,
          engine: n === 2 ? "google_maps" : "google_local",
          language: "es",
          spacingKm: 1.5,
          depth: 10,
          center:
            index === 0
              ? { latitude: 25.7617, longitude: -80.1918 }
              : { latitude: 33.9887, longitude: -83.8979 },
          createdAt: sampleAt(-80),
        };
        campaigns.push(campaign);
        for (const [period, day] of [-75, -38, -16, -2].entries()) {
          const run: SeoRun = {
            id: sampleId(base + 20 + n * 4 + period),
            campaignId: campaign.id,
            targetId: "business",
            createdAt: sampleAt(day),
            observedAt: sampleAt(day),
            source: { kind: "manual", label: demonstration, evidenceUrl: "" },
            points: Array.from({ length: 25 }, (_, i) => ({
              row: Math.floor(i / 5),
              column: i % 5,
              rank:
                i === 0
                  ? null
                  : i === 12
                    ? Math.max(1, 4 + n - period)
                    : Math.max(1, (i % 6) + 1 + n - period),
              ...(i === 12
                ? {
                    evidence: {
                      competitors: [
                        {
                          title: "Acabados Norte · muestra",
                          position: 1,
                          rating: 4.8,
                          reviews: 32,
                        },
                        {
                          title: "Taller residencial · muestra",
                          position: 2,
                          rating: 4.6,
                          reviews: 21,
                        },
                        {
                          title: "Diseño y obra · muestra",
                          position: 3,
                          rating: 4.5,
                          reviews: 14,
                        },
                      ],
                    },
                  }
                : {}),
            })),
          };
          runs.push(run);
        }
      }
      const citations: SeoCitation[] = [];
      for (const [n, name] of [
        "Directorio de reformas",
        "Guía de negocios vecinales",
        "Mapa comercial",
      ].entries()) {
        const directory: SeoDirectory = {
          id: sampleId(680 + n),
          name: name + " · muestra",
          active: true,
          type: "directory",
          url: `https://fuente-${n}.example.test`,
          description: "Directorio ficticio para practicar la verificación.",
          updatedAt: sampleAt(-4),
        };
        await tx.query(
          "INSERT INTO local_seo_directory(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [namespace, directory.id, JSON.stringify(directory)],
        );
        const url = directory.url + "/" + client;
        citations.push({
          id: sampleId(base + 56 + n),
          directory: directory.name,
          url,
          status: n === 2 ? "submitted" : "published",
          nap:
            n === 1
              ? { ...project.nap, phone: "+1 305 555 0190" }
              : project.nap,
          observedAt: sampleAt(-5 + n),
        });
        const listing: SeoListing = {
          id: sampleId(base + 60 + n),
          directoryId: directory.id,
          url,
          status: n === 2 ? "pending" : "published",
          verifiedAt: n === 2 ? "" : sampleAt(-4),
          evidence: "Verificación ficticia",
          notes: "Datos de muestra",
          createdAt: sampleAt(-6),
          updatedAt: sampleAt(-4),
          updatedBy: sampleAdmin,
        };
        await tx.query(
          "INSERT INTO local_seo_listing(namespace,id,professional_id,directory_id,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
          [
            namespace,
            listing.id,
            client,
            directory.id,
            JSON.stringify(listing),
          ],
        );
      }
      await tx.query(
        "UPDATE local_seo_project SET data=$3 WHERE namespace=$1 AND id=$2",
        [
          namespace,
          client,
          JSON.stringify({
            ...project,
            campaigns: unique(project.campaigns, campaigns),
            citations: unique(project.citations, citations),
          }),
        ],
      );
      for (const run of runs)
        await tx.query(
          "INSERT INTO local_seo_rank_run(namespace,id,professional_id,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
          [namespace, run.id, client, JSON.stringify(run)],
        );
      const types = ["post", "review", "news", "update"] as const;
      for (const [n, type] of types.entries()) {
        const content: SeoContent = {
          id: sampleId(base + 70 + n),
          type,
          title: `${["Trabajo reciente", "Experiencia de un propietario", "Nueva cobertura", "Horario de atención"][n]} · muestra`,
          body: "Contenido ficticio documentado para practicar la carga manual y la revisión editorial.",
          image: "",
          sourceUrl: "https://publicaciones.example.test/" + type,
          targetUrl: "",
          keywordIds: [],
          status: "published",
          publishedAt: sampleAt(-6),
          author: "Equipo de demostración",
          rating: type === "review" ? 5 : null,
          reply: "",
          evidence: "Registro ficticio del escenario SEO local.",
          createdAt: sampleAt(-6),
          updatedAt: sampleAt(-6),
          createdBy: sampleAdmin,
          updatedBy: sampleAdmin,
        };
        await tx.query(
          "INSERT INTO local_seo_content(namespace,id,professional_id,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
          [namespace, content.id, client, JSON.stringify(content)],
        );
      }
    }
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,'true'::jsonb)",
      [namespace, key],
    );
  });
}
