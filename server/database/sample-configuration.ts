import type { AdminOperations } from "../../src/domain/admin-operations";
import type { Database } from "./database";
import { sampleAt, sampleId } from "./sample-scenario";

export async function seedConfigurationSamples(
  db: Database,
  namespace: string,
) {
  await db.sql.transaction(async (tx) => {
    const marker = await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,'demo:configuration-samples:v1','{}') ON CONFLICT DO NOTHING RETURNING id",
      [namespace],
    );
    if (!marker.rows.length) return;
    const { rows } = await tx.query<{ data: AdminOperations }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id='admin:operations' FOR UPDATE",
      [namespace],
    );
    const current = rows[0]?.data;
    if (!current) return;
    const history = current.configurationHistory ?? [];
    const examples = [
      {
        id: sampleId(1080),
        at: sampleAt(-4),
        actor: "Administración de muestra",
        changes: ["Aviso de mantenimiento programado revisado"],
        sample: true,
      },
      {
        id: sampleId(1081),
        at: sampleAt(-11),
        actor: "Administración de muestra",
        changes: ["Alertas de documentos y tickets habilitadas"],
        sample: true,
      },
    ];
    current.configurationHistory = [
      ...history,
      ...examples.filter(({ id }) => !history.some((row) => row.id === id)),
    ];
    await tx.query(
      "UPDATE ir_config_parameter SET data=$2 WHERE namespace=$1 AND id='admin:operations'",
      [namespace, JSON.stringify(current)],
    );
  });
}
