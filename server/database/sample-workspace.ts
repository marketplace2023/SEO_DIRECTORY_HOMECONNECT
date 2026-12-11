import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Transaction } from "@electric-sql/pglite";
import { PDFDocument, StandardFonts } from "pdf-lib";
import type {
  AdminOperations,
  ReviewReport,
} from "../../src/domain/admin-operations";
import type { ApuCatalogEntry } from "../../src/domain/contractor-estimates";
import type {
  ContractorActivity,
  CrmContact,
  LeadRecord,
} from "../../src/domain/contractor-leads";
import type { TeamEvent } from "../../src/domain/contractor-team";
import type {
  Credential,
  CredentialReviewRecord,
} from "../../src/domain/credentials";
import { verificationBadgeKinds, verificationBadgeNames } from "../../src/domain/credentials";
import type {
  SeoAudit,
  SeoContent,
  SeoDirectory,
  SeoKeyword,
  SeoListing,
  SeoProject,
  SeoRun,
} from "../../src/domain/local-seo";
import {
  emptyPlatformRoles,
  platformRolesKey,
  type PlatformRoleState,
} from "../../src/domain/platform-roles";
import type { DemoState } from "../../src/domain/types";
import type { Database } from "./database";
import type { SeoEntry } from "../seo/local";
import {
  mergeSampleScenario,
  projectId,
  requestId,
  sampleAdmin,
  sampleAt,
  sampleCompany,
  sampleContractor,
  sampleDay,
  sampleEstimates,
  sampleId,
  sampleOwner,
  sampleWork,
} from "./sample-scenario";

const revisionKey = "demo:workspace-samples:v1";

async function writeSamplePdf(uploads: string, id: string, name: string) {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText("HOME CONNECT - DOCUMENTO DE MUESTRA", {
    x: 45, y: 760, size: 16, font,
  });
  page.drawText(name, { x: 45, y: 728, size: 13, font });
  page.drawText("Documento ficticio creado para recorrer el panel de demostracion.", {
    x: 45, y: 695, size: 11, font,
  });
  const bytes = await doc.save();
  await writeFile(resolve(uploads, id + ".bin"), bytes);
  return bytes.length;
}

export async function seedVerificationBadgeSamples(
  db: Database,
  namespace: string,
  state: DemoState,
  uploads: string,
) {
  const key = "demo:verification-badges:v1";
  const { rows } = await db.sql.query(
    "SELECT 1 FROM ir_config_parameter WHERE namespace=$1 AND id=$2",
    [namespace, key],
  );
  const person = state.professionals.find(({ id }) => id === sampleCompany);
  if (rows.length || !person) return state;
  const hasRegistration = person.credentials.some(
    (document) => document.details?.kind === "business-registration",
  );
  if (hasRegistration) {
    await db.sql.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,'true'::jsonb) ON CONFLICT DO NOTHING",
      [namespace, key],
    );
    return state;
  }
  const fileId = sampleId(97);
  const filename = "Registro empresarial de muestra.pdf";
  const revision = sampleAt(-1);
  const document: Credential = {
    id: "sample-business-registration",
    name: { es: "Registro empresarial · muestra", en: "Sample business registration" },
    reference: "REG-MUE-01",
    status: "pending",
    note: "",
    details: {
      kind: "business-registration",
      issuer: "Entidad ficticia",
      issuedOn: sampleDay(-60),
      fileId,
      revision,
    },
  };
  await mkdir(uploads, { recursive: true });
  const size = await writeSamplePdf(uploads, fileId, filename);
  const next = {
    ...state,
    professionals: state.professionals.map((entry) =>
      entry.id === person.id ? { ...entry, credentials: [...entry.credentials, document] } : entry,
    ),
  };
  await db.saveState(namespace, next, async (tx) => {
    await tx.query(
      "INSERT INTO ir_attachment(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [namespace, fileId, JSON.stringify({
        id: fileId, ownerId: sampleContractor, targetId: person.id, purpose: "credential",
        name: filename, mime: "application/pdf", size, createdAt: revision,
      })],
    );
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,'true'::jsonb)",
      [namespace, key],
    );
  });
  return next;
}

