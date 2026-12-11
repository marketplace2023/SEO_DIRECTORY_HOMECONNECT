import type {
  AdminAd,
  AdminOperations,
} from "../../src/domain/admin-operations";
import type { Database } from "./database";
import {
  sampleAt,
  sampleCompany,
  sampleDay,
  sampleId,
} from "./sample-scenario";

export async function seedAdvertisingSamples(db: Database, namespace: string) {
  const key = "demo:advertising-samples:v1";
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
    const { rows } = await tx.query<{ data: AdminOperations }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id='admin:operations' FOR UPDATE",
      [namespace],
    );
    const ops = rows[0]?.data;
    if (!ops) return;
    ops.zips = ops.zips.map((row) =>
      !row.updatedAt &&
      ((row.zip === "30046" && row.cityId === "lawrenceville") ||
        (row.zip === "30060" && row.cityId === "marietta"))
        ? { ...row, cityId: row.cityId + "-ga" }
        : row,
    );
    const examples = [
      ["Remodelación de cocinas · muestra", "marketplace", "leads", true],
      ["Acabados residenciales · muestra", "directory", "visibility", true],
      ["Pisos y renovación · muestra", "google", "calls", true],
      ["Diseño interior · muestra", "meta", "traffic", false],
      ["Visitas para remodelar · muestra", "local", "appointments", true],
    ] as const;
    for (const [
      index,
      [title, channel, objective, active],
    ] of examples.entries()) {
      const id = sampleId(180 + index);
      if (ops.ads.some((row) => row.id === id)) continue;
      const campaign: AdminAd = {
        id,
        title,
        channel,
        objective,
        active,
        professionalId: sampleCompany,
        budgetCents: 200_000 + index * 10_000,
        start: sampleDay(-155),
        end: sampleDay(30),
        updatedAt: sampleAt(-1),
        audience:
          "Hogares interesados en renovar sus espacios · audiencia ficticia",
        keywords: "remodelación, acabados, estimación de obra",
        measurements: [145, 115, 85, 55, 25, 2].map((days, period) => ({
          date: sampleDay(-days),
          impressions: 750 + index * 140 + period * 200,
          clicks: 65 + index * 15 + period * 10,
          leads: 8 + period + index,
          calls: 5 + period,
          appointments: 2 + period,
          conversions: 1 + index,
          spend: 4200 + period * 230 + index * 150,
          revenue: 13000 + period * 2100 + index * 5100,
        })),
      };
      ops.ads.push(campaign);
    }
    await tx.query(
      "UPDATE ir_config_parameter SET data=$2 WHERE namespace=$1 AND id='admin:operations'",
      [namespace, JSON.stringify(ops)],
    );
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,'true'::jsonb)",
      [namespace, key],
    );
  });
}

export async function seedDirectoryCarouselSamples(db: Database, namespace: string) {
  if (namespace !== "default" || process.env.NODE_ENV === "production") return;
  const key = "demo:directory-carousel-samples:v1";
  const campaigns = [
    [260, "habita", "Renovación de interiores"],
    [261, "peachtree", "Mantenimiento de techos"],
    [262, "gwinnett", "Instalaciones de plomería"],
    [263, "atlanta-clima", "Revisión de climatización"],
    [264, "roswell", "Instalaciones eléctricas"],
    [265, "demo-gwinnett", "Inspección de cubiertas"],
  ] as const;

  await db.sql.transaction(async (tx) => {
    const { rows: [row] } = await tx.query<{ data: AdminOperations }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id='admin:operations' FOR UPDATE",
      [namespace],
    );
    if (!row) return;
    const loaded = await tx.query(
      "SELECT 1 FROM ir_config_parameter WHERE namespace=$1 AND id=$2",
      [namespace, key],
    );
    if (loaded.rows.length) return;

    for (const [number, professionalId, title] of campaigns) {
      const id = sampleId(number);
      if (row.data.ads.some((ad) => ad.id === id)) continue;
      row.data.ads.push({
        id,
        professionalId,
        title: title + " · muestra",
        channel: "directory",
        objective: "visibility",
        active: true,
        start: sampleDay(-1),
        end: sampleDay(365),
        updatedAt: sampleAt(-1),
        audience: "Audiencia ficticia de demostración",
      });
    }
    await tx.query(
      "UPDATE ir_config_parameter SET data=$2 WHERE namespace=$1 AND id='admin:operations'",
      [namespace, JSON.stringify(row.data)],
    );
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,'true'::jsonb)",
      [namespace, key],
    );
  });
}
