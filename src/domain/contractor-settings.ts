import { z } from "zod";
import { profileDetails } from "./public-profile";
import { teamModules } from "./contractor-team";

export const contractorNoticeKeys = [
  "leads",
  "visits",
  "projects",
  "billing",
  "credentials",
  "messages",
] as const;
export const contractorPreferences = z.object({
  language: z.enum(["es", "en"]),
  theme: z.enum(["light", "dark", "system"]),
  timeZone: z
    .string()
    .min(1)
    .max(90)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }),
  startPage: z.enum(teamModules),
  reminders: z.boolean(),
  inApp: z.boolean(),
  notices: z.record(z.enum(contractorNoticeKeys), z.boolean()),
});
export type ContractorPreferences = z.infer<typeof contractorPreferences>;
export const defaultContractorPreferences: ContractorPreferences = {
  language: "es",
  theme: "light",
  timeZone: "America/New_York",
  startPage: "overview",
  reminders: true,
  inApp: true,
  notices: {
    leads: true,
    visits: true,
    projects: true,
    billing: true,
    credentials: true,
    messages: true,
  },
};
export const privateCompany = z.object({
  legalName: z.string().trim().max(160),
  fiscalAddress: z.string().trim().max(240),
  billingEmail: profileDetails.shape.email,
});
export type PrivateCompany = z.infer<typeof privateCompany>;
export const companyInput = privateCompany.extend({
  name: z.string().trim().min(2).max(120),
  email: profileDetails.shape.email,
  phone: profileDetails.shape.phone,
  photoId: profileDetails.shape.photoId,
  coverage: z.array(z.string().trim().min(1).max(100)).min(1).max(40),
});
export type CompanySettings = z.infer<typeof companyInput>;
export type ContractorIntegrations = {
  stripe: boolean;
  externalPayment: boolean;
  smtp: boolean;
  google: boolean | null;
  whatsapp: boolean;
};

export function panelClock(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const field = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return new Date(
    field("year"),
    field("month") - 1,
    field("day"),
    field("hour"),
    field("minute"),
    field("second"),
  );
}