export async function seedPublicVerificationBadgeSamples(
  db: Database,
  namespace: string,
  state: DemoState,
  uploads: string,
) {
  if (process.env.NODE_ENV === "production" || namespace !== "default") return state;
  const key = "demo:public-verification-badges:v1";
  const { rows } = await db.sql.query(
    "SELECT 1 FROM ir_config_parameter WHERE namespace=$1 AND id=$2",
    [namespace, key],
  );
  if (rows.length) return state;

  const examples = [
    ["demo-public-taller-doral", 1],
    ["demo-public-acabados-gables", 2],
    ["demo-gwinnett", 3],
  ] as const;
  const additions = examples.flatMap(([professionalId, count], index) => {
    const person = state.professionals.find(({ id, publication }) =>
      id === professionalId && publication === "published",
    );
    if (!person) return [];
    return verificationBadgeKinds.slice(0, count).flatMap((kind, position) => {
      const id = "sample-public-" + kind;
      if (person.credentials.some((document) => document.id === id || document.details?.kind === kind)) return [];
      const number = index * verificationBadgeKinds.length + position;
      const label = verificationBadgeNames[kind];
      const document: Credential = {
        id,
        name: { es: label.es + " · muestra", en: label.en + " · sample" },
        reference: "INSIGNIA-MUE-" + (number + 1),
        status: "verified",
        note: "Validación ficticia para la demostración.",
        review: { decision: "approve", at: sampleAt(-2) },
        details: {
          kind,
          issuer: "Entidad ficticia",
          issuedOn: sampleDay(-30),
          expiresOn: kind === "business-registration" ? undefined : sampleDay(365),
          fileId: sampleId(1600 + number),
          revision: sampleAt(-3),
        },
      };
      return [{ person, document, reviewId: sampleId(1620 + number) }];
    });
  });
  const next = {
    ...state,
    professionals: state.professionals.map((person) => {
      const documents = additions.filter((row) => row.person.id === person.id).map((row) => row.document);
      return documents.length ? { ...person, credentials: [...person.credentials, ...documents] } : person;
    }),
  };
  if (additions.length) await mkdir(uploads, { recursive: true });
  const files = await Promise.all(additions.map(async ({ person, document, reviewId }) => {
    const { fileId, revision } = document.details!;
    const name = document.name.es + ".pdf";
    const size = await writeSamplePdf(uploads, fileId, name);
    return { person, document, reviewId, fileId, revision, name, size };
  }));
  await db.saveState(namespace, next, async (tx) => {
    for (const { person, document, reviewId, fileId, name, revision, size } of files) {
      await tx.query(
        "INSERT INTO ir_attachment(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [namespace, fileId, JSON.stringify({
          id: fileId, ownerId: sampleAdmin, targetId: person.id, purpose: "credential",
          name, mime: "application/pdf", size, createdAt: revision,
        })],
      );
      const verification: CredentialReviewRecord = {
        id: reviewId,
        professionalId: person.id,
        professional: person.name,
        credentialId: document.id,
        title: document.name.es,
        reference: document.reference,
        revision,
        decision: "approve",
        at: document.review!.at,
        reviewer: "Administración de muestra",
        note: document.note,
      };
      await tx.query(
        "INSERT INTO credential_review_log(namespace,id,professional_id,reviewed_at,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
        [namespace, reviewId, person.id, verification.at, JSON.stringify(verification)],
      );
    }
    await tx.query(
      "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,'true'::jsonb)",
      [namespace, key],
    );
  });
  return next;
}

async function setting<T>(
  tx: Transaction,
  namespace: string,
  key: string,
  update: (stored?: T) => T,
) {
  const { rows } = await tx.query<{ data: T }>(
    "SELECT data FROM ir_config_parameter WHERE namespace=$1 AND id=$2",
    [namespace, key],
  );
  await tx.query(
    "INSERT INTO ir_config_parameter(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT(namespace,id) DO UPDATE SET data=excluded.data",
    [namespace, key, JSON.stringify(update(rows[0]?.data))],
  );
}
function append<T extends { id: string }>(original: T[] = [], ...rows: T[]) {
  return [
    ...original,
    ...rows.filter(({ id }) => !original.some((entry) => entry.id === id)),
  ];
}

