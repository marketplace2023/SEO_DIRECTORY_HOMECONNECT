import type { SocialLinks } from "./social-links";
import type { BudgetLine, Estimating } from "./estimating";

export type Language = "es" | "en";
export type Localized = { es: string; en: string };
export type Role =
  | "visitor"
  | "owner"
  | "contractor"
  | "supplier"
  | "business"
  | "ally"
  | "admin";
export type EvidenceState = "declared" | "pending" | "verified" | "rejected";
export type PublicationState = "published" | "draft";
export type CatalogVisibility = {
  status?: "active" | "inactive" | "hidden";
  sortOrder?: number;
  counties?: string[];
  createdAt?: string;
};
export type Category = CatalogVisibility & {
  id: string;
  name: Localized;
  reference: number;
  description: Localized;
  excluded: Localized;
  illustration: string;
  image: string;
  included: Localized[];
  concept?: Localized;
  when?: Localized;
};
export type Subcategory = CatalogVisibility & {
  id: string;
  categoryId: string;
  name: Localized;
  image: string;
  concept?: Localized;
  when?: Localized;
};
export type Service = CatalogVisibility & {
  id: string;
  categoryId: string;
  subcategoryId: string;
  name: Localized;
  additionalSubcategoryIds?: string[];
  scope?: Localized;
  requirements?: Localized;
  completion?: Localized;
  separate?: Localized;
  mode:
    | "installation"
    | "repair"
    | "maintenance"
    | "assessment"
    | "design"
    | "cleaning";
};
export type Professional = {
  id: string;
  fur: string;
  name: string;
  address?: string;
  phone?: string;
  postalCode?: string;
  serviceAreaBusiness?: boolean;
  categoryId: string;
  secondaryCategoryIds?: string[];
  subcategoryIds?: string[];
  serviceIds: string[];
  city: string;
  region: string;
  country: string;
  coverage: string[];
  coverageCityIds?: string[];
  location?: {
    latitude: number;
    longitude: number;
    precision: "city" | "public";
  } | null;
  years: number;
  rating: number;
  img: string;
  bio: Localized;
  publicProfile?: import("./public-profile").PublicProfileDetails;
  company?: import("./contractor-settings").PrivateCompany;
  suspension?: import("./admin-operations").Suspension;
  socialLinks?: SocialLinks;
  vip?: boolean;
  vipWindows?: { start: string; end: string }[];
  vipRequested?: boolean;
  publication: PublicationState;
  verifiedBadgeKinds?: import("./credentials").VerificationBadgeKind[];
  credentials: {
    id: string;
    name: Localized;
    status: EvidenceState;
    reference: string;
    note: string;
    details?: import("./credentials").CredentialDetails;
    review?: { decision: import("./credentials").CredentialDecision; at: string };
  }[];
  portfolio: {
    id: string;
    title: Localized;
    image: string;
    kind?: "work" | "photo";
  }[];
};
export type QuoteRequest = {
  id: string;
  ownerId: string;
  guestContact?: { name: string; email: string; phone?: string };
  title: string;
  categoryId: string;
  serviceId: string;
  professionalId?: string;
  location: string;
  assignedArea?: string;
  description: string;
  budget: number | null;
  date: string;
  createdAt: string;
  publicAt?: string;
  origin?: import("./lead-distribution").LeadOrigin;
  lead?: import("./lead-distribution").LeadMetadata;
  status: "open" | "awarded" | "cancelled";
};
export type Proposal = {
  id: string;
  requestId: string;
  contractorEstimateId?: string;
  professionalId: string;
  amount: number;
  currency: "USD";
  days: number;
  description: string;
  lines?: BudgetLine[];
  createdAt: string;
  ownerReview?: { decision: "changes" | "reject"; note: string };
  status: "submitted" | "accepted" | "declined";
};
export type Project = {
  id: string;
  requestId: string;
  proposalId: string;
  title: string;
  professionalId: string;
  amount: number;
  status: "active" | "completed";
  createdAt?: string;
  milestones: { id: string; title: Localized; done: boolean; due?: string }[];
  plan?: import("./project-tracking").ProjectPlan;
  updates?: import("./project-tracking").ProjectUpdate[];
};
export type Message = {
  readBy?: string[];
  ownerName?: string;
  id: string;
  professionalId: string;
  ownerId?: string;
  sender: "owner" | "contractor";
  text: string;
  reviewProjectId?: string;
  billing?: { projectId: string; invoiceId: string };
  createdAt: string;
};
export type Material = {
  id: string;
  name: string;
  unit: string;
  stock: number;
  price: number;
};
export type TeamMember = { id: string; name: string; specialty: string };
export type AuditEvent = {
  id: string;
  at: string;
  actor: Role;
  actorId?: string;
  action: string;
  entityId: string;
};
export type DemoState = {
  version: 1;
  seedRevision?: number;
  credentialAlertDays?: number;
  territory?: import("./coverage-network").Territory;
  estimating?: Estimating;
  professionals: Professional[];
  requests: QuoteRequest[];
  proposals: Proposal[];
  projects: Project[];
  favorites: string[];
  favoritesByOwner?: Record<string, string[]>;
  messages: Message[];
  materials: Material[];
  team: TeamMember[];
  audit: AuditEvent[];
};
export const roleNames: Record<Role, Localized> = {
  visitor: { es: "Visitante", en: "Visitor" },
  owner: { es: "Consumidor / propietario", en: "Consumer / homeowner" },
  contractor: { es: "Contratista", en: "Contractor" },
  supplier: { es: "Proveedor", en: "Supplier" },
  business: { es: "Empresa", en: "Business" },
  ally: { es: "Institución / aliado", en: "Institution / partner" },
  admin: { es: "Administración", en: "Administration" },
};
export const evidenceNames: Record<EvidenceState, Localized> = {
  declared: { es: "Declarado", en: "Declared" },
  pending: { es: "En revisión", en: "In review" },
  verified: { es: "Verificado · demo", en: "Verified · demo" },
  rejected: { es: "Requiere cambios", en: "Changes needed" },
};
export const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
export const money = (value: number, lang: Language, fractionDigits?: number) =>
  new Intl.NumberFormat(lang === "es" ? "es-VE" : "en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: fractionDigits ?? 0,
    maximumFractionDigits: fractionDigits ?? 2,
  }).format(value);
