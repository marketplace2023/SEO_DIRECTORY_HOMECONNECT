import type { ContractorLeads, CrmContact } from "@/domain/contractor-leads";
import type { Estimate } from "@/domain/contractor-estimates";
import {
  normalize,
  type DemoState,
  type Message,
  type Project,
  type Proposal,
  type QuoteRequest,
} from "@/domain/types";

export type ClientActivity = {
  id: string;
  kind: "note" | "message" | "quote" | "activity" | "project";
  at: string;
  text: string;
  href?: string;
};

export const contractorPath = "#/workspace/contractor";
export const clientUrl = (page: string, params: Record<string, string>) =>
  contractorPath + "/" + page + "?" + new URLSearchParams(params);

type PortfolioEntry = {
  id: string;
  ownerId?: string;
  contact?: CrmContact;
  requests: QuoteRequest[];
  projects: Project[];
  quotes: Proposal[];
  estimates: Estimate[];
  messages: Message[];
};

export function clientPortfolio(
  state: DemoState,
  professionalId: string,
  data: ContractorLeads,
  estimates: Estimate[],
) {
  const clients = new Map<string, PortfolioEntry>();
  const quotes = state.proposals.filter(
    (row) => row.professionalId === professionalId,
  );
  const quoted = new Set(quotes.map((quote) => quote.requestId));
  const requests = state.requests.filter(
    (row) => row.professionalId === professionalId || quoted.has(row.id),
  );
  const keyByOwner = new Map(
    data.contacts.flatMap((contact) =>
      contact.ownerId ? [[contact.ownerId, contact.id] as const] : [],
    ),
  );
  function entry(id: string, ownerId?: string) {
    const current = clients.get(id);
    if (current) return current;
    const next = {
      id,
      ownerId,
      requests: [],
      projects: [],
      quotes: [],
      estimates: [],
      messages: [],
    };
    clients.set(id, next);
    return next as PortfolioEntry;
  }
  for (const contact of data.contacts)
    entry(contact.id, contact.ownerId).contact = contact;
  const byRequest = new Map<string, PortfolioEntry>();
  for (const request of requests) {
    const customer = entry(
      keyByOwner.get(request.ownerId) ?? request.ownerId,
      request.ownerId,
    );
    customer.requests.push(request);
    byRequest.set(request.id, customer);
  }
  for (const project of state.projects) {
    if (project.professionalId === professionalId)
      byRequest.get(project.requestId)?.projects.push(project);
  }
  for (const quote of quotes)
    byRequest.get(quote.requestId)?.quotes.push(quote);
  for (const estimate of estimates) {
    if (estimate.contactId)
      clients.get(estimate.contactId)?.estimates.push(estimate);
  }
  for (const message of state.messages) {
    if (message.professionalId !== professionalId) continue;
    const owner = message.ownerId || "demo-owner";
    clients.get(keyByOwner.get(owner) ?? owner)?.messages.push(message);
  }
  return [...clients.values()].map((row) => {
    row.requests.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const request = row.requests[0];
    const contact = row.contact;
    const name =
      contact?.name ||
      row.requests.map((r) => data.owners[r.id]).find(Boolean) ||
      row.messages.find((message) => message.ownerName)?.ownerName ||
      request?.guestContact?.name ||
      (row.ownerId === "demo-owner" ? "Carolina Mendoza" : "");
    const company = contact?.company || "";
    const location = contact?.location || request?.location || "";
    const email = contact?.email || request?.guestContact?.email || "";
    const phone = contact?.phone || request?.guestContact?.phone || "";
    const started =
      [
        contact?.createdAt ?? contact?.updatedAt,
        ...row.requests.map((r) => r.createdAt),
      ]
        .filter(Boolean)
        .sort()[0] || "";
    const requestIds = new Set(row.requests.map((r) => r.id));
    const leads = data.records.filter((record) =>
      requestIds.has(record.requestId),
    );
    const activities = data.activities.filter(
      (activity) =>
        (activity.contactId === contact?.id && Boolean(contact)) ||
        requestIds.has(activity.requestId),
    );
    const status =
      contact?.status ??
      (row.projects.length
        ? "active"
        : leads.some((lead) => lead.stage === "following") ||
            row.quotes.some((quote) => quote.status === "submitted")
          ? "following"
          : "prospect");
    const last =
      [
        contact?.updatedAt,
        ...row.requests.map((r) => r.createdAt),
        ...row.quotes.map((quote) => quote.createdAt),
        ...row.messages.map((message) => message.createdAt),
        ...activities.map((activity) => activity.savedAt),
        ...leads.flatMap((lead) => lead.notes.map((note) => note.createdAt)),
        ...row.projects.flatMap(
          (project) => project.updates?.map((update) => update.at) ?? [],
        ),
      ]
        .filter(Boolean)
        .sort()
        .at(-1) || "";
    return {
      ...row,
      name,
      company,
      location,
      email,
      phone,
      started,
      last,
      status,
      leads,
      activities,
      request,
      search: normalize(
        [
          name,
          company,
          location,
          email,
          phone,
          ...row.projects.map((project) => project.title),
        ].join(" "),
      ),
    };
  });
}

export type PortfolioClient = ReturnType<typeof clientPortfolio>[number];
