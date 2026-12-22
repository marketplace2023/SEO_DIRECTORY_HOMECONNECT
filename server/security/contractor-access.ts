import type { AuthUser } from "../../src/auth/types";
import { allows, type TeamModule } from "../../src/domain/contractor-team";

export const leadReaders: TeamModule[] = [
  "leads",
  "crm",
  "agenda",
  "requests",
  "proposals",
  "projects",
  "clients",
  "valuations",
  "billing",
];
export const estimateReaders: TeamModule[] = [
  "proposals",
  "apu",
  "catalog",
  "projects",
  "valuations",
  "billing",
  "clients",
];
export const may = (
  user: AuthUser | null,
  modules: TeamModule[],
  write = false,
) => modules.some((module) => allows(user, module, write));
const commands: Record<string, TeamModule> = {
  proposal: "proposals",
  part: "catalog",
  measurement: "proposals",
  budget: "proposals",
  valuation: "valuations",
  milestone: "projects",
  projectPlan: "projects",
  projectUpdate: "valuations",
  projectDeliverable: "projects",
  message: "crm",
  reviewInvite: "reviews",
  invoiceNotice: "billing",
  credential: "credentials",
  profile: "profile",
};
const estimateActions: Record<string, TeamModule[]> = {
  item: ["apu", "catalog", "proposals"],
  "remove-item": ["catalog"],
  "apu-resource": ["apu"],
  "remove-apu-resource": ["apu"],
  "import-items": ["catalog"],
  estimate: ["proposals"],
  duplicate: ["proposals"],
  measurement: ["proposals"],
  "measurement-remove": ["proposals"],
  close: ["proposals"],
  reopen: ["proposals"],
  agreement: ["proposals"],
  send: ["proposals"],
  valuation: ["valuations"],
  "valuation-remove": ["valuations"],
  "valuation-submit": ["valuations"],
  retention: ["valuations"],
  change: ["valuations"],
  invoice: ["billing"],
  "mark-invoice-sent": ["billing"],
  "release-retention": ["billing"],
  payment: ["billing"],
};
const leadActions: Record<string, TeamModule[]> = {
  stage: ["leads", "crm", "requests"],
  note: ["leads", "crm", "requests"],
  contact: ["crm", "clients"],
  "contact-note": ["crm", "clients"],
  visit: ["leads", "crm", "agenda", "requests"],
  "visit-status": ["crm", "agenda"],
  "cancel-visit": ["crm", "agenda"],
  activity: ["crm", "agenda", "clients", "projects"],
  "activity-status": ["crm", "agenda", "clients", "projects"],
};
const publicReads = new Set([
  "/health",
  "/api/catalog",
  "/api/reviews",
  "/api/public/county-registrations",
]);
const personal = new Set([
  "/api/auth/contractor-settings",
  "/api/auth/me",
  "/api/auth/logout",
  "/api/auth/portal-handoff",
  "/api/auth/contractor-handoff",
  "/api/auth/close",
]);

/** Shared data endpoints authorize at the operation and record level as well. */
export function teamCanRequest(
  user: AuthUser | null,
  path: string,
  method: string,
  body?: unknown,
) {
  if (!user?.team) return true;
  const write = method === "POST";
  const data =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const action = typeof data.action === "string" ? data.action : "";
  const type = typeof data.type === "string" ? data.type : "";
  if (
    personal.has(path) ||
    (!write && publicReads.has(path)) ||
    path.startsWith("/api/public/")
  )
    return true;
  if (
    [
      "/api/demo/bootstrap",
      "/api/demo/events",
      "/api/demo/stream-ticket",
    ].includes(path)
  )
    return true;
  if (path === "/api/contractor/team")
    return allows(user, "permissions", write);
  if (path === "/api/contractor/leads")
    return may(
      user,
      write
        ? Object.hasOwn(leadActions, action)
          ? leadActions[action]
          : []
        : leadReaders,
      write,
    );
  if (path === "/api/contractor/estimates")
    return may(
      user,
      write
        ? Object.hasOwn(estimateActions, action)
          ? estimateActions[action]
          : []
        : estimateReaders,
      write,
    );
    if (path === "/api/demo/commands" && type === "projectUpdate")
        return may(user, ["projects", "valuations"], true);
    if (path === "/api/demo/commands" && type === "readMessages")
      return allows(user, "crm");
    if (path === "/api/demo/commands" && type === "favorite") return true;
    if (path === "/api/demo/commands")
    return Object.hasOwn(commands, type) && allows(user, commands[type], true);
  if (path === "/api/files/credentials")
    return allows(user, "credentials", true);
  if (
    path === "/api/files" ||
    path === "/api/files/manage" ||
    (!write && path.startsWith("/media/"))
  )
    return true;
  if (path === "/api/reviews/manage" || path === "/api/reviews/reply")
    return allows(user, "reviews", write);
  if (path === "/api/reviews/report") return write && allows(user, "reviews");
  if (path.startsWith("/api/local-seo/"))
    return (
      allows(user, "local-seo", write) ||
      (!write &&
        ["/api/local-seo/analytics", "/api/local-seo/workspace"].includes(
          path,
        ) &&
        may(user, ["profile", "reviews"]))
    );
  if (path === "/api/google/notice" && !write) return true;
  if (path === "/api/support" || path === "/api/support/feedback") return true;
  return !path.startsWith("/api/") && !write;
}
