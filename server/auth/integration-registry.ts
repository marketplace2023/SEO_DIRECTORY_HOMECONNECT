import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import {
  emptyRegistry,
  integrationCategories,
  providerCatalog,
  registryKey,
  type Integration,
  type IntegrationEvent,
  type IntegrationRegistry,
  type IntegrationWorkspace,
} from "../../src/domain/integrations";
import type { Database } from "../database/database";
import { readSetting } from "../seo/routes";

function event(
  row: Integration,
  actor: string,
  kind: IntegrationEvent["kind"],
  result: IntegrationEvent["result"],
  detail: string,
  now: number,
): IntegrationEvent {
  return {
    id: randomUUID(),
    connectionId: row.id,
    connection: row.name,
    actor,
    at: new Date(now).toISOString(),
    kind,
    result,
    detail,
    demo: row.demo,
  };
}

function nextTime(interval: number, now: number) {
  return interval
    ? new Date(now + interval * 3_600_000).toISOString()
    : undefined;
}

function simulate(row: Integration, actor: string, now: number) {
  row.nextAt = nextTime(row.interval, now);
  return event(
    row,
    actor,
    "Sincronización",
    row.sampleError ? "Error" : "Correcto",
    row.sampleError
      ? "Fallo simulado del proveedor. Revisa la configuración de la muestra antes de reintentar."
      : "Ejecución simulada completada con datos ficticios.",
    now,
  );
}

async function update<T>(
  db: Database,
  namespace: string,
  mutation: (registry: IntegrationRegistry) => {
    value: T;
    events: IntegrationEvent[];
  },
) {
  return db.sql.transaction(async (tx) => {
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [namespace, registryKey, JSON.stringify(emptyRegistry)],
    );
    const { rows } = await tx.query<{ data: IntegrationRegistry }>(
      "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id=$2 FOR UPDATE",
      [namespace, registryKey],
    );
    const registry = rows[0].data;
    const { value, events } = mutation(registry);
    if (events.length) {
      registry.events = [...events, ...registry.events].slice(0, 1200);
      await tx.query(
        "UPDATE ir_config_parameter SET data=$3 WHERE namespace=$1 AND id=$2",
        [namespace, registryKey, JSON.stringify(registry)],
      );
    }
    return value;
  });
}

export async function runScheduledIntegrationSamples(db: Database) {
  if (process.env.NODE_ENV === "production") return;
  const registry = await readSetting(db, "default", registryKey, emptyRegistry);
  const now = Date.now();
  const isDue = (row: Integration) =>
    row.demo &&
    row.enabled &&
    row.interval &&
    row.nextAt &&
    Date.parse(row.nextAt) <= now;
  if (!registry.connections.some(isDue)) return;
  await update(db, "default", (current) => ({
    value: undefined,
    events: current.connections
      .filter(isDue)
      .map((row) => simulate(row, "Programador de demostración", now)),
  }));
}

const saveInput = z.object({
  action: z.literal("save"),
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  provider: z.enum(
    Object.keys(providerCatalog) as [keyof typeof providerCatalog],
  ),
  category: z.enum(
    Object.keys(integrationCategories) as [keyof typeof integrationCategories],
  ),
  notes: z.string().trim().max(500),
  enabled: z.boolean(),
  interval: z.union([
    z.literal(0),
    z.literal(1),
    z.literal(24),
    z.literal(168),
  ]),
  demo: z.boolean(),
  sampleError: z.boolean(),
});
const runInput = z.object({
  action: z.enum(["check", "sync"]),
  id: z.string().uuid(),
});

export async function integrationRegistryRoute(
  method: "GET" | "POST",
  body: unknown,
  user: AuthUser | null,
  namespace: string,
  db: Database,
  runtime: IntegrationWorkspace["runtime"],
  send: (code: number, body: unknown) => void,
) {
  if (user?.role !== "admin")
    return send(403, { error: "Acceso administrativo requerido." });
  const allowDemo =
    process.env.NODE_ENV !== "production" &&
    namespace === "default" &&
    user.demo;
  if (method === "GET") {
    const registry = await readSetting(
      db,
      namespace,
      registryKey,
      emptyRegistry,
    );
    return send(200, {
      connections: allowDemo
        ? registry.connections
        : registry.connections.filter((row) => !row.demo),
      events: allowDemo
        ? registry.events
        : registry.events.filter((row) => !row.demo),
      allowDemo,
      runtime,
    });
  }
  const input = z.union([saveInput, runInput]).parse(body);
  const now = Date.now();
  const result = await update(db, namespace, (registry) => {
    const old = registry.connections.find((item) => item.id === input.id);
    if (input.id && !old) return { value: 404, events: [] };
    if ((old?.demo || (input.action === "save" && input.demo)) && !allowDemo)
      return { value: 403, events: [] };
    if (input.action === "save") {
      const { action, ...fields } = input;
      if (old && Boolean(old.demo) !== input.demo)
        return { value: 409, events: [] };
      const interval = input.demo ? input.interval : 0;
      const row: Integration = {
        ...fields,
        id: old?.id ?? randomUUID(),
        interval,
        sampleError: input.demo && input.sampleError,
        nextAt: input.enabled
          ? old?.enabled && old.interval === interval
            ? (old.nextAt ?? nextTime(interval, now))
            : nextTime(interval, now)
          : undefined,
      };
      if (old) registry.connections[registry.connections.indexOf(old)] = row;
      else registry.connections.push(row);
      return {
        value: 200,
        events: [
          event(
            row,
            user.name,
            "Configuración",
            "Correcto",
            old
              ? row.enabled
                ? "Registro actualizado."
                : "Registro desactivado en el panel."
              : "Integración registrada.",
            now,
          ),
        ],
      };
    }
    if (!old?.enabled || (input.action === "sync" && !old.demo))
      return { value: 409, events: [] };
    if (input.action === "sync")
      return { value: 200, events: [simulate(old, user.name, now)] };
    const status = Object.hasOwn(runtime, old.provider)
      ? runtime[old.provider as keyof typeof runtime]
      : undefined;
    const outcome = old.demo
      ? "Correcto"
      : status?.ready
        ? "Correcto"
        : "Pendiente";
    return {
      value: 200,
      events: [
        event(
          old,
          user.name,
          "Verificación",
          outcome,
          old.demo
            ? "Configuración de demostración verificada."
            : status
              ? status.label + " · " + status.details
              : "Proveedor inventariado sin conector operativo en este panel.",
          now,
        ),
      ],
    };
  });
  const errors: Record<number, string> = {
    403: "La simulación está reservada a la demostración local.",
    404: "Integración no disponible.",
    409: "La operación no está disponible para esta integración o su estado actual.",
  };
  send(result, result === 200 ? { ok: true } : { error: errors[result] });
}
