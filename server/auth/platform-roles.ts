import { randomUUID } from "node:crypto";
import type { Transaction } from "@electric-sql/pglite";
import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import {
  platformModuleKeys,
  platformRolesKey,
  type PlatformRoleEvent,
  type PlatformRoleWorkspace,
} from "../../src/domain/platform-roles";
import { normalize } from "../../src/domain/types";
import type { Database } from "../database/database";
import type { Accounts } from "./accounts";

const id = z.uuid();
const name = z.string().trim().min(2).max(100);
const schema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    id: id.optional(),
    name,
    description: z.string().trim().max(500),
    grants: z.partialRecord(
      z.enum(platformModuleKeys),
      z.enum(["read", "write"]),
    ),
  }),
  z.object({ action: z.literal("duplicate"), id }),
  z.object({ action: z.enum(["activate", "deactivate", "delete"]), id }),
  z.object({
    action: z.literal("assign"),
    accountId: id,
    roleId: id.nullable(),
  }),
  z.object({
    action: z.literal("invite"),
    name,
    email: z.email().max(160),
    roleId: id,
  }),
  z.object({ action: z.enum(["resend", "invitation-link"]), accountId: id }),
]);

export async function platformRolesRoute({
  method,
  body,
  user,
  namespace,
  db,
  accounts,
  send,
}: {
  method: "GET" | "POST";
  body?: unknown;
  user: AuthUser | null;
  namespace: string;
  db: Database;
  accounts: Accounts;
  send: (status: number, data: unknown) => void;
}) {
  if (!user || user.role !== "admin" || user.platformAccess) {
    send(user ? 403 : 401, {
      error: "Acceso reservado al superadministrador.",
    });
    return;
  }
  const current = accounts.platformRoles(namespace);
  const staff = accounts.platformStaff(namespace);
  if (method === "GET") {
    const workspace: PlatformRoleWorkspace = {
      ...current,
      staff,
      externalCounts: accounts.platformExternalCounts(namespace),
      localInvites: accounts.email.local,
    };
    send(200, workspace);
    return;
  }
  if (process.env.NODE_ENV === "production" && !user.mfaEnabled) {
    send(403, { error: "Activa MFA en Seguridad para administrar el acceso." });
    return;
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    send(400, { error: "Revisa los datos del rol o de la cuenta." });
    return;
  }
  const input = parsed.data;
  const next = structuredClone(current);
  const at = new Date().toISOString();
  for (const key of Object.keys(next.assignments)) {
    if (!staff.some((account) => account.id === key))
      delete next.assignments[key];
  }
  const write = (tx: Transaction) =>
    tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT(namespace,id) DO UPDATE SET data=excluded.data",
      [namespace, platformRolesKey, JSON.stringify(next)],
    );
  function record(
    action: PlatformRoleEvent["action"],
    roleId: string,
    detail: string,
  ) {
    next.events = [
      { id: randomUUID(), at, actor: user!.name, action, detail, roleId },
      ...next.events,
    ].slice(0, 1000);
  }
  function getRole(roleId: string) {
    const role = next.roles.find((item) => item.id === roleId);
    if (!role) throw Error("Rol personalizado no disponible.");
    return role;
  }
  function ensureCapacity() {
    if (next.roles.length >= 100)
      throw Error("Se alcanzó el límite de 100 roles personalizados.");
  }
  try {
    let delivery: string | undefined;
    if (input.action === "save") {
      if (input.grants.integrations === "write")
        throw Error("Integraciones dispone de consulta.");
      const existing = input.id ? getRole(input.id) : undefined;
      if (!existing) ensureCapacity();
      if (
        [
          "superadministrador",
          "usuario final",
          "contratista",
          "equipo de contratista",
          "equipo seo",
        ].includes(normalize(input.name)) ||
        next.roles.some(
          (item) =>
            item.id !== existing?.id &&
            normalize(item.name) === normalize(input.name),
        )
      )
        throw Error("Ya existe un rol con este nombre.");
      const role = {
        id: existing?.id ?? randomUUID(),
        name: input.name,
        description: input.description,
        active: existing?.active ?? false,
        grants: input.grants,
        updatedAt: at,
      };
      next.roles = [...next.roles.filter((item) => item.id !== role.id), role];
      record(
        "save",
        role.id,
        role.name + (existing ? " · actualizado" : " · creado"),
      );
    } else if (input.action === "duplicate") {
      ensureCapacity();
      const base = getRole(input.id);
      const stem = base.name.slice(0, 80);
      let copy = stem + " (copia)";
      for (
        let number = 2;
        next.roles.some((item) => normalize(item.name) === normalize(copy));
        number++
      )
        copy = stem + " (copia " + number + ")";
      const role = {
        ...base,
        id: randomUUID(),
        name: copy,
        active: false,
        updatedAt: at,
      };
      next.roles.push(role);
      record("duplicate", role.id, base.name + " → " + role.name);
    } else if (input.action === "assign") {
      const account = staff.find(
        (item) => item.id === input.accountId && !item.protected,
      );
      if (!account)
        throw Error("Selecciona una cuenta administrativa delegada.");
      const role = input.roleId ? getRole(input.roleId) : undefined;
      if (account.roleId === role?.id) {
        send(200, { ok: true });
        return;
      }
      if (role) next.assignments[account.id] = role.id;
      else delete next.assignments[account.id];
      record(
        "assign",
        role?.id ?? account.roleId ?? "",
        account.name + " → " + (role?.name ?? "Sin rol"),
      );
    } else if (input.action === "invite") {
      const role = getRole(input.roleId);
      delivery = await accounts.inviteAdministrativeAccount(
        namespace,
        { ...input, role: "admin" },
        undefined,
        async (save, accountId) => {
          next.assignments[accountId] = role.id;
          record("invite", role.id, input.name + " · " + role.name);
          await db.sql.transaction(async (tx) => {
            await save(tx);
            await write(tx);
          });
          accounts.setPlatformRoles(namespace, next);
        },
      );
      send(200, { ok: true, delivery });
      return;
    } else if (
      input.action === "resend" ||
      input.action === "invitation-link"
    ) {
      const account = staff.find(
        (item) =>
          item.id === input.accountId && !item.protected && item.invited,
      );
      if (!account)
        throw Error(
          "No hay una invitación administrativa pendiente para esa cuenta.",
        );
      if (input.action === "invitation-link") {
        send(200, {
          link: await accounts.administrativeInvitation(namespace, account.id),
        });
        return;
      }
      delivery = await accounts.resendAdministrativeInvitation(
        namespace,
        account.id,
      );
      record("resend", account.roleId ?? "", account.name);
    } else if ("id" in input) {
      const role = getRole(input.id);
      if (input.action === "delete") {
        if (Object.values(next.assignments).includes(role.id))
          throw Error("Retira las asignaciones antes de eliminar el rol.");
        next.roles = next.roles.filter((item) => item.id !== role.id);
      } else {
        role.active = input.action === "activate";
        role.updatedAt = at;
      }
      record(input.action, role.id, role.name);
    }
    await db.sql.transaction(async (tx) => {
      await write(tx);
    });
    accounts.setPlatformRoles(namespace, next);
    send(200, { ok: true, delivery });
  } catch (error) {
    send(409, { error: (error as Error).message });
  }
}
