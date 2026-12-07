import type { SecurityEvent } from "../../src/domain/platform-security";
import { sampleBackupKey } from "../security/dashboard";
import type { Database } from "./database";
import { sampleAdmin, sampleAt, sampleDay, sampleId } from "./sample-scenario";

export async function seedSecuritySamples(db: Database, namespace: string) {
  await db.sql.transaction(async (tx) => {
    const marker = await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,'demo:security-samples:v1','{}') ON CONFLICT DO NOTHING RETURNING id",
      [namespace],
    );
    if (!marker.rows.length) return;
    const locations = [
      "Georgia",
      "Florida",
      "Texas",
      "Carolina del Norte",
      "Virginia",
      "Georgia",
    ];
    const access = locations.flatMap((origin, month): SecurityEvent[] =>
      (["accepted", "rejected", "blocked"] as const).map((kind, index) => ({
        id: sampleId(1010 + month * 3 + index),
        at: sampleAt(-8 - month * 30),
        kind,
        portal: index === 2 ? "Administración" : "Contratista",
        origin,
        sample: true,
        actor: index === 0 ? "Cuenta ficticia de acceso" : undefined,
        count:
          index === 0
            ? 38 - month * 4
            : index === 1
              ? 8 - month
              : 3 + (month % 3),
      })),
    );
    const cases: SecurityEvent[] = [
      {
        id: sampleId(1040),
        at: sampleAt(-2),
        kind: "unusual",
        origin: "Florida",
        portal: "Administración",
        actor: "Operador de muestra",
        count: 1,
        sample: true,
        detail: "Alerta ficticia por un cambio de ubicación.",
      },
      {
        id: sampleId(1041),
        at: sampleAt(-3),
        kind: "permissions",
        origin: "Panel de Seguridad",
        portal: "Administración",
        actor: "Administración de muestra",
        count: 1,
        sample: true,
        detail: "Revisión de permisos de un rol de demostración.",
        reviewed: {
          at: sampleAt(-2),
          actorId: sampleAdmin,
          note: "Cambio ficticio verificado.",
        },
      },
    ];
    for (const row of [...access, ...cases]) {
      await tx.query(
        "INSERT INTO security_event(namespace,id,occurred_at,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [namespace, row.id, row.at, JSON.stringify(row)],
      );
    }
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [
        namespace,
        sampleBackupKey,
        JSON.stringify({
          at: sampleDay(-1) + "T05:00:00.000Z",
          frequency: "Diaria",
          retention: 30,
        }),
      ],
    );
  });
}