async function seedOperations(tx: Transaction, namespace: string) {
  const basic = sampleId(100);
  const pro = sampleId(101);
  await setting<AdminOperations>(tx, namespace, "admin:operations", (old) => ({
    ...old,
    plans: append(
      old?.plans,
      {
        id: basic,
        name: "Básico · muestra",
        cents: 2900,
        active: true,
        vip: false,
        billingInterval: "month",
        description: "Presencia en el directorio",
        benefits: ["Ficha comercial", "Consultas generales"],
        serviceLimit: 5,
      },
      {
        id: pro,
        name: "Profesional · muestra",
        cents: 4900,
        active: true,
        vip: true,
        billingInterval: "month",
        description: "Acceso anticipado a oportunidades",
        benefits: ["Perfil comercial", "Reportes de actividad"],
        serviceLimit: 15,
      },
    ),
    subscriptions: append(
      old?.subscriptions,
      {
        id: sampleId(102),
        professionalId: sampleCompany,
        planId: basic,
        start: sampleDay(-57),
        end: sampleDay(-26),
        agreedCents: 2900,
        createdAt: sampleAt(-57),
      },
      {
        id: sampleId(103),
        professionalId: sampleCompany,
        planId: pro,
        start: sampleDay(-25),
        end: sampleDay(5),
        renewedFrom: sampleId(102),
        agreedCents: 4900,
        createdAt: sampleAt(-25),
        history: [
          {
            action: "renewed",
            at: sampleAt(-25),
            actor: "Administración de muestra",
          },
        ],
      },
    ),
    payments: append(
      old?.payments,
      {
        id: sampleId(104),
        professionalId: sampleCompany,
        kind: "subscription",
        cents: 4900,
        date: sampleDay(-25),
        reference: "SAAS-MUE-001",
      },
      {
        id: sampleId(105),
        professionalId: sampleCompany,
        kind: "advertising",
        cents: 2500,
        date: sampleDay(-8),
        reference: "SAAS-MUE-002",
      },
    ),
    ads: append(old?.ads, {
      id: sampleId(106),
      professionalId: sampleCompany,
      title: "Campaña de acabados · muestra",
      start: sampleDay(-10),
      end: sampleDay(-1),
      active: false,
    }),
    zips: [
      ...(old?.zips ?? []),
      ...(
        [
          {
            zip: "30046",
            cityId: "lawrenceville-ga",
            county: "gwinnett",
            active: true,
          },
          { zip: "30060", cityId: "marietta-ga", county: "cobb", active: true },
        ] as const
      ).filter(({ zip }) => !old?.zips.some((item) => item.zip === zip)),
    ],
    events: append(
      old?.events,
      {
        id: sampleId(107),
        action: "subscription",
        detail: "Renovación de demostración · Construcciones Ruiz",
        actor: "Administración de muestra",
        at: sampleAt(-25),
        subjectId: sampleCompany,
      },
      {
        id: sampleId(108),
        action: "payment",
        detail: "Ingreso de simulación SAAS-MUE-001",
        actor: "Administración de muestra",
        at: sampleAt(-25),
        subjectId: sampleCompany,
      },
    ),
  }));
  await setting<(ReviewReport & { reporter: string })[]>(
    tx,
    namespace,
    "admin:review-reports",
    (old) =>
      append(old, {
        id: sampleId(94),
        reviewId: sampleId(93),
        professionalId: sampleCompany,
        reporter: sampleOwner,
        reason: "Caso ficticio para practicar la revisión de comentarios.",
        createdAt: sampleAt(-1),
        status: "in_review",
        kind: "review",
        origin: "admin",
        severity: "medium",
      }),
  );
  await setting<PlatformRoleState>(
    tx,
    namespace,
    platformRolesKey,
    (old = emptyPlatformRoles) => ({
      ...old,
      roles: append(old.roles, {
        id: sampleId(110),
        name: "Observador de muestra",
        description: "Acceso de lectura de demostración",
        active: true,
        grants: { leads: "read", plans: "read" },
        updatedAt: sampleAt(-4),
      }),
      events: append(old.events, {
        id: sampleId(111),
        at: sampleAt(-4),
        actor: "Administración de muestra",
        action: "save",
        detail: "Rol de demostración creado",
        roleId: sampleId(110),
      }),
      assignments: { "sample-admin-reader": sampleId(110), ...old.assignments },
    }),
  );
  await setting<SeoEntry[]>(tx, namespace, "seo:pages", (old) =>
    append(old, {
      id: "atlanta:remodeling",
      city: "atlanta",
      categoryId: "remodeling",
      title: "Remodelaciones residenciales · página de muestra",
      description:
        "Ejemplo de cómo se administra una página local en el directorio de Home Connect.",
      content:
        "Contenido ficticio de demostración. Esta página sirve para recorrer el editor y practicar la preparación de una página comercial.",
      published: false,
      indexable: false,
    }),
  );
}

