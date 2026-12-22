import type { AuthUser } from "../../src/auth/types";
import {
  platformAllows,
  type PlatformModule,
} from "../../src/domain/platform-roles";
import type { ManagedAccount } from "../../src/domain/admin-operations";

const readable: Record<string, PlatformModule> = {
  "/api/admin/crm": "crm",
  "/api/admin/credentials": "verifications",
  "/api/admin/county-registrations": "coverage",
  "/api/integrations/status": "integrations",
  "/api/integrations/registry": "integrations",
  "/api/seo/config": "seo",
  "/api/seo/directory-dashboard": "seo",
  "/api/seo/content": "seo",
  "/api/local-seo/profiles": "local-seo",
  "/api/local-seo/workspace": "local-seo",
  "/api/local-seo/analytics": "local-seo",
  "/api/reviews": "reviews",
  "/api/support": "support",
  "/api/support/admin": "support",
  "/api/files": "verifications",
};
const writable: Record<string, PlatformModule> = {
  "/api/admin/crm": "crm",
  "/api/integrations/registry": "integrations",
  "/api/admin/credentials": "verifications",
  "/api/catalog": "catalog",
  "/api/seo/page": "seo",
  "/api/seo/contact": "seo",
  "/api/seo/directory": "seo",
  "/api/seo/content": "seo",
  "/api/seo/backlink": "seo",
  "/api/reviews/moderate": "reviews",
  "/api/support/update": "support",
  "/api/support/create": "support",
  "/api/support/triage": "support",
  "/api/support/policy": "support",
};
const localSeoActions = new Set([
  "profile",
  "audit",
  "task",
  "citation",
  "competitor",
  "campaign",
  "run",
  "plan",
  "remove",
  "directory",
  "keyword-preview",
  "keywords",
  "keyword",
  "keyword-remove",
  "serp-lookup",
  "serp-scan",
  "master",
  "settings",
  "content",
  "content-remove",
  "listing",
]);
const sharedRead = new Set([
  "/health",
  "/api/auth/me",
  "/api/catalog",
  "/api/demo/events",
  "/api/public/marketplace",
  "/api/public/profile-trust",
  "/api/public/review-activity",
  "/api/public/county-registrations",
  "/api/admin/operations",
]);
const sharedWrite = new Set([
  "/api/auth/logout",
  "/api/auth/close",
  "/api/demo/bootstrap",
  "/api/demo/stream-ticket",
  "/api/admin/operations",
]);

export function platformRequestAllowed(
  user: AuthUser | null,
  path: string,
  method: "GET" | "POST",
  raw?: unknown,
) {
  if (!user?.platformAccess) return true;
  if (
    (method === "GET" ? sharedRead : sharedWrite).has(path) ||
    (method === "GET" && path.startsWith("/media/"))
  )
    return true;
  let module = (method === "GET" ? readable : writable)[path];
  if (method === "POST" && path === "/api/demo/commands") {
    const body = raw as { type?: string; actor?: string } | undefined;
    if (body?.actor !== "admin") return false;
    if (body.type === "review") module = "verifications";
    if (body.type === "vip" || body.type === "publication") module = "profiles";
  }
  if (
    method === "POST" &&
    path.startsWith("/api/local-seo/") &&
    localSeoActions.has(path.slice("/api/local-seo/".length))
  )
    module = "local-seo";
  return Boolean(
    module && platformAllows(user.platformAccess, module, method === "POST"),
  );
}

export function platformOperationAllowed(
  user: AuthUser,
  action: { action: string; id?: string; role?: string },
  accounts: () => ManagedAccount[],
) {
  if (!user.platformAccess) return true;
  let module: PlatformModule | undefined;
  switch (action.action) {
    case "invite":
      module = action.role === "owner" ? "users" : "profiles";
      break;
    case "invitation-link":
    case "resend":
    case "suspend":
    case "resume":
    case "edit-account": {
      const account = accounts().find((item) => item.id === action.id);
      if (account) module = account.role === "owner" ? "users" : "profiles";
      break;
    }
    case "edit-contractor-profile":
      module = "profiles";
      break;
    case "assign-lead":
    case "auto-assign-lead":
    case "qualify-lead":
    case "lead-rules":
      module = "leads";
      break;
    case "plan":
    case "delete-plan":
    case "subscription":
    case "end-subscription":
    case "set-subscription-status":
      module = "plans";
      break;
    case "payment":
    case "saas-policy":
    case "saas-issue":
    case "saas-issue-subscriptions":
    case "saas-credit":
      module = "saas";
      break;
    case "ad":
    case "ad-status":
    case "ad-measurement":
      module = "advertising";
      break;
    case "zip":
    case "zip-import":
    case "coverage-zone":
    case "coverage-city":
    case "coverage-zone-delete":
    case "coverage-assign":
      module = "coverage";
      break;
    case "resolve-report":
    case "triage-report":
    case "create-report":
      module = "reviews";
      break;
  }
  return Boolean(module && platformAllows(user.platformAccess, module, true));
}
