import type {
  DemoState,
  Project,
  Proposal,
  QuoteRequest,
} from "../../src/domain/types";
import type { Estimate, WorkItem } from "../../src/domain/contractor-estimates";
import { daysFrom, subscriptionDay } from "../../src/domain/subscriptions";

export const sampleId = (value: number) =>
  `b5ca1000-2120-4120-8120-${String(value).padStart(12, "0")}`;
export const sampleToday = subscriptionDay();
export const sampleDay = (offset: number) => daysFrom(sampleToday, offset);
export const sampleAt = (offset: number) =>
  sampleDay(offset) + "T14:00:00.000Z";
export const sampleOwner = "demo-owner";
export const sampleCompany = "ruiz";
export const sampleAdmin = "demo-admin";
export const sampleContractor = "demo-contractor";

export const sampleWork: WorkItem = {
  id: sampleId(10),
  code: "MUE-001",
  description: "Instalación de piso cerámico · muestra",
  unit: "ft²",
  unitPriceCents: 1200,
  priceSource: "Catálogo de demostración",
  active: true,
  apu: {
    category: "Acabados",
    yieldPerShift: 35000,
    overheadBps: 800,
    profitBps: 1000,
  },
  resources: [
    {
      kind: "material",
      description: "Baldosa y adhesivo",
      unit: "ft²",
      quantity: 1100,
      rateCents: 450,
    },
    {
      kind: "labor",
      description: "Cuadrilla de colocación",
      unit: "hr",
      quantity: 300,
      rateCents: 1800,
    },
    {
      kind: "equipment",
      description: "Cortadora eléctrica",
      unit: "hr",
      quantity: 100,
      rateCents: 450,
    },
  ],
  catalog: {
    subcategory: "Pisos",
    notes: "Registro ficticio",
    custom: true,
    review: false,
  },
};

export const sampleJobs = [
  { title: "Renovación de cocina · muestra", status: "active", index: 1 },
  {
    title: "Piso y acabados del estudio · muestra",
    status: "completed",
    index: 2,
  },
  {
    title: "Remodelación del baño social · muestra",
    status: "active",
    index: 3,
  },
  {
    title: "Visita para ampliación de sala · muestra",
    status: "open",
    index: 4,
  },
] as const;
export const requestId = (index: number) => "sample-request-" + index;
export const projectId = (index: number) => "sample-project-" + index;
export const proposalId = (index: number) => "sample-proposal-" + index;

export function sampleEstimates(): Estimate[] {
  return sampleJobs
    .filter(({ status }) => status !== "open")
    .map(({ index, title, status }) => {
      const paid = status === "completed";
      const grossCents = 120_000 * index;
      const partial = paid ? grossCents : grossCents / 2;
      const quantity = 100_000 * index;
      const valuationId = sampleId(30 + index);
      return {
        id: sampleId(20 + index),
        sample: true,
        title,
        requestId: requestId(index),
        contactId: sampleId(53),
        measurements: [
          {
            id: sampleId(120 + index),
            itemId: sampleWork.id,
            location: "Sala principal",
            factors: [quantity / 1000],
            quantity,
          },
        ],
        agreement:
          "Alcance y calendario ficticios para recorrer el módulo de presupuestos.",
        budget: {
          lines: [{ ...sampleWork, quantity, amountCents: grossCents }],
          totalCents: grossCents,
          closedAt: sampleAt(-21),
        },
        valuations: [
          {
            id: valuationId,
            start: sampleDay(-14),
            end: sampleDay(-5),
            notes: "Evaluación de avance de demostración",
            lines: [
              {
                itemId: sampleWork.id,
                quantity: paid ? quantity : quantity / 2,
                accumulated: paid ? quantity : quantity / 2,
                amountCents: partial,
              },
            ],
            amountCents: partial,
            accumulatedCents: partial,
            status: index === 3 ? "submitted" : "approved",
            ...(index === 3 ? {} : { reviewedAt: sampleAt(-4) }),
          },
        ],
        invoices:
          index === 3
            ? []
            : [
                {
                  id: sampleId(40 + index),
                  number: `FAC-MUE-00${index}`,
                  valuationId,
                  issuedAt: sampleAt(-4),
                  dueDate: sampleDay(paid ? -1 : 14),
                  sentAt: sampleAt(-4),
                  concept: "Estimación de obra ficticia",
                  grossCents: partial,
                  retainedCents: 0,
                  dueCents: partial,
                  payments: paid
                    ? [
                        {
                          reference: "PAGO-MUE-001",
                          amountCents: partial,
                          receivedAt: sampleAt(-2),
                          source: "external",
                        },
                      ]
                    : [],
                },
              ],
      } satisfies Estimate;
    });
}