async function seedContractor(tx: Transaction, namespace: string) {
  for (const estimate of sampleEstimates())
    await tx.query(
      "INSERT INTO contractor_estimate(namespace,professional_id,id,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [namespace, sampleCompany, estimate.id, JSON.stringify(estimate)],
    );
  await tx.query(
    "INSERT INTO contractor_work_item(namespace,professional_id,id,code,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
    [
      namespace,
      sampleCompany,
      sampleWork.id,
      sampleWork.code,
      JSON.stringify(sampleWork),
    ],
  );
  await setting<ApuCatalogEntry[]>(
    tx,
    namespace,
    "contractor:apu-catalog:" + sampleCompany,
    (old) =>
      append(
        old,
        {
          id: sampleId(55),
          kind: "material",
          description: "Piso cerámico de muestra",
          unit: "ft²",
          rateCents: 450,
        },
        {
          id: sampleId(56),
          kind: "labor",
          description: "Cuadrilla de acabados de muestra",
          unit: "hr",
          rateCents: 1800,
          crew: [{ role: "Instalador", count: 2, rateCents: 1800 }],
        },
        {
          id: sampleId(57),
          kind: "equipment",
          description: "Cortadora de muestra",
          unit: "hr",
          rateCents: 450,
        },
      ),
  );
  await setting<CrmContact[]>(
    tx,
    namespace,
    "contractor:contacts:" + sampleCompany,
    (old) =>
      append(old, {
        id: sampleId(53),
        name: "Carolina Mendoza · muestra",
        email: "carolina@example.test",
        phone: "+1 305 555 0104",
        ownerId: sampleOwner,
        notes: "Contacto ficticio. Prefiere visitas por la mañana.",
        location: "Miami, Florida",
        status: "active",
        createdAt: sampleAt(-24),
        updatedAt: sampleAt(-2),
        history: [
          {
            id: sampleId(54),
            createdAt: sampleAt(-2),
            text: "Se coordinó una visita de demostración.",
          },
        ],
      }),
  );
  await setting<ContractorActivity[]>(
    tx,
    namespace,
    "contractor:agenda:" + sampleCompany,
    (old) =>
      append(old, {
        id: sampleId(58),
        kind: "visit",
        title: "Visita técnica · muestra",
        requestId: requestId(4),
        contactId: sampleId(53),
        date: sampleDay(2),
        time: "10:00",
        end: "11:00",
        status: "scheduled",
        location: "Miami, Florida",
      }),
  );
  await setting<LeadRecord[]>(
    tx,
    namespace,
    "contractor:leads:" + sampleCompany,
    (old = []) =>
      old.some((row) => row.requestId === requestId(4))
        ? old
        : [
            ...old,
            {
              requestId: requestId(4),
              stage: "following",
              notes: [
                {
                  id: sampleId(59),
                  text: "Confirmar medidas en la visita ficticia.",
                  createdAt: sampleAt(-1),
                },
              ],
            },
          ],
  );
  const event: TeamEvent = {
    id: sampleId(115),
    action: "invite",
    actor: "Construcciones Ruiz",
    target: "Asistente de muestra",
    at: sampleAt(-3),
  };
  await tx.query(
    "INSERT INTO contractor_team_activity(namespace,professional_id,id,occurred_at,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
    [namespace, sampleCompany, event.id, event.at, JSON.stringify(event)],
  );
}

