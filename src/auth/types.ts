export type AccountRole = "owner" | "contractor" | "admin" | "seo";
export type OwnerSettings = { phone?: string; area?: string; language?: "es" | "en"; timeZone?: string; notices?: { message: boolean; proposal: boolean } };
export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: AccountRole;
  professionalId?: string;
  seoAccess?: {
    professionalIds: string[];
    manageDirectories: boolean;
    exportReports: boolean;
  };
  demo: boolean;
  emailVerified?: boolean;
  settings?: OwnerSettings;
};
export type AuthSession = { token: string; user: AuthUser };
export type RegisterInput = {
  name: string;
  email: string;
  password: string;
  role: "owner" | "contractor";
  registrationCounty?: string;
  categoryId?: string;
  city?: string;
};
