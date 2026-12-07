import { cityLocation } from "../../src/domain/geography";
import type { DemoState, Professional } from "../../src/domain/types";
import type { Database } from "./database";
import {
  sampleAt,
  sampleCompany,
  sampleDay,
  sampleId,
  sampleOwner,
} from "./sample-scenario";

export async function seedPublicProfileSamples(
  db: Database,
  namespace: string,
  state: DemoState,
) {
  const key = "demo:public-profile:v1";
  if (
    (
      await db.sql.query(
        "SELECT 1 FROM ir_config_parameter WHERE namespace=$1 AND id=$2",
        [namespace, key],
      )
    ).rows.length
  )
    return state;
  const main = state.professionals.find(({ id }) => id === sampleCompany);
  if (!main || main.categoryId !== "remodeling" || !main.serviceIds.length)
    return state;
  const [serviceId] = main.serviceIds;
  const peerData = [
    [
      "demo-public-taller-doral",
      "Taller de Renovación Doral",
      "Doral",
      ["Doral", "Miami", "Sweetwater"],
      "/images/professional-3.jpg",
    ],
    [
      "demo-public-acabados-gables",
      "Acabados Gables",
      "Coral Gables",
      ["Coral Gables", "Miami", "South Miami"],
      "/images/professional-4.jpg",
    ],
  ] as const;
  const peers: Professional[] = peerData.map(
    ([id, name, city, coverage, img], index) => ({
      id,
      name,
      city,
      coverage: [...coverage],
      img,
      fur: "HC-MUE-REM-0" + (index + 1),
      country: "Estados Unidos",
      region: "Florida",
      categoryId: main.categoryId,
      serviceIds: [...main.serviceIds],
      location: cityLocation(city, "Florida", "Estados Unidos"),
      years: 7 + index * 3,
      rating: 4.6 + index * 0.2,
      publication: "published",
      portfolio: [],
      bio: {
        es: "Empresa ficticia de remodelación residencial. Perfil de muestra para explorar el directorio y sus zonas de servicio.",
        en: "Fictional home remodeling business. Sample profile for exploring the directory and service areas.",
      },
      credentials: [
        {
          id: "sample-business-identity",
          name: { es: "Identidad comercial", en: "Business identity" },
          status: "verified",
          reference: "",
          note: "",
        },
      ],
    }),
  );
  const cases = [
    {
      title: "Renovación de cocina y almacenamiento",
      text: "Revisamos la distribución antes de comenzar y el equipo coordinó bien la instalación de los gabinetes. La cocina quedó lista en la fecha acordada.",
      rating: 5,
      days: 9,
      amount: 4800,
    },
    {
      title: "Actualización de acabados interiores",
      text: "Nos explicaron las opciones de materiales y avisaron cuando cambió la entrega. Los acabados quedaron bien y dejaron limpia el área.",
      rating: 4,
      days: 17,
      amount: 2700,
    },
  ];
  const jobs = cases.map((item, index) => ({
    ...item,
    request: sampleId(1300 + index),
    proposal: sampleId(1310 + index),
    project: sampleId(1320 + index),
    review: sampleId(1330 + index),
    createdAt: sampleAt(-item.days - 21),
  }));
  const merge = <T extends { id: string }>(old: T[], rows: T[]) => [
    ...old,
    ...rows.filter(({ id }) => !old.some((row) => row.id === id)),
  ];
  const next: DemoState = {
    ...state,
    professionals: merge(
      state.professionals.map((person) =>
        person.id === main.id
          ? {
              ...person,
              credentials: merge(person.credentials, [
                {
                  id: "sample-work-permit",
                  name: {
                    es: "Permiso municipal de obra",
                    en: "Municipal work permit",
                  },
                  status: "declared",
                  reference: "",
                  note: "",
                },
              ]),
            }
          : person,
      ),
      peers,
    ),
    requests: merge(
      state.requests,
      jobs.map((row) => ({
        id: row.request,
        ownerId: sampleOwner,
        professionalId: main.id,
        title: row.title + " · muestra",
        categoryId: main.categoryId,
        serviceId,
        location: "Miami, Florida",
        description:
          "Obra ficticia finalizada para recorrer la ficha pública de demostración.",
        status: "awarded",
        createdAt: row.createdAt,
        date: sampleDay(-row.days - 20),
        budget: row.amount,
      })),
    ),
    proposals: merge(
      state.proposals,
      jobs.map((row) => ({
        id: row.proposal,
        requestId: row.request,
        professionalId: main.id,
        amount: row.amount,
        currency: "USD",
        days: 14,
        description: "Propuesta de demostración.",
        createdAt: row.createdAt,
        status: "accepted",
      })),
    ),
    projects: merge(
      state.projects,
      jobs.map((row) => ({
        id: row.project,
        requestId: row.request,
        proposalId: row.proposal,
        title: row.title + " · muestra",
        professionalId: main.id,
        amount: row.amount,
        status: "completed",
        createdAt: row.createdAt,
        milestones: [
          {
            id: "delivery",
            title: { es: "Entrega final", en: "Final handoff" },
            done: true,
          },
        ],
      })),
    ),
  };
  await db.saveState(namespace, next, async (tx) => {
    for (const row of jobs) {
      await tx.query(
        "INSERT INTO rating_rating(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [
          namespace,
          row.review,
          JSON.stringify({
            id: row.review,
            ownerId: sampleOwner,
            professionalId: main.id,
            projectId: row.project,
            text: row.text,
            rating: row.rating,
            createdAt: sampleAt(-row.days),
            status: "published",
            sample: true,
          }),
        ],
      );
    }
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,'{}') ON CONFLICT DO NOTHING",
      [namespace, key],
    );
  });
  return next;
}