async function seedReputation(tx: Transaction, namespace: string) {
  const nap = {
    name: "Construcciones Ruiz",
    address: "100 Avenida de Muestra, Miami, FL",
    phone: "+1 305 555 0100",
    website: "https://ruiz.example.test",
  };
  const keyword = "remodelación de cocinas miami";
  const directory: SeoDirectory = {
    id: sampleId(130),
    name: "Directorio vecinal · muestra",
    url: "https://directorio.example.test",
    description: "Fuente ficticia del escenario SEO",
    type: "directory",
    active: true,
    updatedAt: sampleAt(-2),
  };
  const citation = {
    id: sampleId(131),
    directory: directory.name,
    status: "published" as const,
    url: directory.url + "/ruiz",
    observedAt: sampleAt(-3),
    nap,
  };
  const campaign = sampleId(132);
  const seo: SeoProject = {
    professionalId: sampleCompany,
    nap,
    status: "configured",
    serviceAreaBusiness: false,
    reviewUrl: "",
    exportAllowed: true,
    tasks: [
      {
        id: sampleId(133),
        priority: "medium",
        title: "Revisar ficha colaboradora · muestra",
        status: "doing",
        updatedAt: sampleAt(-2),
        evidence: "",
      },
    ],
    citations: [citation],
    competitors: [
      {
        id: sampleId(134),
        name: "Taller del barrio · muestra",
        notes: "Registro ficticio",
        website: "https://taller.example.test",
        observedAt: sampleAt(-3),
      },
    ],
    campaigns: [
      {
        id: campaign,
        keyword,
        keywordId: sampleId(135),
        engine: "google_local",
        language: "es",
        center: { latitude: 25.7617, longitude: -80.1918 },
        size: 3,
        depth: 10,
        spacingKm: 1,
        createdAt: sampleAt(-5),
      },
    ],
    plans: [
      {
        id: sampleId(136),
        title: "Calendario SEO · muestra",
        status: "planned",
        content: "Preparar descripción local y revisar el directorio.",
        scheduledAt: sampleAt(5),
      },
    ],
  };
  const run: SeoRun = {
    id: sampleId(137),
    campaignId: campaign,
    targetId: "business",
    observedAt: sampleAt(-3),
    createdAt: sampleAt(-3),
    source: {
      kind: "manual",
      label: "Medición ficticia de muestra",
      evidenceUrl: "",
    },
    points: Array.from({ length: 9 }, (_, index) => ({
      row: Math.floor(index / 3),
      column: index % 3,
      rank: index === 0 ? null : (index % 5) + 1,
      ...(index === 4
        ? {
            evidence: {
              competitors: [
                { title: "Taller del barrio · muestra", position: 1 },
              ],
            },
          }
        : {}),
    })),
  };
  const term: SeoKeyword = {
    id: sampleId(135),
    keyword,
    normalized: keyword.normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
    active: true,
    createdAt: sampleAt(-5),
    updatedAt: sampleAt(-3),
    createdBy: sampleAdmin,
  };
  const content: SeoContent = {
    id: sampleId(138),
    type: "post",
    title: "Ideas de renovación · muestra",
    body: "Publicación ficticia para practicar la revisión editorial.",
    image: "",
    sourceUrl: "https://directorio.example.test/ruiz",
    targetUrl: "",
    keywordIds: [term.id],
    status: "published",
    publishedAt: sampleAt(-3),
    author: "Redacción de muestra",
    rating: null,
    reply: "",
    evidence: "Simulación manual",
    createdAt: sampleAt(-3),
    updatedAt: sampleAt(-3),
    createdBy: sampleAdmin,
    updatedBy: sampleAdmin,
  };
  const listing: SeoListing = {
    id: sampleId(139),
    directoryId: directory.id,
    url: citation.url,
    status: "published",
    verifiedAt: sampleAt(-3),
    notes: "Ficha ficticia",
    evidence: "Control manual de muestra",
    createdAt: sampleAt(-3),
    updatedAt: sampleAt(-3),
    updatedBy: sampleAdmin,
  };
  const audit: SeoAudit = {
    id: sampleId(140),
    createdAt: sampleAt(-3),
    score: 80,
    scope: "homeconnect",
    checks: [
      {
        id: "nap",
        title: "Coincidencia de nombre y teléfono · muestra",
        status: "pass",
        priority: "high",
        detail: "Verificación simulada.",
      },
    ],
    basis: {
      nap,
      description: "Ficha de muestra",
      photoCount: 0,
      reviewCount: 1,
      citationCount: 1,
      citationObservations: [citation],
      profileName: nap.name,
      descriptions: { es: "Muestra", en: "Sample" },
      publication: "published",
      coverage: ["Miami"],
      serviceIds: ["remodeling-1"],
      serviceAreaBusiness: false,
    },
  };
  const { rows: stored } = await tx.query<{ data: SeoProject }>(
    "SELECT data FROM local_seo_project WHERE namespace=$1 AND id=$2",
    [namespace, sampleCompany],
  );
  const previous = stored[0]?.data;
  const project = previous
    ? {
        ...previous,
        tasks: append(previous.tasks, ...seo.tasks),
        citations: append(previous.citations, ...seo.citations),
        competitors: append(previous.competitors, ...seo.competitors),
        campaigns: append(previous.campaigns, ...seo.campaigns),
        plans: append(previous.plans, ...seo.plans),
      }
    : seo;
  await tx.query(
    "INSERT INTO local_seo_project(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT(namespace,id) DO UPDATE SET data=excluded.data",
    [namespace, sampleCompany, JSON.stringify(project)],
  );
  await tx.query(
    "INSERT INTO local_seo_directory(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
    [namespace, directory.id, JSON.stringify(directory)],
  );
  await tx.query(
    "INSERT INTO local_seo_keyword(namespace,id,professional_id,normalized,active,data) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING",
    [
      namespace,
      term.id,
      sampleCompany,
      term.normalized,
      true,
      JSON.stringify(term),
    ],
  );
  await tx.query(
    "INSERT INTO local_seo_listing(namespace,id,professional_id,directory_id,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
    [
      namespace,
      listing.id,
      sampleCompany,
      directory.id,
      JSON.stringify(listing),
    ],
  );
  const existing = await tx.query<{ data: SeoProject }>(
    "SELECT data FROM local_seo_project WHERE namespace=$1 AND id=$2",
    [namespace, sampleCompany],
  );
  if (existing.rows[0]?.data.campaigns.some(({ id }) => id === campaign)) {
    await tx.query(
      "INSERT INTO local_seo_rank_run(namespace,id,professional_id,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [namespace, run.id, sampleCompany, JSON.stringify(run)],
    );
  }
  for (const record of [
    content,
    {
      ...content,
      id: sampleId(141),
      type: "review",
      title: "Experiencia de obra · muestra",
      body: "El equipo comunicó cada etapa del proyecto ficticio.",
      author: "Cliente de muestra",
      rating: 5,
      sourceUrl: "https://other.example.test/resena",
    },
  ]) {
    await tx.query(
      "INSERT INTO local_seo_content(namespace,id,professional_id,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [namespace, record.id, sampleCompany, JSON.stringify(record)],
    );
  }
  await tx.query(
    "INSERT INTO local_seo_audit(namespace,id,professional_id,data) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
    [namespace, audit.id, sampleCompany, JSON.stringify(audit)],
  );
  await setting(
    tx,
    namespace,
    "seo:backlink:" + sampleId(142),
    (old) =>
      old ?? {
        id: sampleId(142),
        professionalId: sampleCompany,
        sourceUrl: "https://vecindario.example.test/ruiz",
        targetUrl: nap.website,
        active: true,
        updatedAt: sampleAt(-3),
      },
  );
}

