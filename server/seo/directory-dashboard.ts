import { randomUUID } from "node:crypto";
import { z } from "zod";
import type {
  SeoBacklink,
  SeoDirectoryDashboard,
} from "../../src/domain/seo-directory";
import type {
  SeoContent,
  SeoDirectory,
  SeoKeyword,
  SeoListing,
  SeoProject,
  SeoRun,
} from "../../src/domain/local-seo";
import { napDifferences } from "../../src/domain/local-seo";
import type { DemoState } from "../../src/domain/types";
import type { Database } from "../database/database";
import { safeUrl } from "../local-seo/management";

const backlinkPrefix = "seo:backlink:";
function reviewSourceHost(type: SeoContent["type"], url: string) {
  if (type !== "review" || !url) return;
  try { return new URL(url).hostname; } catch { return; }
}

export async function readDirectoryDashboard(
  db: Database,
  namespace: string,
  state: DemoState,
): Promise<SeoDirectoryDashboard> {
  async function records<T>(
    table: "local_seo_listing" | "local_seo_content" | "local_seo_keyword",
  ) {
    return (
      await db.sql.query<{ professional_id: string; data: T }>(
        `SELECT professional_id,data FROM ${table} WHERE namespace=$1`,
        [namespace],
      )
    ).rows;
  }
  const [
    projects,
    directories,
    listings,
    content,
    keywords,
    gbp,
    runs,
    backlinks,
  ] = await Promise.all([
    db.sql.query<{ data: SeoProject }>(
      "SELECT data FROM local_seo_project WHERE namespace=$1",
      [namespace],
    ),
    db.sql.query<{ data: SeoDirectory }>(
      "SELECT data FROM local_seo_directory WHERE namespace=$1 ORDER BY data->>'name'",
      [namespace],
    ),
    records<SeoListing>("local_seo_listing"),
    records<SeoContent>("local_seo_content"),
    records<SeoKeyword>("local_seo_keyword"),
    db.sql.query<{ id: string }>(
      "SELECT id FROM google_business_connection WHERE namespace=$1 AND data->>'selected' <> ''",
      [namespace],
    ),
    db.sql.query<{ professional_id: string; data: SeoRun }>(
      `SELECT DISTINCT ON (professional_id, data->>'campaignId') professional_id,data
       FROM local_seo_rank_run WHERE namespace=$1 AND data->>'targetId'='business'
       ORDER BY professional_id, data->>'campaignId', (data->>'observedAt')::timestamptz DESC, id`,
      [namespace],
    ),
    db.sql.query<{ data: SeoBacklink }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id LIKE $2",
      [namespace, backlinkPrefix + "%"],
    ),
  ]);
  const companyIds = new Set(state.professionals.map(({ id }) => id));
  const projectsById = new Map(
    projects.rows.map(({ data }) => [data.professionalId, data]),
  );
  const gbpIds = new Set(gbp.rows.map(({ id }) => id));
  const companies = state.professionals.map(
    ({ id, name, city, socialLinks }) => {
      const nap = projectsById.get(id)?.nap;
      return {
        id,
        name,
        city,
        nap: Boolean(nap?.name && nap.address && nap.phone),
        gbp: gbpIds.has(id) || Boolean(socialLinks?.googleBusiness),
        social: Object.entries(socialLinks || {}).some(
          ([key, value]) =>
            !["website", "whatsapp", "googleBusiness"].includes(key) &&
            Boolean(value),
        ),
        website: Boolean(nap?.website || socialLinks?.website),
      };
    },
  );
  return {
    companies,
    directories: directories.rows.map(({ data }) => data),
    citations: projects.rows.flatMap(({ data: project }) =>
      companyIds.has(project.professionalId)
        ? project.citations.map(
            ({ id, directory, status, observedAt, nap }) => ({
              id,
              directory,
              status,
              observedAt,
              professionalId: project.professionalId,
              matchesNap: napDifferences(project.nap, nap).every(
                ({ status }) => status === "match",
              ),
            }),
          )
        : [],
    ),
    listings: listings
      .filter((row) => companyIds.has(row.professional_id))
      .map(({ professional_id, data: { directoryId, status, updatedAt } }) => ({
        professionalId: professional_id,
        directoryId,
        status,
        updatedAt,
      })),
    content: content
      .filter((row) => companyIds.has(row.professional_id))
      .map(
        ({
          professional_id,
          data: { id, title, type, status, author, updatedAt, rating, sourceUrl, reply },
        }) => ({
          professionalId: professional_id,
          id,
          title,
          type,
          status,
          author,
          updatedAt,
          rating,
          sourceHost: reviewSourceHost(type, sourceUrl),
          responded: Boolean(reply),
        }),
      ),
    keywords: keywords
      .filter((row) => companyIds.has(row.professional_id))
      .map(({ professional_id, data: { keyword, active, updatedAt } }) => ({
        professionalId: professional_id,
        keyword,
        active,
        updatedAt,
      })),
    backlinks: backlinks.rows
      .map(({ data }) => data)
      .filter((record) => companyIds.has(record.professionalId)),
    observations: runs.rows.flatMap(({ professional_id, data }) => {
      const campaign = projectsById
        .get(professional_id)
        ?.campaigns.find(({ id }) => id === data.campaignId);
      if (!companyIds.has(professional_id) || !campaign) return [];
      const center = Math.floor(campaign.size / 2);
      const observedResults =
        data.points.find(
          ({ row, column }) => row === center && column === center,
        )?.evidence?.competitors ?? [];
      return [
        {
          id: data.id,
          professionalId: professional_id,
          keyword: campaign.keyword,
          engine: campaign.engine,
          size: campaign.size,
          observedAt: data.observedAt,
          source: data.source.label,
          points: data.points.map(({ row, column, rank }) => ({
            row,
            column,
            rank,
          })),
          results: [...observedResults]
            .sort((a, b) => a.position - b.position)
            .slice(0, 3),
        },
      ];
    }),
  };
}

