import {
  crmKey,
  emptyCrm,
  isClosedCrmStage,
  type CrmProfile,
  type CrmStage,
  type CrmStore,
} from "../../src/domain/admin-crm";
import type { Database } from "./database";
import {
  requestId,
  sampleAdmin,
  sampleAt,
  sampleContractor,
  sampleDay,
  sampleId,
  sampleOwner,
} from "./sample-scenario";

export async function seedAdminCrmSamples(db: Database, namespace: string) {
  await db.sql.transaction(async (tx) => {
    const marker = await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,'demo:admin-crm:v1','{}') ON CONFLICT DO NOTHING RETURNING id",
      [namespace],
    );
    if (!marker.rows.length) return;
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [namespace, crmKey, JSON.stringify(emptyCrm)],
    );
    const { rows } = await tx.query<{ data: CrmStore }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id=$2 FOR UPDATE",
      [namespace, crmKey],
    );
    const registry = rows[0].data;
    const partner = sampleId(1100);
    const strategic = sampleId(1101);
    const basis = {
      county: "Gwinnett",
      origin: "referral",
      priority: "medium",
      executive: sampleAdmin,
      sample: true,
    } as const;
    const profiles: CrmProfile[] = [
      {
        ...basis,
        id: partner,
        name: "Red de oficios del Norte",
        type: "partner",
        trade: "Red comercial",
        status: "active",
      },
      {
        ...basis,
        id: strategic,
        name: "Grupo Vivienda Piloto",
        type: "strategic",
        trade: "",
        county: "",
        status: "risk",
        priority: "high",
      },
      {
        ...basis,
        id: sampleOwner,
        name: "Carolina Mendoza",
        type: "owner",
        trade: "Remodelación",
        status: "following",
      },
      {
        ...basis,
        id: sampleContractor,
        name: "Construcciones Ruiz",
        type: "contractor",
        trade: "Remodelación",
        status: "active",
      },
    ];
    const deals: [string, string, CrmStage, number, string?][] = [
      [
        sampleOwner,
        "Ampliación de sala · muestra",
        "new",
        485000,
        requestId(4),
      ],
      [partner, "Acuerdo de referidos · muestra", "contacted", 125000],
      [strategic, "Programa de mantenimiento · muestra", "qualified", 1430000],
      [
        sampleContractor,
        "Plan de crecimiento regional · muestra",
        "proposal",
        240000,
        requestId(1),
      ],
      [partner, "Alianza de cobertura · muestra", "negotiation", 325000],
      [
        sampleOwner,
        "Renovación de espacios · muestra",
        "won",
        650000,
        requestId(2),
      ],
      [strategic, "Campaña de lanzamiento · muestra", "lost", 120000],
    ];
    const opportunities = deals.map(
      ([accountId, title, stage, cents, leadId], index) => ({
        id: sampleId(1120 + index),
        accountId,
        title,
        stage,
        cents,
        leadId,
        at: sampleAt(-7 - index * 5),
        closedAt: isClosedCrmStage(stage) ? sampleAt(-4 - index) : undefined,
        sample: true,
      }),
    );
    const followups: CrmStore["followups"] = [
      {
        id: sampleId(1140),
        accountId: sampleOwner,
        title: "Confirmar la visita de remodelación",
        kind: "call",
        executive: sampleAdmin,
        due: sampleDay(0),
        done: false,
        sample: true,
      },
      {
        id: sampleId(1141),
        accountId: partner,
        title: "Reunión de cobertura comercial",
        kind: "meeting",
        executive: sampleAdmin,
        due: sampleDay(2),
        done: false,
        sample: true,
      },
      {
        id: sampleId(1142),
        accountId: sampleContractor,
        title: "Validar alcance del plan regional",
        kind: "email",
        executive: sampleAdmin,
        due: sampleDay(-1),
        done: false,
        sample: true,
      },
    ];
    const events: CrmStore["events"] = [
      ...opportunities.map((row, i) => ({
        id: sampleId(1160 + i),
        at: row.closedAt ?? row.at,
        accountId: row.accountId,
        kind: "opportunity" as const,
        actor: "Administración de muestra",
        description: row.title,
        stage: row.stage,
        sample: true,
      })),
      ...followups.map((row, i) => ({
        id: sampleId(1170 + i),
        at: sampleAt(-1 - i * 6),
        accountId: row.accountId,
        kind: "followup" as const,
        actor: "Administración de muestra",
        description: "Programación · " + row.title,
        sample: true,
      })),
      {
        id: sampleId(1180),
        at: sampleAt(-1),
        accountId: partner,
        kind: "interaction",
        actor: "Administración de muestra",
        description: "Llamada ficticia para confirmar el condado de cobertura",
        sample: true,
      },
    ];
    const merge = <T extends { id: string }>(old: T[], samples: T[]) => [
      ...old,
      ...samples.filter(({ id }) => !old.some((row) => row.id === id)),
    ];
    const next: CrmStore = {
      profiles: merge(registry.profiles, profiles),
      opportunities: merge(registry.opportunities, opportunities),
      followups: merge(registry.followups, followups),
      events: merge(registry.events, events).sort((a, b) =>
        b.at.localeCompare(a.at),
      ),
    };
    await tx.query(
      "UPDATE ir_config_parameter SET data=$3 WHERE namespace=$1 AND id=$2",
      [namespace, crmKey, JSON.stringify(next)],
    );
  });
}