export async function seedWorkspaceSamples(
  db: Database,
  namespace: string,
  state: DemoState,
  uploads: string,
) {
  const exists = await db.sql.query(
    "SELECT 1 FROM ir_config_parameter WHERE namespace=$1 AND id=$2",
    [namespace, revisionKey],
  );
  if (exists.rows.length) return state;
  const next = mergeSampleScenario(state);
  if (next === state) return state;
  const credential: Credential = {
    id: "sample-license",
    name: {
      es: "Licencia de obra · muestra",
      en: "Sample construction license",
    },
    reference: "LIC-MUE-01",
    status: "verified",
    note: "Validación de muestra",
    review: { decision: "approve", at: sampleAt(-2) },
    details: {
      kind: "license",
      issuer: "Entidad ficticia",
      issuedOn: sampleDay(-120),
      expiresOn: sampleDay(14),
      fileId: sampleId(90),
      revision: sampleAt(-3),
    },
  };
  next.professionals = next.professionals.map((row) =>
    row.id === sampleCompany
      ? { ...row, credentials: append(row.credentials, credential) }
      : row,
  );
  const files = [
    {
      id: sampleId(90),
      ownerId: sampleContractor,
      targetId: sampleCompany,
      purpose: "credential",
      name: "Licencia de muestra.pdf",
    },
    {
      id: sampleId(91),
      ownerId: sampleContractor,
      targetId: projectId(1),
      purpose: "project",
      category: "contract",
      name: "Contrato de muestra.pdf",
    },
    {
      id: sampleId(95),
      ownerId: sampleContractor,
      targetId: projectId(1),
      purpose: "project",
      category: "progress",
      updateId: sampleId(71),
      name: "Informe de avance de muestra.pdf",
    },
    {
      id: sampleId(92),
      ownerId: sampleContractor,
      targetId: projectId(2),
      purpose: "invoice-receipt",
      category: "invoice",
      professionalId: sampleCompany,
      estimateId: sampleId(22),
      invoiceId: sampleId(42),
      paymentReference: "PAGO-MUE-001",
      paymentSource: "external",
      name: "Comprobante de muestra.pdf",
    },
  ];
  await mkdir(uploads, { recursive: true });
  const sizes = new Map<string, number>();
  for (const file of files) {
    sizes.set(file.id, await writeSamplePdf(uploads, file.id, file.name));
  }
  await db.saveState(namespace, next, async (tx) => {
    await seedOperations(tx, namespace);
    await seedContractor(tx, namespace);
    await seedReputation(tx, namespace);
    for (const file of files)
      await tx.query(
        "INSERT INTO ir_attachment(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
        [
          namespace,
          file.id,
          JSON.stringify({
            ...file,
            mime: "application/pdf",
            size: sizes.get(file.id),
            createdAt: sampleAt(-3),
          }),
        ],
      );
    const verification: CredentialReviewRecord = {
      id: sampleId(96),
      professionalId: sampleCompany,
      professional: "Construcciones Ruiz",
      credentialId: credential.id,
      title: credential.name.es,
      reference: credential.reference,
      revision: credential.details?.revision,
      decision: "approve",
      at: sampleAt(-2),
      reviewer: "Administración de muestra",
      note: credential.note,
    };
    await tx.query(
      "INSERT INTO credential_review_log(namespace,id,professional_id,reviewed_at,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
      [
        namespace,
        verification.id,
        sampleCompany,
        verification.at,
        JSON.stringify(verification),
      ],
    );
    await tx.query(
      "INSERT INTO rating_rating(namespace,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [
        namespace,
        sampleId(93),
        JSON.stringify({
          id: sampleId(93),
          ownerId: sampleOwner,
          professionalId: sampleCompany,
          projectId: projectId(2),
          rating: 5,
          text: "Reseña de muestra: el equipo explicó cada etapa y dejó el estudio listo para la entrega.",
          reply: "Gracias por participar en la demostración.",
          status: "published",
          createdAt: sampleAt(-2),
          repliedAt: sampleAt(-1),
        }),
      ],
    );
    for (const [index, userId] of [sampleOwner, sampleContractor].entries()) {
      const id = sampleId(97 + index);
      await tx.query(
        "INSERT INTO support_ticket(namespace,id,data,ticket_number) VALUES($1,$2,$3,nextval(pg_get_serial_sequence('support_ticket','ticket_number'))) ON CONFLICT DO NOTHING",
        [
          namespace,
          id,
          JSON.stringify({
            id,
            userId,
            subject: "Seguimiento de un proyecto · muestra",
            message: "Consulta ficticia del escenario.",
            status: "open",
            createdAt: sampleAt(-1),
            history: [
              {
                author: "automatic",
                text: "Tu consulta de muestra quedó registrada.",
                at: sampleAt(-1),
              },
            ],
          }),
        ],
      );
    }
    await setting(tx, namespace, revisionKey, () => true);
  });
  return next;
}