const backlinkSchema = z.object({
  id: z.string().uuid().optional(),
  professionalId: z.string().min(1).max(100),
  sourceUrl: safeUrl.refine(Boolean),
  targetUrl: safeUrl.refine(Boolean),
  active: z.boolean(),
});

export async function readDirectoryContent(
  db: Database,
  namespace: string,
  state: DemoState,
  id: string,
) {
  if (!z.string().uuid().safeParse(id).success) return;
  const row = (
    await db.sql.query<{ professional_id: string; data: SeoContent }>(
      "SELECT professional_id,data FROM local_seo_content WHERE namespace=$1 AND id=$2",
      [namespace, id],
    )
  ).rows[0];
  if (
    row &&
    state.professionals.some((company) => company.id === row.professional_id)
  )
    return { professionalId: row.professional_id, record: row.data };
}

export async function saveDirectoryBacklink(
  db: Database,
  namespace: string,
  state: DemoState,
  actorId: string,
  body: unknown,
) {
  const input = backlinkSchema.parse(body);
  if (!state.professionals.some(({ id }) => id === input.professionalId))
    throw Error("Selecciona un contratista disponible.");
  if (input.sourceUrl === input.targetUrl)
    throw Error("La página de origen y la de destino deben ser distintas.");
  const record = {
    ...input,
    id: input.id || randomUUID(),
    updatedAt: new Date().toISOString(),
  };
  const key = backlinkPrefix + record.id;
  await db.sql.transaction(async (tx) => {
    const before = input.id
      ? (
          await tx.query<{ data: SeoBacklink }>(
            "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id=$2 FOR UPDATE",
            [namespace, key],
          )
        ).rows[0]?.data
      : undefined;
    if (input.id && !before) throw Error("Backlink no disponible.");
    await tx.query(
      `INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3)
       ON CONFLICT(namespace,id) DO UPDATE SET data=excluded.data`,
      [namespace, key, JSON.stringify(record)],
    );
    const activityId = randomUUID();
    await tx.query(
      "INSERT INTO local_seo_activity(namespace,id,professional_id,data) VALUES($1,$2,$3,$4)",
      [
        namespace,
        activityId,
        record.professionalId,
        JSON.stringify({
          id: activityId,
          at: record.updatedAt,
          actorId,
          action: "backlink",
          detail: "Backlink actualizado en Directorio y contenidos",
          before: before ?? null,
          after: record,
        }),
      ],
    );
  });
  return record;
}
