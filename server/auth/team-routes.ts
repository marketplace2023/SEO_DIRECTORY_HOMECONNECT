import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import {
  allows,
  teamLevels,
  teamModules,
  teamRoles,
} from "../../src/domain/contractor-team";
import type { Accounts } from "./accounts";

const name = z.string().trim().min(2).max(100);
const role = z.enum(teamRoles);
const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("invite"),
    name,
    role,
    email: z.string().trim().email().max(160),
  }),
  z.object({ action: z.literal("edit"), id: z.uuid(), name, role }),
  z.object({ action: z.literal("status"), id: z.uuid(), active: z.boolean() }),
  z.object({ action: z.literal("resend"), id: z.uuid() }),
  z.object({ action: z.literal("local-link"), id: z.uuid() }),
  z.object({
    action: z.literal("permissions"),
    role: role.exclude(["administrator"]),
    permissions: z.record(z.enum(teamModules), z.enum(teamLevels)),
  }),
]);

export async function teamRoutes(
  method: "GET" | "POST",
  input: unknown,
  user: AuthUser | null,
  namespace: string,
  accounts: Accounts,
  send: (status: number, data: unknown) => void,
  changed: () => void,
) {
  if (
    user?.role !== "contractor" ||
    !user.professionalId ||
    !user.emailVerified ||
    !allows(user, "permissions", method === "POST")
  ) {
    send(user ? 403 : 401, {
      error:
        "Se requiere una cuenta administradora del equipo con correo confirmado.",
    });
    return;
  }
  if (method === "GET") {
    send(200, await accounts.getTeam(namespace, user.professionalId));
    return;
  }
  const parsed = command.safeParse(input);
  if (!parsed.success) {
    send(400, { error: "Revisa el nombre, correo, rol y permisos." });
    return;
  }
  const action = parsed.data;
  try {
    if (action.action === "local-link") {
      send(200, await accounts.teamInvitation(namespace, user, action.id));
      return;
    }
    if (action.action === "permissions") {
      if (
        action.role === "viewer" &&
        teamModules.some(
          (module) =>
            module !== "account" && action.permissions[module] === "write",
        )
      ) {
        send(400, {
          error:
            "El rol Solo lectura admite únicamente consulta o acceso desactivado.",
        });
        return;
      }
      await accounts.saveTeamRole(
        namespace,
        user,
        action.role,
        action.permissions,
      );
      changed();
      send(200, { ok: true });
      return;
    }
    const result =
      action.action === "resend"
        ? await accounts.resendTeamInvitation(namespace, user, action.id)
        : await accounts.saveTeamMember(namespace, user, action);
    changed();
    send(action.action === "invite" ? 201 : 200, result);
  } catch (cause) {
    send(409, { error: (cause as Error).message });
  }
}
