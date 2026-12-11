import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import {
  platformModules,
  type PlatformModule,
} from "../../src/domain/platform-roles";
import {
  alertKinds,
  securityRetentionDays,
  type SecurityEvent,
  type SecurityOverview,
} from "../../src/domain/platform-security";
import type { Accounts } from "../auth/accounts";
import type { Database } from "../database/database";
import { sampleId } from "../database/sample-scenario";
import { readSetting } from "../seo/routes";

const dayMs = 86_400_000;
const maxEvents = 1500;
export const sampleBackupKey = "demo:security-backup";

export async function recordLogin(
  db: Database,
  namespace: string,
  kind: "accepted" | "rejected" | "blocked" | "challenge",
  application: unknown,
  address?: string,
  actorId?: string,
) {
  const portal =
    application === "admin"
      ? "Administración"
      : application === "contractor"
        ? "Contratista"
        : application === "public" ? "Acceso público" : "Propietario";
  const origin =
    address && /^(?:::1|(?:::ffff:)?127\.0\.0\.1)$/.test(address)
      ? "Red local"
      : "Origen sin geolocalizar";
  const now = Date.now();
  const id =
    kind === "blocked"
      ? "blocked-" + Math.floor(now / 60_000) + "-" + portal + "-" + origin
      : randomUUID();
  const event: SecurityEvent = {
    id,
    at: new Date(now).toISOString(),
    kind,
    portal,
    origin,
    actorId,
    count: 1,
  };
  try {
    await db.sql.query(
      `INSERT INTO security_event(namespace,id,occurred_at,data)
       SELECT namespace,$2,$3,$4::jsonb FROM prototype_dataset WHERE namespace=$1
       ON CONFLICT(namespace,id) DO UPDATE SET data=jsonb_set(security_event.data,'{count}',to_jsonb((security_event.data->>'count')::int+1))`,
      [namespace, id, event.at, JSON.stringify(event)],
    );
  } catch {
    console.error("No se pudo registrar un evento de acceso.");
  }
}

export async function pruneSecurityEvents(db: Database) {
  await db.sql.query("DELETE FROM security_event WHERE occurred_at < $1", [
    new Date(Date.now() - securityRetentionDays * dayMs).toISOString(),
  ]);
}

export async function securityDashboard(
  method: "GET" | "POST",
  body: unknown,
  db: Database,
  accounts: Accounts,
  namespace: string,
  user: AuthUser | null,
  send: (status: number, data: unknown) => void,
) {
  if (!user || user.role !== "admin" || user.platformAccess)
    return send(user ? 403 : 401, {
      error: "Acceso reservado al superadministrador.",
    });
  const production = process.env.NODE_ENV === "production";
  const sampleWorkspace = !production && namespace === "default" && user.demo;
  if (method === "POST") {
    const input = z
      .object({
        id: z.string().min(1).max(150),
        note: z.string().trim().min(5).max(400),
      })
      .parse(body);
    const at = new Date().toISOString();
    const result = await db.sql.transaction(async (tx) => {
      const { rows } = await tx.query<{ data: SecurityEvent }>(
        "SELECT data FROM security_event WHERE namespace=$1 AND id=$2 FOR UPDATE",
        [namespace, input.id],
      );
      const event = rows[0]?.data;
      if (
        !event ||
        (event.sample && !sampleWorkspace) ||
        !alertKinds.some((kind) => kind === event.kind)
      )
        return 404;
      if (event.reviewed) return 409;
      event.reviewed = { at, actorId: user.id, note: input.note };
      await tx.query(
        "UPDATE security_event SET data=$3 WHERE namespace=$1 AND id=$2",
        [namespace, event.id, JSON.stringify(event)],
      );
      const log: SecurityEvent = {
        id: randomUUID(),
        at,
        kind: "review",
        actorId: user.id,
        portal: "Administración",
        origin: "Panel de Seguridad",
        count: 1,
        detail: "Alerta revisada · " + event.id,
        sample: event.sample,
      };
      await tx.query(
        "INSERT INTO security_event(namespace,id,occurred_at,data) VALUES($1,$2,$3,$4)",
        [namespace, log.id, log.at, JSON.stringify(log)],
      );
      return 200;
    });
    return send(
      result,
      result === 200
        ? { ok: true }
        : {
            error:
              result === 404
                ? "Alerta no disponible."
                : "La alerta ya fue revisada.",
          },
    );
  }
  const cutoff = new Date(
    Date.now() - securityRetentionDays * dayMs,
  ).toISOString();
  const [recent, backup] = await Promise.all([
    db.sql.query<{ data: SecurityEvent }>(
      "SELECT data FROM security_event WHERE namespace=$1 AND occurred_at >= $2 AND ($3::boolean OR data->>'sample' IS DISTINCT FROM 'true') ORDER BY occurred_at DESC,id DESC LIMIT $4",
      [namespace, cutoff, sampleWorkspace, maxEvents],
    ),
    sampleWorkspace
      ? readSetting<SecurityOverview["backup"]>(
          db,
          namespace,
          sampleBackupKey,
          undefined,
        )
      : undefined,
  ]);
  const { names, owners, contractors, ...coverage } =
    accounts.securityCoverage(namespace);
  const staff = accounts
    .platformStaff(namespace)
    .filter(({ id }) => names.has(id));
  const platform = accounts.platformRoles(namespace);
  const sampleRole = sampleId(110);
  const roles: SecurityOverview["roles"] = [
    {
      label: "Superadministrador",
      users: staff.filter(({ protected: primary }) => primary).length,
      scope: "Administración de la plataforma",
    },
    ...platform.roles
      .filter(({ id }) => sampleWorkspace || id !== sampleRole)
      .map((role) => ({
        label: role.name,
        users: staff.filter(({ roleId }) => roleId === role.id).length,
        scope: role.active
          ? Object.keys(role.grants)
              .map((key) => platformModules[key as PlatformModule])
              .join(", ") || "Sin permisos asignados"
          : "Rol inactivo",
        sample: role.id === sampleRole,
      })),
    {
      label: "Contratista",
      users: contractors,
      scope: "Operación de la empresa y proyectos",
    },
    {
      label: "Usuario final",
      users: owners,
      scope: "Solicitudes, proyectos y reseñas propias",
    },
  ];
  const events: SecurityEvent[] = recent.rows.map(({ data }) => ({
    ...data,
    actor:
      data.actor ??
      (data.actorId
        ? (names.get(data.actorId) ?? "Cuenta no disponible")
        : undefined),
  }));
  events.push(
    ...platform.events
      .filter(
        ({ at, roleId }) =>
          at >= cutoff && (sampleWorkspace || roleId !== sampleRole),
      )
      .map((entry): SecurityEvent => ({
        id: entry.id,
        at: entry.at,
        kind: "permissions",
        actor: entry.actor,
        portal: "Administración",
        origin: "Roles y permisos",
        count: 1,
        detail: entry.detail,
        sample: entry.roleId === sampleRole,
      })),
  );
  events.sort((a, b) => b.at.localeCompare(a.at));
  send(200, {
    ...coverage,
    events: events.slice(0, maxEvents),
    maxEvents,
    roles,
    backup,
    sampleWorkspace,
    production,
  } satisfies SecurityOverview);
}
