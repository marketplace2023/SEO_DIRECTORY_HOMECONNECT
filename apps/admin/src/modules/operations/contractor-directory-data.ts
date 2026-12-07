import { categories, services } from "@/data/catalog";
import { usCounties } from "@/data/us-areas";
import {
  suspendedNow,
  type AdminSnapshot,
  type ManagedAccount,
} from "@/domain/admin-operations";
import { contractorVerification, credentialDate } from "@/domain/credentials";
import { matchesUsArea } from "@/domain/us-area";
import type { DemoState, Professional } from "@/domain/types";

export function contractorDirectory(state: DemoState, data?: AdminSnapshot) {
  const day = credentialDate();
  const accounts = (data?.accounts ?? []).filter(
    (account) => account.role === "contractor" && !account.team,
  );
  const byProfile = new Map(
    accounts.map((account) => [account.professionalId, account]),
  );
  const profiles = new Set(state.professionals.map((person) => person.id));
  const reviews = new Map<string, { count: number; score: number }>();
  for (const review of data?.ownerReviews ?? []) {
    if (review.status !== "published") continue;
    const totals = reviews.get(review.professionalId) ?? { count: 0, score: 0 };
    totals.count++;
    totals.score += review.rating;
    reviews.set(review.professionalId, totals);
  }
  const reports = new Map<string, number>();
  for (const report of data?.reports ?? []) {
    if (report.status !== "resolved")
      reports.set(
        report.professionalId,
        (reports.get(report.professionalId) ?? 0) + 1,
      );
  }
  const leads = new Map<string, Set<string>>();
  function addLead(person: string, request: string) {
    const entries = leads.get(person) ?? new Set<string>();
    entries.add(request);
    leads.set(person, entries);
  }
  const valid = new Set<string>();
  for (const request of state.requests) {
    if (request.status === "cancelled") continue;
    valid.add(request.id);
    if (request.professionalId) addLead(request.professionalId, request.id);
  }
  for (const proposal of state.proposals) {
    if (valid.has(proposal.requestId))
      addLead(proposal.professionalId, proposal.requestId);
  }
  const projects = new Map<string, Set<string>>();
  for (const project of state.projects) {
    if (!valid.has(project.requestId)) continue;
    addLead(project.professionalId, project.requestId);
    const ids = projects.get(project.professionalId) ?? new Set<string>();
    ids.add(project.requestId);
    projects.set(project.professionalId, ids);
  }
  const plans = new Map(data?.plans.map((plan) => [plan.id, plan]));
  const currentPlans = new Map(
    data?.subscriptions
      .filter((sub) => !sub.cancelledAt && !sub.suspendedAt && sub.start <= day && sub.end >= day)
      .map((sub) => [sub.professionalId, plans.get(sub.planId)]),
  );
  const specialties = new Map(
    categories.map((category) => [category.id, category.name.es]),
  );
  const serviceNames = new Map(
    services.map((service) => [service.id, service.name.es]),
  );
  return [
    ...state.professionals.map((person) => ({
      person,
      account: byProfile.get(person.id),
    })),
    ...accounts
      .filter(
        (account) =>
          !account.professionalId || !profiles.has(account.professionalId),
      )
      .map((account) => ({ person: undefined, account })),
  ].map(
    ({
      person,
      account,
    }: {
      person?: Professional;
      account?: ManagedAccount;
    }) => {
      const id = person?.id ?? account!.id;
      const suspension = suspendedNow(account?.suspension)
        ? account?.suspension
        : suspendedNow(person?.suspension)
          ? person?.suspension
          : undefined;
      const { verification, pendingDocs, verifiedDocs } =
        contractorVerification(person?.credentials ?? [], day);
      const status = suspension ? ("suspended" as const) : verification;
      const counties = usCounties.filter(
        ([county]) =>
          account?.county === county ||
          Boolean(
            person && matchesUsArea(person, { state: "GA", county, city: "" }),
          ),
      );
      return {
        id,
        person,
        account,
        suspension,
        status,
        verification,
        verifiedDocs,
        pendingDocs,
        counties,
        name: person?.name ?? account!.name,
        category: specialties.get(person?.categoryId ?? "") ?? "—",
        services:
          person?.serviceIds
            .map((service) => serviceNames.get(service))
            .filter(Boolean) ?? [],
        location:
          [person?.city, person?.region].filter(Boolean).join(", ") ||
          counties[0]?.[1] ||
          "—",
        plan: currentPlans.get(id),
        review: reviews.get(id) ?? { count: 0, score: 0 },
        openReports: reports.get(id) ?? 0,
        leads: leads.get(id)?.size ?? 0,
        projects: projects.get(id)?.size ?? 0,
      };
    },
  );
}

export type ContractorRow = ReturnType<typeof contractorDirectory>[number];
