import type { DemoState, Professional } from "../../src/domain/types";
import type { AuthUser } from "../../src/auth/types";
import { allowedRequests } from "../../src/domain/store";
import { isMarketplaceProfessional } from "../../src/domain/us-area";
import { hasVipAccess, suspendedNow } from "../../src/domain/admin-operations";
import { credentialDate, credentialIsVerified, verifiedBadgeKinds } from "../../src/domain/credentials";
import { allows } from "../../src/domain/contractor-team";
import { may } from "./contractor-access";
import { platformAllows } from "../../src/domain/platform-roles";
export function visibleState(
  state: DemoState,
  user: AuthUser | null,
  ownerName?: (id: string) => string | undefined,
): DemoState {
  if (user?.role === "admin") {
    if (!user.platformAccess) return structuredClone(state);
    const access = user.platformAccess;
    const verify = platformAllows(access, "verifications");
    const profiles = platformAllows(access, "profiles");
    const leads = platformAllows(access, "leads");
    const directory = profiles || verify || leads ||
      (["coverage", "catalog", "plans", "saas", "advertising", "reviews", "seo", "local-seo"] as const).some((module) => platformAllows(access, module));
    return {
      version: state.version,
      seedRevision: state.seedRevision,
      credentialAlertDays: verify ? state.credentialAlertDays : undefined,
      territory: state.territory,
      professionals: directory ? state.professionals.map((person) => ({
        ...person,
        company: undefined,
        address: profiles ? person.address : undefined,
        phone: profiles ? person.phone : undefined,
        postalCode: profiles ? person.postalCode : undefined,
        suspension: profiles ? person.suspension : undefined,
        publication: leads && !profiles && suspendedNow(person.suspension) ? "draft" : person.publication,
        credentials: verify ? person.credentials : profiles ? person.credentials.map((document) => ({
          id: document.id, name: document.name, status: credentialIsVerified(document, credentialDate()) ? "verified" as const :
            document.status === "pending" ? "pending" as const : "declared" as const,
          reference: "", note: "",
        })) : [],
      })) : [],
      requests: leads ? state.requests.map(({ guestContact: _guest, ...request }) => request) : [],
      proposals: leads ? state.proposals.map(({ lines: _lines, ...proposal }) => proposal) : [],
      projects: leads ? state.projects.map(({ updates: _updates, ...project }) => project) : [],
      favorites: [], messages: [], materials: [], team: [], audit: [],
    };
  }
  const professionalId = user?.professionalId;
  const commercial = may(user, ["leads", "crm", "requests", "proposals"]);
  const linked = may(user, ["projects", "agenda", "clients", "valuations", "billing"]);
  const assigned = state.proposals.filter((proposal) => proposal.professionalId === professionalId && (commercial || (linked && proposal.status === "accepted")));
  const opportunities = commercial && professionalId ? new Set(allowedRequests(state, professionalId).map((row) => row.id)) : new Set();
  const requests =
    user?.role === "owner"
      ? state.requests.filter((r) => r.ownerId === user.id)
      : user?.role === "contractor"
        ? state.requests.filter(
            (r) =>
              opportunities.has(r.id) || assigned.some((p) => p.requestId === r.id),
          ).map((request) => user.team && !may(user, ["leads", "crm", "requests", "clients"]) ? { ...request, guestContact: undefined } : request)
        : [];
  const visibleRequests = requests.map(({ lead: _lead, ...request }) => request);
  const proposals =
    user?.role === "owner"
      ? state.proposals.filter((p) =>
          requests.some((r) => r.id === p.requestId),
        )
      : user?.role === "contractor"
        ? assigned.map((proposal) => allows(user, "proposals") ? proposal : { ...proposal, lines: undefined })
        : [];
  const projects = state.projects.filter((p) =>
    proposals.some((q) => q.id === p.proposalId),
  ).filter(() => !user?.team || linked || allows(user, "crm"));
  const ownedFavorites =
    user?.role === "owner"
      ? user.id === "demo-owner"
        ? state.favorites
        : state.favoritesByOwner?.[user.id] || []
      : [];
  const messages = state.messages.filter((m) =>
    user?.role === "owner"
      ? (m.ownerId || "demo-owner") === user.id
      : user?.role === "contractor"
        ? m.professionalId === professionalId && (allows(user, "crm") || (allows(user, "billing") && !!m.billing))
        : false,
  );
  const required = new Set([
    ...ownedFavorites,
    ...proposals.map((p) => p.professionalId),
    ...requests.map((r) => r.professionalId).filter(Boolean),
    ...messages.map((message) => message.professionalId),
  ]);
  const today = credentialDate();
  const professionals = state.professionals
    .filter(
      (p) =>
        (p.publication === "published" && isMarketplaceProfessional(p)) ||
        p.id === professionalId ||
        required.has(p.id),
    )
    .map((p) =>
      p.id === professionalId
        ? {
            ...structuredClone(p),
            verifiedBadgeKinds: verifiedBadgeKinds(p.credentials, today),
            company: undefined,
            suspension: undefined,
            credentials: allows(user, "credentials") ? structuredClone(p.credentials) :
              p.credentials.filter((c) => credentialIsVerified(c, today)).map(({ id, name, status }) => ({ id, name, status, reference: "", note: "" })),
          }
        : ({
            ...p,
            publication: suspendedNow(p.suspension) ? "draft" : p.publication,
            vip: hasVipAccess(p),
            vipWindows: undefined,
            company: undefined,
            suspension: undefined,
            vipRequested: undefined,
            verifiedBadgeKinds: verifiedBadgeKinds(p.credentials, today),
            address: p.serviceAreaBusiness ? undefined : p.address,
            phone: undefined,
            postalCode: p.serviceAreaBusiness ? undefined : p.postalCode,
            credentials: p.credentials
              .filter((c) => !c.details || credentialIsVerified(c, today))
              .map(({ id, name, status }) => ({ id, name, status, reference: "", note: "" })),
          } as Professional),
    );
  const favorites =
    user?.role === "owner"
      ? user.id === "demo-owner"
        ? state.favorites
        : state.favoritesByOwner?.[user.id] || []
      : [];
  return {
    ...state,
    professionals,
    requests: visibleRequests,
    proposals,
    projects:
      user?.role === "owner" || (user?.team && !may(user, ["projects", "valuations"]))
        ? projects.map((project) => ({
            ...project,
            updates: project.updates?.map((update) => ({
              ...update,
              costCents: 0,
            })),
          }))
        : projects,
    estimating:
      user?.role === "contractor" && state.estimating && allows(user, "proposals")
        ? {
            parts: state.estimating.parts.filter(
              (row) => row.professionalId === professionalId,
            ),
            measurements: state.estimating.measurements.filter(
              (row) =>
                row.professionalId === professionalId &&
                requests.some((request) => request.id === row.requestId),
            ),
            valuations: state.estimating.valuations.filter((row) =>
              proposals.some((proposal) => proposal.id === row.proposalId),
            ),
          }
        : undefined,
    messages: messages.map((m) => ({
      ...m,
      readBy: m.readBy?.filter((id) => id === user?.id),
      ...(user?.role === "contractor" && ownerName
        ? (!allows(user, "crm") ? { text: "" } : { ownerName: ownerName(m.ownerId || "demo-owner") })
        : {}),
    })),
    favorites,
    favoritesByOwner:
      user?.role === "owner" && user.id !== "demo-owner"
        ? { [user.id]: favorites }
        : {},
    materials: [],
    team: [],
    audit: [],
  };
}
