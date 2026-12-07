import {
  emptyRegistry,
  providerCatalog,
  registryKey,
  type Integration,
  type IntegrationEvent,
  type IntegrationRegistry,
  type Provider,
} from "../../src/domain/integrations";
import type { Database } from "./database";
import { sampleAt, sampleId } from "./sample-scenario";

export async function seedIntegrationSamples(db: Database, namespace: string) {
  await db.sql.transaction(async (tx) => {
    const marker = await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,'demo:integration-samples:v1','{}') ON CONFLICT DO NOTHING RETURNING id",
      [namespace],
    );
    if (!marker.rows.length) return;
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [namespace, registryKey, JSON.stringify(emptyRegistry)],
    );
    const { rows } = await tx.query<{ data: IntegrationRegistry }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id=$2 FOR UPDATE",
      [namespace, registryKey],
    );
    const registry = rows[0].data;
    const providers: Provider[] = [
      "google",
      "googleAds",
      "meta",
      "stripe",
      "mailchimp",
      "twilio",
      "slack",
      "zapier",
    ];
    const connections: Integration[] = providers.map((provider, index) => ({
      id: sampleId(910 + index),
      name: providerCatalog[provider][0],
      provider,
      category: providerCatalog[provider][1],
      enabled: provider !== "zapier",
      interval: 0,
      notes: "Integración ficticia para practicar el monitoreo de proveedores.",
      demo: true,
      sampleError: provider === "slack",
    }));
    const events: IntegrationEvent[] = connections.flatMap((row, index) =>
      [index + 1, index * 8 + 31, index * 19 + 36].map((days, run) => ({
        id: sampleId(950 + index * 3 + run),
        connectionId: row.id,
        connection: row.name,
        demo: true,
        actor: "Administración de muestra",
        kind: "Sincronización",
        at: sampleAt(-days),
        result: row.sampleError && run === 0 ? "Error" : "Correcto",
        detail:
          row.sampleError && run === 0
            ? "Error simulado de conexión."
            : "Sincronización con datos ficticios completada.",
      })),
    );
    registry.connections.push(
      ...connections.filter(
        ({ id }) => !registry.connections.some((row) => row.id === id),
      ),
    );
    registry.events.push(
      ...events.filter(
        ({ id }) => !registry.events.some((row) => row.id === id),
      ),
    );
    registry.events.sort((a, b) => b.at.localeCompare(a.at));
    await tx.query(
      "UPDATE ir_config_parameter SET data=$3 WHERE namespace=$1 AND id=$2",
      [namespace, registryKey, JSON.stringify(registry)],
    );
  });
}
