import { z } from "zod";
import type { EvidenceState, Localized, Professional } from "./types";

export const credentialKinds = ["license", "insurance", "permit"] as const;
export const credentialDecisionKinds = [
  "approve",
  "reject",
  "correction",
] as const;
export type CredentialDecision = (typeof credentialDecisionKinds)[number];
export const credentialReview = z.object({
  decision: z.enum(credentialDecisionKinds),
  at: z.iso.datetime(),
});
export const defaultCredentialAlertDays = 30;
export const credentialAlertWindow = z.number().int().min(1).max(90);
export type CredentialReviewRecord = {
  id: string;
  professionalId: string;
  professional: string;
  credentialId: string;
  title: string;
  reference: string;
  revision?: string;
  decision: CredentialDecision;
  note: string;
  at: string;
  reviewer: string;
};
export const credentialFields = z.object({
  kind: z.enum(credentialKinds),
  issuer: z.string().trim().min(2).max(120),
  issuedOn: z.iso.date(),
  expiresOn: z.iso.date(),
});
export const credentialDetails = credentialFields.extend({
  fileId: z.uuid(),
  revision: z.iso.datetime(),
});
export type CredentialDetails = z.infer<typeof credentialDetails>;
export type Credential = Professional["credentials"][number];
export type PublicCredentialPreview = {
  id: string;
  name: Localized;
  status: EvidenceState;
  kind?: CredentialDetails["kind"];
  validity?: ReturnType<typeof credentialValidity>["status"];
  sample: boolean;
};

export function credentialDate() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/New_York",
  }).format(new Date());
}

export function credentialValidity(
  document: Credential,
  today: string,
  horizon = defaultCredentialAlertDays,
) {
  if (!document.details) return { status: "unknown" as const, days: undefined };
  const days =
    (Date.parse(document.details.expiresOn) - Date.parse(today)) / 86_400_000;
  const status: "expired" | "upcoming" | "expiring" | "current" =
    days < 0
      ? "expired"
      : document.details.issuedOn > today
        ? "upcoming"
        : days <= horizon
          ? "expiring"
          : "current";
  return { status, days };
}

export function credentialAlerts(
  documents: Credential[],
  today: string,
  horizon = defaultCredentialAlertDays,
) {
  return documents
    .filter((document) => {
      const { status } = credentialValidity(document, today, horizon);
      return status === "expiring" || status === "expired";
    })
    .sort((a, b) => a.details!.expiresOn.localeCompare(b.details!.expiresOn));
}

export function credentialDecisionLabel(
  decision: CredentialDecision,
  language: "es" | "en",
) {
  return {
    approve: { es: "Documento aprobado", en: "Document approved" },
    reject: { es: "Documento rechazado", en: "Document rejected" },
    correction: { es: "Corrección solicitada", en: "Correction requested" },
  }[decision][language];
}

export function credentialIsVerified(document: Credential, today: string) {
  if (document.status !== "verified") return false;
  const { status } = credentialValidity(document, today);
  return status !== "expired" && status !== "upcoming";
}

export function contractorVerification(documents: Credential[], today: string) {
  const pendingDocs = documents.filter(
    (document) => document.status === "pending",
  ).length;
  const verifiedDocs = documents.filter((document) =>
    credentialIsVerified(document, today),
  ).length;
  return {
    pendingDocs,
    verifiedDocs,
    verification:
      pendingDocs > 0 ? "reviewing" : verifiedDocs > 0 ? "verified" : "pending",
  } as const;
}
