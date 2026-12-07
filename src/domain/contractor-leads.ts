export const agendaKinds = [
  "visit",
  "meeting",
  "delivery",
  "work",
  "other",
] as const;
export const agendaStatuses = ["scheduled", "completed", "cancelled"] as const;

export type LeadVisit = {
  date: string;
  time: string;
  location: string;
  end?: string;
  notes?: string;
  reminder?: number;
  status?: (typeof agendaStatuses)[number];
};

export type ContractorActivity = LeadVisit & {
  id: string;
  requestId: string;
  title: string;
  kind: (typeof agendaKinds)[number];
  contactId?: string;
  savedAt?: string;
};

export type LeadRecord = {
  requestId: string;
  stage?: "following" | "closed";
  notes: { id: string; text: string; createdAt: string }[];
  visit?: LeadVisit;
};

export type ContractorLeads = {
  records: LeadRecord[];
  owners: Record<string, string>;
  contacts: CrmContact[];
  activities: ContractorActivity[];
};

export type CrmContact = {
  id: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  updatedAt: string;
  company?: string;
  location?: string;
  status?: (typeof clientStatuses)[number];
  ownerId?: string;
  createdAt?: string;
  history?: { id: string; text: string; createdAt: string }[];
};

export const clientStatuses = [
  "active",
  "following",
  "inactive",
  "prospect",
] as const;