export function mergeSampleScenario(state: DemoState): DemoState {
  if (!state.professionals.some(({ id }) => id === sampleCompany)) return state;
  const estimates = sampleEstimates();
  const requests: QuoteRequest[] = sampleJobs.map(
    ({ index, title, status }) => ({
      id: requestId(index),
      ownerId: sampleOwner,
      professionalId: sampleCompany,
      title,
      categoryId: "remodeling",
      serviceId: "remodeling-1",
      location: "Miami, Florida",
      description:
        "Solicitud ficticia para practicar el seguimiento de la obra y la revisión de documentos.",
      date: sampleDay(index + 1),
      createdAt: sampleAt(index === 4 ? -1 : -24 + index),
      status: status === "open" ? "open" : "awarded",
      budget: 1200 * index,
      origin: "marketplace",
      lead: {
        history: [
          {
            kind: "assigned",
            actor: "Administración de muestra",
            at: sampleAt(-23 + index),
            professionalId: sampleCompany,
          },
        ],
      },
    }),
  );
  const proposals: Proposal[] = estimates.map((estimate, position) => ({
    id: proposalId(position + 1),
    requestId: estimate.requestId,
    contractorEstimateId: estimate.id,
    professionalId: sampleCompany,
    amount: estimate.budget!.totalCents / 100,
    currency: "USD",
    days: 21,
    description: estimate.agreement!,
    lines: estimate.budget!.lines.map((item) => ({
      partId: item.id,
      name: item.description,
      unit: item.unit,
      unitCents: item.unitPriceCents,
      quantity: item.quantity / 1000,
    })),
    createdAt: sampleAt(-20),
    status: "accepted",
  }));
  proposals.push({
    id: proposalId(4),
    requestId: requestId(4),
    professionalId: sampleCompany,
    amount: 4850,
    currency: "USD",
    days: 20,
    description: "Cotización de muestra para ampliar la sala.",
    createdAt: sampleAt(0),
    status: "submitted",
  });
  const projects: Project[] = sampleJobs.flatMap(({ index, title, status }) =>
    status === "open"
      ? []
      : [
          {
            id: projectId(index),
            proposalId: proposalId(index),
            requestId: requestId(index),
            title,
            professionalId: sampleCompany,
            amount: 1200 * index,
            status,
            createdAt: sampleAt(-19),
            plan: {
              start: sampleDay(-18),
              end: sampleDay(20),
              scope: "Demolición, instalación de piso y ajustes finales",
              paused: false,
            },
            milestones: [
              {
                id: "planning",
                title: { es: "Planificación", en: "Planning" },
                done: true,
                due: sampleDay(-17),
              },
              {
                id: "work",
                title: { es: "Instalación", en: "Installation" },
                done: status === "completed",
                due: sampleDay(5),
              },
              {
                id: "delivery",
                title: { es: "Entrega", en: "Delivery" },
                done: status === "completed",
                due: sampleDay(20),
              },
            ],
            updates: [
              {
                id: sampleId(70 + index),
                at: sampleAt(-3),
                percent: status === "completed" ? 100 : 45,
                costCents: 24000,
                note: "Instalación y nivelación verificadas en el escenario de demostración.",
              },
            ],
          },
        ],
  );
  const merge = <T extends { id: string }>(existing: T[], added: T[]) => [
    ...existing,
    ...added.filter((row) => !existing.some(({ id }) => id === row.id)),
  ];
  return {
    ...state,
    requests: merge(state.requests, requests),
    proposals: merge(state.proposals, proposals),
    projects: merge(state.projects, projects),
    messages: merge(state.messages, [
      {
        id: "sample-message-owner",
        ownerId: sampleOwner,
        ownerName: "Carolina Mendoza",
        professionalId: sampleCompany,
        sender: "owner",
        text: "Consulta de muestra: ¿podemos revisar los acabados en la próxima visita?",
        createdAt: sampleAt(-2),
      },
      {
        id: "sample-message-business",
        ownerId: sampleOwner,
        ownerName: "Carolina Mendoza",
        professionalId: sampleCompany,
        sender: "contractor",
        text: "Sí. El informe de avance de muestra ya está disponible en Documentos.",
        createdAt: sampleAt(-1),
      },
    ]),
  };
}
