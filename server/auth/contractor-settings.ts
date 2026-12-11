import { z } from "zod";
import type { AuthUser } from "../../src/auth/types";
import {
  companyInput,
  contractorPreferences,
  defaultContractorPreferences,
} from "../../src/domain/contractor-settings";
import { allows } from "../../src/domain/contractor-team";
import { emptyProfileDetails } from "../../src/domain/public-profile";
import { serviceCity } from "../../src/domain/service-cities";
import { isPublicWebUrl } from "../../src/domain/social-links";
import type { DemoState } from "../../src/domain/types";
import { checkoutEnabled } from "../contractor-checkout";
import type { Database } from "../database/database";
import type { GoogleBusiness } from "../google/business-profile";
import type { Accounts } from "./accounts";

const password = z.string().min(1).max(128);
const code = z.string().trim().max(48);
const commands = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    preferences: contractorPreferences,
    company: companyInput.optional(),
  }),
  z.object({ action: z.literal("revoke") }),
  z.object({
    action: z.literal("password"),
    password,
    next: z
      .string()
      .min(8)
      .max(128)
      .regex(/^(?=.*[A-Za-z])(?=.*\d).+$/),
    code: code.optional(),
  }),
  z.object({ action: z.literal("begin-mfa"), password }),
  z.object({
    action: z.literal("enable-mfa"),
    code: z.string().regex(/^\d{6}$/),
  }),
  z.object({ action: z.literal("disable-mfa"), password, code }),
]);

export async function contractorSettingsRoute({
  method,
  body,
  user,
  token,
  namespace,
  state,
  accounts,
  db,
  google,
  send,
  publish,
}: {
  method: "GET" | "POST";
  body?: unknown;
  user: AuthUser | null;
  token: string;
  namespace: string;
  state: DemoState;
  accounts: Accounts;
  db: Database;
  google: GoogleBusiness;
  send: (status: number, data: unknown) => void;
  publish: (next: DemoState) => void;
}) {
  if (user?.role !== "contractor" || !user.professionalId) {
    send(user ? 403 : 401, { error: "Acceso de contratista requerido." });
    return;
  }
  const person = state.professionals.find(
    (item) => item.id === user.professionalId,
  );
  if (!person) {
    send(404, { error: "Ficha no disponible." });
    return;
  }
  const security = () => accounts.contractorSecurity(namespace, user.id, token);
  if (method === "GET") {
    const profile = person.publicProfile ?? emptyProfileDetails;
    send(200, {
      preferences: user.contractorPreferences ?? defaultContractorPreferences,
      company: allows(user, "profile")
        ? {
            name: person.name,
            email: profile.email,
            phone: profile.phone,
            photoId: profile.photoId,
            coverage: person.coverage,
            legalName: person.company?.legalName ?? "",
            fiscalAddress: person.company?.fiscalAddress ?? "",
            billingEmail: person.company?.billingEmail ?? "",
          }
        : undefined,
      canEditCompany: Boolean(
        user.emailVerified && allows(user, "profile", true),
      ),
      integrations: {
        stripe: allows(user, "billing") && checkoutEnabled(person.id),
        externalPayment:
          allows(user, "billing") &&
          isPublicWebUrl(person.socialLinks?.website ?? ""),
        smtp: Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM),
        google: user.team
          ? null
          : await google.hasActiveProfile(namespace, user.id),
        whatsapp: Boolean(person.socialLinks?.whatsapp),
      },
      security: await security(),
    });
    return;
  }
  const parsed = commands.safeParse(body);
  if (!parsed.success) {
    send(400, {
      error:
        "Revisa los datos. La contraseña nueva debe tener al menos ocho caracteres, una letra y un número.",
    });
    return;
  }
  const input = parsed.data;
  try {
    if (input.action === "save") {
      if (!allows(user, input.preferences.startPage)) {
        send(403, {
          error: "Elige una página de inicio disponible para tu rol.",
        });
        return;
      }
      if (
        input.company &&
        (!user.emailVerified || !allows(user, "profile", true))
      ) {
        send(403, { error: "Tu cuenta no puede editar los datos de empresa." });
        return;
      }
      if (!input.company) {
        await accounts.saveContractorPreferences(
          namespace,
          user.id,
          input.preferences,
        );
      } else {
        const {
          legalName,
          fiscalAddress,
          billingEmail,
          name,
          email,
          phone,
          coverage,
          photoId,
        } = input.company;
        if (
          photoId &&
          !person.portfolio.some((photo) => photo.id === photoId)
        ) {
          send(400, { error: "Selecciona una imagen de tu galería." });
          return;
        }
        const next = {
          ...state,
          professionals: state.professionals.map((item) =>
            item.id === person.id
              ? {
                  ...item,
                  name,
                  coverage: [...new Set(coverage)],
                  coverageCityIds: item.coverageCityIds?.filter((id) =>
                    coverage.includes(serviceCity(id)?.name ?? "")),
                  company: { legalName, fiscalAddress, billingEmail },
                  publicProfile: {
                    ...(item.publicProfile ?? emptyProfileDetails),
                    email,
                    phone,
                    photoId,
                  },
                }
              : item,
          ),
        };
        await accounts.saveContractorPreferences(
          namespace,
          user.id,
          input.preferences,
          (save) => db.saveState(namespace, next, save),
        );
        publish(next);
      }
      send(200, { ok: true });
    } else if (input.action === "revoke") {
      send(200, await accounts.contractorSecurity(namespace, user.id, token, true));
      publish(state);
    } else if (input.action === "password") {
      const result = await accounts.changeContractorPassword(
        namespace,
        user.id,
        token,
        input.password,
        input.next,
        input.code ?? "",
      );
      publish(state);
      send(200, result);
    } else if (input.action === "begin-mfa") {
      send(200, accounts.beginMfa(namespace, user.id, token, input.password));
    } else if (input.action === "enable-mfa") {
      const result = await accounts.enableMfa(
        namespace,
        user.id,
        token,
        input.code,
      );
      publish(state);
      send(200, result);
    } else {
      const result = await accounts.disableMfa(
        namespace,
        user.id,
        token,
        input.password,
        input.code,
      );
      publish(state);
      send(200, result);
    }
  } catch (cause) {
    send(409, { error: (cause as Error).message });
  }
}
