import { registrationCounties } from "../src/data/us-areas";
import { isMarketplaceProfessional } from "../src/domain/us-area";
import { namesOfServiceCities, validServiceCities } from "../src/domain/service-cities";
import { registrationLocations, registrationPhysicalZips } from "../src/data/contractor-registration-geography";
import { countyById } from "../src/domain/us-area";
import { validSpecialties } from "../src/domain/professional-specialties";
import { Attachments } from "../server/files/attachments";
import "../server/config/env";
import { pilotRoutes } from "../server/pilot/routes";
import {
  createServer,
  type ServerResponse,
  type IncomingMessage,
} from "node:http";
import { resolve, dirname } from "node:path";
import { z } from "zod";
import { createSeed } from "../src/data/seed";
import { upgradeSeed } from "../src/data/seed-migration";
import { reducer } from "../src/domain/store";
import { stateSchema, hasValidRelations } from "../src/domain/schema";
import {
  projectPlan,
  projectUpdate,
  projectDeliverable,
} from "../src/domain/project-tracking";
import type { DemoState } from "../src/domain/types";
import { Database } from "../server/database/database";
import { seedPublicVerificationBadgeSamples, seedVerificationBadgeSamples, seedWorkspaceSamples } from "../server/database/sample-workspace";
import { seedSaasSamples } from "../server/database/sample-saas";
import { seedAdvertisingSamples, seedDirectoryCarouselSamples } from "../server/database/sample-advertising";
import { seedSeoOverviewSamples } from "../server/database/sample-seo-overview";
import { seedSupportSamples } from "../server/database/sample-support";
import { seedIntegrationSamples } from "../server/database/sample-integrations";
import { seedSecuritySamples } from "../server/database/sample-security";
import { seedConfigurationSamples } from "../server/database/sample-configuration";
import { seedAdminCrmSamples } from "../server/database/sample-admin-crm";
import { seedPublicProfileSamples } from "../server/database/sample-public-profile";
import { adminCrmRoute } from "../server/auth/admin-crm";
import { pruneSecurityEvents, recordLogin, securityDashboard } from "../server/security/dashboard";
import { integrationRegistryRoute, runScheduledIntegrationSamples } from "../server/auth/integration-registry";
import { Accounts, SecondFactorError } from "../server/auth/accounts";
import { contractorSettingsRoute } from "../server/auth/contractor-settings";
import { adminOperationsRoute, publicCampaigns, readAdminOperations, submitReviewReport } from "../server/auth/admin-operations";
import { platformRolesRoute } from "../server/auth/platform-roles";
import { adminCredentials, reviewRecord, saveCredentialReviews } from "../server/auth/admin-credentials";
import { platformRequestAllowed } from "../server/security/platform-access";
import { teamRoutes } from "../server/auth/team-routes";
import { teamCanRequest } from "../server/security/contractor-access";
import { services, catalogCounties, categoryAvailable, serviceAvailable } from "../src/data/catalog";
import { operationTerritory } from "../server/auth/coverage-network";
import { coversRequestLocation, resolveTerritory, territoryAllowsCategory } from "../src/domain/coverage-network";
import { cityLocation } from "../src/domain/geography";
import { randomUUID } from "node:crypto";
import { socialLinksSchema } from "../src/domain/social-links";
import { profileDetails } from "../src/domain/public-profile";
import {
  budgetInput,
  measurementInput,
  partInput,
  valuationInput,
} from "../src/domain/estimating";
import { quoteInputSchema } from "../src/domain/quote-input";
import { automaticLead } from "../server/auth/lead-distribution";
import type { LeadRules } from "../src/domain/lead-distribution";
import { visibleState } from "../server/security/visibility";
import { RateLimit } from "../server/security/rate-limit";
import type { AuthUser } from "../src/auth/types";
import {
  GoogleBusiness,
  googleConfiguration,
} from "../server/google/business-profile";
import { seoRoutes } from "../server/seo/routes";
import { localSeoRoutes } from "../server/local-seo/routes";
import { serpApiConfigured } from "../server/local-seo/serpapi";
import { catalogRoutes, loadStoredCatalog } from "../server/catalog";
import { contractorEstimateRoutes } from "../server/contractor-estimates";
import { contractorLeadRoute } from "../server/contractor-leads";
import { stripeWebhook } from "../server/contractor-checkout";
import { aiRoutes, createAiAssistant } from "../server/ai/routes";

const port = Number(process.env.SERVINEXO_API_PORT || 5190);
const file = resolve(
  process.env.SERVINEXO_STATE_FILE || ".local/demo-state.json",
);
const database = new Database(
  resolve(process.env.DATABASE_DIR || file.replace(/\.json$/, ".pgdata")),
);
await database.initialize();
await loadStoredCatalog(database);
await database.importLegacy(file);
const closedAccounts = await database.sql.query<{
  namespace: string;
  id: string;
  professional_id: string | null;
}>("SELECT namespace,id,professional_id FROM closed_account");
const accounts = new Accounts(
  database,
  await database.loadAccounts(),
  closedAccounts.rows,
);
await accounts.loadTeamRules();
await accounts.loadPlatformRoles();
await accounts.loadSessions();
function withdrawClosedProfiles(session: string, state: DemoState) {
  for (const p of state.professionals)
    if (accounts.retiredProfile(session, p.id)) p.publication = "draft";
  return state;
}
await accounts.seed("default");
const assistant = createAiAssistant(database, port);
const origins = new Set([
  process.env.SERVINEXO_WEB_ORIGIN || "http://127.0.0.1:5175",
  process.env.SERVINEXO_CONTRACTOR_ORIGIN || "http://127.0.0.1:5180",
  process.env.SERVINEXO_ADMIN_ORIGIN || "http://127.0.0.1:5181",
]);
const states = await database.loadStates();
for (const [session, state] of states) {
  if (state.territory) continue;
  const operations = await readAdminOperations(database, session);
  if (operations.coverage || operations.zips.length) state.territory = operationTerritory(operations);
}
function stateFor(session: string) {
  return states.get(session) || withdrawClosedProfiles(session, createSeed());
}
for (const [session, state] of states) {
  const upgraded = upgradeSeed(state);
  withdrawClosedProfiles(session, upgraded);
  if (upgraded !== state) {
    await database.saveState(session, upgraded);
    states.set(session, upgraded);
  }
}
async function seoState(namespace: string) {
  if (!states.has(namespace)) {
    const state = stateFor(namespace);
    states.set(namespace, state);
    await database.saveState(namespace, state);
  }
  return states.get(namespace)!;
}
const uploads = resolve(process.env.UPLOAD_DIR || resolve(dirname(file), "uploads"));
if (process.env.NODE_ENV !== "production" && accounts.ownerName("default", "demo-owner") &&
    !accounts.retiredProfile("default", "ruiz")) {
  const original = stateFor("default");
  const sample = await seedWorkspaceSamples(database, "default", original, uploads);
  if (sample !== original) {
    sample.territory = operationTerritory(await readAdminOperations(database, "default"));
    states.set("default", sample);
    await accounts.loadPlatformRoles();
  }
  await seedSaasSamples(database, "default");
  await seedAdvertisingSamples(database, "default");
  await seedDirectoryCarouselSamples(database, "default");
  await seedSeoOverviewSamples(database, "default");
  await seedSupportSamples(database, "default");
  await seedIntegrationSamples(database, "default");
  await seedSecuritySamples(database, "default");
  await seedConfigurationSamples(database, "default");
  await seedAdminCrmSamples(database, "default");
  states.set("default", await seedPublicProfileSamples(database, "default", stateFor("default")));
  states.set("default", await seedVerificationBadgeSamples(database, "default", stateFor("default"), uploads));
  states.set("default", await seedPublicVerificationBadgeSamples(database, "default", stateFor("default"), uploads));
  stateFor("default").territory = operationTerritory(await readAdminOperations(database, "default"));
}
const integrationTimer = setInterval(() => {
  void runScheduledIntegrationSamples(database).catch(() => console.error("Falló el programador de integraciones de demostración."));
}, 60_000);
integrationTimer.unref();
const securityCleanup = () => void pruneSecurityEvents(database).catch(() => console.error("No se pudo aplicar la retención de eventos de seguridad."));
securityCleanup();
const securityTimer = setInterval(securityCleanup, 24 * 3_600_000);
securityTimer.unref();
const attachments = new Attachments(database, uploads);
const google = new GoogleBusiness(database);
await google.purgeCachedProfiles();
const googleCacheCleanup = setInterval(() => {
  void google.purgeCachedProfiles().catch(() => {});
}, 3600000);
googleCacheCleanup.unref();
const googleHealthTimer = setInterval(() => {
  void google.monitor().catch(console.error);
}, 60000);
googleHealthTimer.unref();
const streams = new Map<
  string,
  Set<{ res: ServerResponse; token: string; professional?: string; teamKey?: string }>
>();
const streamTickets = new Map<
  string,
  { token: string; session: string; expires: number; professional?: string }
>();
const rateLimit = new RateLimit();
const registrationEnabled =
  process.env.HOME_CONNECT_REGISTRATION_ENABLED !== "false" &&
  (process.env.NODE_ENV !== "production" ||
    Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM));
const portalTransfers = new Map<string, { namespace: string; token: string; target: "contractor" | "web"; expires: number }>();
function createPortalTransfer(namespace: string, token: string, target: "contractor" | "web") {
  const now = Date.now();
  for (const [id, transfer] of portalTransfers)
    if (transfer.expires <= now) portalTransfers.delete(id);
  const handoff = randomUUID();
  portalTransfers.set(handoff, { namespace, token, target, expires: now + 60_000 });
  return { handoff };
}
function viewUser(user: AuthUser | null, professional?: string) {
  if (
    user?.demo &&
    user.role === "contractor" &&
    professional &&
    !professional.startsWith("pro-") &&
    process.env.NODE_ENV !== "production"
  )
    return { ...user, professionalId: professional };
  return user;
}
const text = z.string().max(5000);
const value = z
  .object({
    type: z.enum([
      "request",
      "proposal",
      "part",
      "measurement",
      "budget",
      "valuation",
      "proposalReview",
      "accept",
      "cancel",
      "milestone",
      "projectPlan",
      "projectUpdate",
      "projectDeliverable",
      "favorite",
      "message",
      "readMessages",
      "reviewInvite",
      "invoiceNotice",
      "credential",
      "review",
      "requestVip",
      "vip",
      "publication",
      "profile",
      "material",
      "member",
      "reset",
    ]),
    actor: z.enum([
      "visitor",
      "owner",
      "contractor",
      "supplier",
      "business",
      "ally",
      "admin",
    ]),
    actingProfessional: text,
    id: text,
    at: z.string().datetime(),
  })
  .passthrough();
const fields: Record<string, z.ZodType> = {
  request: z.object({ value: quoteInputSchema }),
  proposal: z.object({
    value: z.object({
      requestId: text,
      amount: z.number().positive(),
      days: z.number().int().positive(),
      description: text,
    }),
  }),
  part: z.object({
    partId: z.string().min(1).max(100).optional(),
    value: partInput,
  }),
  measurement: z.object({ value: measurementInput }),
  budget: z.object({ value: budgetInput }),
  valuation: z.object({ value: valuationInput }),
  proposalReview: z.object({proposalId:text,decision:z.enum(["changes","reject"]),note:z.string().trim().min(1).max(1600)}),
  accept: z.object({ proposalId: text }),
  cancel: z.object({ requestId: text }),
  milestone: z.object({ projectId: text, milestoneId: text }),
  projectPlan: z.object({ projectId: text, value: projectPlan }),
  projectUpdate: z.object({ projectId: text, updateId: z.uuid().optional(), value: projectUpdate }),
  projectDeliverable: z.object({ projectId: text, value: projectDeliverable }),
  favorite: z.object({ professionalId: text }),
  message: z.object({ professionalId: text, ownerId: text.optional(), text: z.string().trim().min(1).max(5000) }),
  readMessages: z.object({ ids: z.array(text).min(1).max(250) }),
  reviewInvite: z.object({ projectId: text, language: z.enum(["es", "en"]) }),
  invoiceNotice: z.object({ projectId: text, invoiceId: z.uuid(), number: z.string().max(80), language: z.enum(["es", "en"]) }),
  credential: z.object({ credentialId: text, reference: text }),
  review: z.object({
    professionalId: text,
    credentialId: text,
    status: z.enum(["verified", "rejected"]),
    note: text,
    revision: z.iso.datetime().optional(),
  }),
  requestVip: z.object({}),
  vip: z.object({ professionalId: text, enabled: z.boolean() }),
  publication: z.object({ professionalId: text }),
  profile: z.object({
    socialLinks: socialLinksSchema.optional(),
    publicProfile: profileDetails.optional(),
    years: z.number().int().min(0).max(100).optional(),
    categoryId: z.string().max(100).optional(),
    secondaryCategoryIds: z.array(z.string().max(100)).max(100).optional(),
    subcategoryIds: z.array(z.string().max(100)).max(250).optional(),
    serviceIds: z.array(z.string().max(100)).max(100).optional(),
    name: text,
    city: text,
    coverage: z.array(text),
    coverageCityIds: z.array(z.string().max(100)).max(100).optional(),
    bio: text,
    language: z.enum(["es", "en"]),
    location: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        precision: z.enum(["city", "public"]),
      })
      .nullable()
      .optional(),
  }),
  material: z.object({
    value: z.object({
      name: text,
      unit: text,
      stock: z.number().int().nonnegative(),
      price: z.number().nonnegative(),
    }),
    materialId: text.optional(),
  }),
  member: z.object({ value: z.object({ name: text, specialty: text }) }),
  reset: z.object({}),
};
async function persist(session: string) {
  const state = states.get(session);
  if (state) await database.saveState(session, state);
}
const releaseTimers = new Map<string, ReturnType<typeof setTimeout>>();
function scheduleRelease(session: string, state: DemoState) {
  clearTimeout(releaseTimers.get(session));
  releaseTimers.delete(session);
  const now = Date.now();
  let next = Infinity;
  for (const r of state.requests) {
    if (r.status !== "open" || !r.publicAt) continue;
    const release = Date.parse(r.publicAt);
    if (release > now) next = Math.min(next, release);
  }
  if (Number.isFinite(next))
    releaseTimers.set(
      session,
      setTimeout(() => {
        const latest = states.get(session);
        if (latest) publish(session, latest);
      }, next - now),
    );
}
for (const [session, state] of states) scheduleRelease(session, state);
function accessKey(viewer: AuthUser | null) {
  return viewer?.team || viewer?.platformAccess
    ? JSON.stringify([viewer.name, viewer.team, viewer.teamAccess, viewer.platformAccess]) : undefined;
}
function publish(session: string, state: DemoState) {
  scheduleRelease(session, state);
  for (const stream of streams.get(session) || []) {
    const viewer = accounts.user(session, stream.token);
    if (stream.token && !viewer) {
      if (stream.teamKey) stream.res.write("event: team-access\ndata: {}\n\n");
      stream.res.end();
      continue;
    }
    if (viewer?.team || viewer?.platformAccess) {
      const teamKey = accessKey(viewer);
      if (stream.teamKey !== teamKey) stream.res.write("event: team-access\ndata: {}\n\n");
      stream.teamKey = teamKey;
    }
    stream.res.write(
      `data: ${JSON.stringify(visibleState(state, viewUser(viewer, stream.professional), (id) => accounts.ownerName(session, id)))}\n\n`,
    );
  }
}
let mutationTail = Promise.resolve();
async function handle(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  if (origin && !origins.has(origin)) {
    res.writeHead(403);
    res.end();
    return;
  }
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname.startsWith("/api/auth/")) res.setHeader("Cache-Control", "no-store");
  const session = url.searchParams.get("session") || "default";
  const token = req.headers.authorization?.replace(/^Bearer /, "") || "";
  let user = accounts.user(session, token);
  const selectedUser = viewUser(
    user,
    url.searchParams.get("professional") || undefined,
  );
  const send = (status: number, data: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (
    !/^[a-zA-Z0-9_-]{1,80}$/.test(session) ||
    session.startsWith("__") ||
    (process.env.NODE_ENV === "production" && session !== "default")
  ) {
    send(400, { error: "Invalid demo session" });
    return;
  }
  if (
    await aiRoutes({
      req,
      res,
      url,
      assistant,
      user,
      session,
      state: () =>
        visibleState(stateFor(session), user, (id) => accounts.ownerName(session, id)),
      ip: req.socket.remoteAddress || "",
    })
  )
    return;
  const teamPath = url.pathname === "/api/contractor/team";
  const adminPath = url.pathname === "/api/admin/operations";
  const platformRolesPath = url.pathname === "/api/admin/roles";
  const adminCredentialsPath = url.pathname === "/api/admin/credentials";
  const integrationPath = url.pathname === "/api/integrations/registry";
  const securityPath = url.pathname === "/api/admin/security-overview";
  const crmPath = url.pathname === "/api/admin/crm";
  const integrations = (method: "GET" | "POST", body?: unknown) => {
    const google = googleConfiguration();
    const smtp = !!process.env.SMTP_HOST && !!process.env.SMTP_FROM;
    const indexing = process.env.SEO_INDEXING_ENABLED === "true" && !!process.env.PUBLIC_SITE_URL?.startsWith("https://");
    const serp = serpApiConfigured();
    const stripe = !!process.env.STRIPE_SECRET_KEY;
    res.setHeader("Cache-Control", "no-store");
    return integrationRegistryRoute(method, body, user, session, database, {
      google: { ready: google.configured, label: google.configured ? "Listo para autorizar" : "Pendiente de Google Cloud", details: google.missing.join(", ") || "Requiere autorización del titular de la ficha." },
      serpApi: { ready: serp, label: serp ? "Credencial configurada" : "Pendiente de credencial", details: "Consultas desde el Centro SEO local." },
      email: { ready: smtp && !accounts.email.local, label: accounts.email.local ? "Buzón local de pruebas" : smtp ? "SMTP configurado" : "Pendiente de SMTP", details: accounts.email.local ? "Entrega local de demostración." : "Configuración de entrega desde el servidor." },
      seo: { ready: indexing, label: indexing ? "Indexación habilitada" : "Preparación · noindex", details: process.env.PUBLIC_SITE_URL || process.env.SERVINEXO_WEB_ORIGIN || "http://127.0.0.1:5175" },
      stripe: { ready: stripe, label: stripe ? "Credencial configurada" : "Pendiente de credencial", details: "El cobro requiere una cuenta de cobro del contratista." },
    }, send);
  };
  const credentialsRoute = (method: "GET" | "POST", body?: unknown) =>
    adminCredentials({ method, body, professionalId: url.searchParams.get("professional") || "",
      user, namespace: session, db: database, state: stateFor(session), send,
      publish: (next) => { states.set(session, next); publish(session, next); } });
  const platformRoute = (method: "GET" | "POST", body?: unknown) =>
    platformRolesRoute({ method, body, user, namespace: session, db: database, accounts, send });
  const adminRoute = (method: "GET" | "POST", body?: unknown) =>
    adminOperationsRoute(method, body, accounts.user(session,token), token, session, database, accounts, stateFor(session), send,
      (next) => { states.set(session,next); publish(session,next); });
  const settingsPath = url.pathname === "/api/auth/contractor-settings";
  const settingsRoute = (method: "GET" | "POST", body?: unknown) => contractorSettingsRoute({
    method, body, user: accounts.user(session, token), token, namespace: session, state: stateFor(session), accounts, db: database, google, send,
    publish: (next) => { states.set(session, next); publish(session, next); },
  });
  const denyTeamAccess = (method: string, body?: unknown) => {
    if (teamCanRequest(accounts.user(session, token), url.pathname, method, body)) return false;
    send(403, { error: "Tu rol no tiene permiso para esta operación." });
    return true;
  };
  if (req.method === "GET" && denyTeamAccess("GET")) return;
  if (req.method === "GET" && !platformRequestAllowed(user, url.pathname, "GET")) {
    send(403, { error: "Tu rol no tiene permiso para esta consulta." }); return;
  }
  if (req.method === "GET" && platformRolesPath) { await platformRoute("GET"); return; }
  if (req.method === "GET" && integrationPath) { await integrations("GET"); return; }
  if (req.method === "GET" && crmPath) {
    await adminCrmRoute("GET", undefined, user, session, database, accounts, stateFor(session), send);
    return;
  }
  if (req.method === "GET" && securityPath) {
    await securityDashboard("GET", undefined, database, accounts, session, user, send);
    return;
  }
  if (req.method === "GET" && adminCredentialsPath) { await credentialsRoute("GET"); return; }
  if (req.method === "GET" && adminPath) { res.setHeader("Cache-Control", "no-store"); await adminRoute("GET"); return; }
  if (req.method === "GET" && url.pathname === "/api/public/marketplace") {
    const requestedPlacement = url.searchParams.get("placement");
    const placement = requestedPlacement === "directory" || requestedPlacement === "home" ? requestedPlacement : "marketplace";
    send(200, await publicCampaigns(database, session, stateFor(session), url.searchParams.get("location") ?? "", placement)); return;
  }
  if (req.method === "GET" && settingsPath) { await settingsRoute("GET"); return; }
  if (req.method === "GET" && teamPath) {
    await teamRoutes("GET", undefined, user, session, accounts, send, () => {});
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/local-seo/users") {
    if (user?.role !== "admin") {
      send(403, { error: "Acceso administrativo requerido." });
      return;
    }
    send(200, accounts.seoUsers(session));
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/catalog") {
    await catalogRoutes("GET", undefined, database, user, send);
    return;
  }
  const isEstimateRoute = [
    "/api/contractor/estimates",
    "/api/owner/estimate",
  ].includes(url.pathname);
  const estimateRoute = async (method: "GET" | "POST", body?: unknown) =>
    contractorEstimateRoutes(
      url.pathname,
      method,
      body,
      database,
      accounts.user(session, token),
      session,
      stateFor(session),
      send,
      async (next) => {
        await database.saveState(session, next);
        states.set(session, next);
        publish(session, next);
      },
      url.searchParams.get("project") || "",
    );
  if (isEstimateRoute && req.method === "GET" && (await estimateRoute("GET")))
    return;
  const leadsRoute = async (method: "GET" | "POST", body?: unknown) => {
    const professional = url.searchParams.get("professional");
    if (professional && professional !== selectedUser?.professionalId) {
      send(403, { error: "Solo puedes consultar los leads de tu perfil." });
      return;
    }
    await contractorLeadRoute(
      method,
      body,
      database,
      selectedUser,
      session,
      stateFor(session),
      (id) => accounts.ownerName(session, id),
      send,
    );
  };
  if (url.pathname === "/api/contractor/leads" && req.method === "GET") {
    await leadsRoute("GET");
    return;
  }
  if (
    req.method === "GET" &&
    url.pathname.startsWith("/api/local-seo/") &&
    (await localSeoRoutes(
      url.pathname,
      "GET",
      url.searchParams,
      undefined,
      database,
      user,
      session,
      await seoState(session),
      send,
    ))
  )
    return;
  if (
    req.method === "GET" &&
    (await pilotRoutes(
      url.pathname,
      req.method,
      url.searchParams,
      undefined,
      database,
      user,
      session,
      stateFor(session),
      send,
      (id) => accounts.ownerName(session, id),
    ))
  )
    return;
  if (
    req.method === "GET" &&
    (await attachments.route(
      url.pathname,
      req.method || "GET",
      url.searchParams,
      undefined,
      res,
      user,
      session,
      stateFor(session),
      send,
      async (next) => {
        states.set(session, next);
        await persist(session);
        publish(session, next);
      },
    ))
  )
    return;
  if (req.method === "GET" && url.pathname === "/health") {
    send(200, {
      status: "ok",
      service: "servinexo-demo-api",
      database: "postgresql-pglite",
    });
    return;
  }
  if (
    req.method === "GET" &&
    [
      "/api/admin/county-registrations",
      "/api/public/county-registrations",
    ].includes(url.pathname)
  ) {
    if (
      url.pathname === "/api/admin/county-registrations" &&
      user?.role !== "admin"
    ) {
      send(403, { error: "Acceso administrativo requerido." });
      return;
    }
    const { rows } = await database.sql.query<{
      county: string;
      customers: number;
      contractors: number;
    }>(
      `SELECT data->>'registrationCounty' AS county,
         count(*) FILTER (WHERE data->>'role'='owner')::int AS customers,
         count(*) FILTER (WHERE data->>'role'='contractor')::int AS contractors
       FROM res_users WHERE namespace=$1 AND data->>'demo'='false'
       GROUP BY data->>'registrationCounty'`,
      [session],
    );
    send(
      200,
      registrationCounties.map(
        (county) =>
          rows.find((row) => row.county === county) ?? {
            county,
            customers: 0,
            contractors: 0,
          },
      ),
    );
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/integrations/status") {
    if (user?.role !== "admin") {
      send(403, { error: "Acceso administrativo requerido." });
      return;
    }
    send(200, {
      google: googleConfiguration(),
      serpApi: { configured: serpApiConfigured() },
      email: {
        mode: accounts.email.local ? "local" : "smtp",
        configured: !!process.env.SMTP_HOST && !!process.env.SMTP_FROM,
      },
      seo: {
        origin:
          process.env.PUBLIC_SITE_URL ||
          process.env.SERVINEXO_WEB_ORIGIN ||
          "http://127.0.0.1:5175",
        indexingEnabled:
          process.env.SEO_INDEXING_ENABLED === "true" &&
          !!process.env.PUBLIC_SITE_URL?.startsWith("https://"),
      },
    });
    return;
  }
  if (
    req.method === "GET" &&
    (await seoRoutes(
      req,
      res,
      url,
      database,
      stateFor(url.pathname.startsWith("/api/") ? session : "default"),
      user,
      url.pathname.startsWith("/api/") ? session : "default",
      send,
    ))
  )
    return;
  if (
    req.method === "GET" &&
    (await google.route(req, res, url, user, session, send))
  )
    return;
  if (req.method === "GET" && url.pathname === "/api/meta/tables") {
    const result = await database.sql.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY table_name",
    );
    send(200, { tables: result.rows.map((row) => row.table_name) });
    return;
  }
  if(req.method==="GET" && url.pathname==="/api/auth/security"){
    if(user?.role!=="owner"){send(403,{error:"Acceso restringido."});return;}
    send(200,accounts.security(session,user.id,token));return;
  }
  if (req.method === "GET" && url.pathname === "/api/auth/registration-status") {
    res.setHeader("Cache-Control", "no-store");
    send(200, { enabled: registrationEnabled });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/auth/me") {
    send(
      user ? 200 : 401,
      user ? { user } : { error: "La sesión ha caducado. Inicia sesión." },
    );
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/auth/local-inbox") {
    if (!user || !accounts.email.local) {
      send(404, { error: "Buzón local no disponible." });
      return;
    }
    const invited = url.searchParams.get("user");
    if (
      invited &&
      (user.role !== "admin" ||
        !accounts.seoUsers(session).some((account) => account.id === invited))
    ) {
      send(403, { error: "Invitación no disponible." });
      return;
    }
    send(200, {
      messages: await accounts.email.localInbox(session, invited || user.id),
    });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/demo/events") {
    const ticket = url.searchParams.get("ticket");
    const grant = ticket ? streamTickets.get(ticket) : undefined;
    if (
      ticket &&
      (!grant || grant.session !== session || grant.expires < Date.now())
    ) {
      send(401, { error: "La autorización del canal venció." });
      return;
    }
    if (ticket) streamTickets.delete(ticket);
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      Connection: "keep-alive",
    });
    res.write(": connected\n\n");
    const clients = streams.get(session) || new Set();
    const viewer = accounts.user(session, grant?.token || "");
    const channel = {
      res,
      token: grant?.token || "",
      professional: grant?.professional,
      teamKey: accessKey(viewer),
    };
    clients.add(channel);
    streams.set(session, clients);
    if (states.has(session))
      res.write(
        `data: ${JSON.stringify(visibleState(states.get(session)!, viewUser(viewer, channel.professional), (id) => accounts.ownerName(session, id)))}\n\n`,
      );
    const keepAlive = setInterval(() => res.write(": keepalive\n\n"), 15000);
    req.on("close", () => {
      clearInterval(keepAlive);
      clients.delete(channel);
    });
    return;
  }
  if (req.method !== "POST") {
    send(404, { error: "Not found" });
    return;
  }
  const previousMutation = mutationTail;
  let releaseMutation!: () => void;
  mutationTail = new Promise<void>((resolve) => {
    releaseMutation = resolve;
  });
  await previousMutation;
  try {
    if (user && !accounts.user(session, token)) {
      send(401, { error: "Tu sesión ha finalizado." });
      return;
    }
    const chunks: Buffer[] = [];
    let bodyLength = 0;
    for await (const chunk of req) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bodyLength += bytes.length;
      if (
        bodyLength > (["/api/files", "/api/files/credentials"].includes(url.pathname) ? 8_000_000 : 2_000_000)
      ) {
        send(413, { error: "Payload too large" });
        return;
      }
      chunks.push(bytes);
    }
    const bytes = Buffer.concat(chunks, bodyLength);
    if (url.pathname === "/api/stripe/webhook") {
      const status = await stripeWebhook(
        database,
        bytes,
        req.headers["stripe-signature"],
      );
      send(status, { received: status === 200 });
      return;
    }
    const body = bytes.toString("utf8");
    const data = body ? JSON.parse(body) : {};
    const currentUser = accounts.user(session, token);
    if (user && !currentUser) {
      send(401, { error: "Tu sesión ha finalizado." }); return;
    }
    user = currentUser;
    if (!platformRequestAllowed(user, url.pathname, "POST", data)) {
      send(403, { error: "Tu rol no tiene permiso para esta operación." }); return;
    }
    if (platformRolesPath) {
      if (!rateLimit.allow(session + ":platform-roles:" + (user?.id ?? req.socket.remoteAddress), 60)) {
        send(429, { error: "Demasiadas operaciones de acceso. Intenta más tarde." }); return;
      }
      await platformRoute("POST", data);
      if (user?.role === "admin" && !user.platformAccess) publish(session, stateFor(session));
      return;
    }
    if (denyTeamAccess("POST", data)) return;
    if (adminPath) {
      res.setHeader("Cache-Control", "no-store");
      if (["begin-mfa", "enable-mfa", "disable-mfa", "password", "invitation-link"].includes(data?.action) &&
        !rateLimit.allow(session + ":admin-security:" + user?.id + ":" + req.socket.remoteAddress, 20)) {
        send(429, { error: "Demasiados intentos. Espera antes de volver a intentar." }); return;
      }
      await adminRoute("POST", data); return;
    }
    if (user?.role === "admin" && process.env.NODE_ENV === "production" && !user.mfaEnabled &&
      !url.pathname.startsWith("/api/auth/") && !["/api/demo/bootstrap","/api/demo/stream-ticket"].includes(url.pathname)) {
      send(403, { error: "Activa MFA desde Seguridad para realizar cambios administrativos." }); return;
    }
    if (adminCredentialsPath) { await credentialsRoute("POST", data); return; }
    if (integrationPath) { await integrations("POST", data); return; }
    if (crmPath) {
      await adminCrmRoute("POST", data, user, session, database, accounts, stateFor(session), send);
      return;
    }
    if (securityPath) {
      await securityDashboard("POST", data, database, accounts, session, user, send);
      return;
    }
    if (url.pathname === "/api/reviews/report") {
      if (!rateLimit.allow(session + ":review-report:" + user?.id + ":" + req.socket.remoteAddress, 12)) {
        send(429, { error: "Demasiadas denuncias en poco tiempo." }); return;
      }
      await submitReviewReport(database,session,user,data,send); return;
    }
    if (teamPath) {
      await teamRoutes("POST", data, user, session, accounts, send, () => publish(session, stateFor(session)));
      return;
    }
    if (url.pathname === "/api/contractor/leads") {
      await leadsRoute("POST", data);
      return;
    }
    if (url.pathname === "/api/catalog") {
      await catalogRoutes("POST", data, database, user, send);
      return;
    }
    if (
      ["/api/local-seo/serp-lookup", "/api/local-seo/serp-scan"].includes(
        url.pathname,
      )
    ) {
      const state = await seoState(session);
      // These operations insert observations only and may wait on the provider.
      releaseMutation();
      await localSeoRoutes(
        url.pathname,
        "POST",
        url.searchParams,
        data,
        database,
        user,
        session,
        state,
        send,
      );
      return;
    }
    if (isEstimateRoute && (await estimateRoute("POST", data))) return;
    if (url.pathname === "/api/local-seo/event") {
      const input = z
        .object({
          id: z.string().uuid(),
          professionalId: z.string().max(100),
          kind: z.enum(["profile_view", "website_click", "contact_click"]),
        })
        .parse(data);
      const person = stateFor(session).professionals.find(
        (person) =>
          person.id === input.professionalId &&
          person.publication === "published",
      );
      if (!person) {
        send(404, { error: "Perfil no disponible." });
        return;
      }
      if (
        !rateLimit.allow(
          `seo-events:${session}:${req.socket.remoteAddress}:${person.id}:${input.kind}`,
          120,
        )
      ) {
        send(429, { error: "Demasiados eventos." });
        return;
      }
      await database.sql.query(
        "INSERT INTO local_seo_event(namespace,id,professional_id,kind,created_at) VALUES($1,$2,$3,$4,now()) ON CONFLICT DO NOTHING",
        [session, input.id, person.id, input.kind],
      );
      send(200, { ok: true });
      return;
    }
    if (url.pathname === "/api/local-seo/users") {
      if (user?.role !== "admin") {
        send(403, { error: "Acceso administrativo requerido." });
        return;
      }
      const input = z
        .object({
          id: z.string().uuid().optional(),
          name: z.string().trim().min(2).max(200),
          email: z.email(),
          seoAccess: z.object({
            professionalIds: z.array(z.string()).max(2000),
            manageDirectories: z.boolean(),
            exportReports: z.boolean(),
          }),
        })
        .parse(data);
      const current = stateFor(session);
      if (
        !input.id &&
        process.env.NODE_ENV === "production" &&
        (!process.env.SMTP_HOST || !process.env.SMTP_FROM)
      ) {
        send(503, {
          error: "Configura el correo SMTP antes de invitar al equipo SEO.",
        });
        return;
      }
      if (
        input.seoAccess.professionalIds.some(
          (id) => !current.professionals.some((p) => p.id === id),
        )
      ) {
        send(400, { error: "Hay contratistas inexistentes en la asignación." });
        return;
      }
      try {
        send(200, await accounts.saveSeoUser(session, input, user.id));
      } catch (error) {
        send(400, { error: (error as Error).message });
      }
      return;
    }
    if (
      url.pathname.startsWith("/api/local-seo/") &&
      (await localSeoRoutes(
        url.pathname,
        "POST",
        url.searchParams,
        data,
        database,
        user,
        session,
        await seoState(session),
        send,
      ))
    )
      return;
    if (
      await attachments.route(
        url.pathname,
        req.method || "POST",
        url.searchParams,
        data,
        res,
        user,
        session,
        stateFor(session),
        send,
        async (next, saveRelated) => {
          await database.saveState(session, next, saveRelated);
          states.set(session, next);
          publish(session, next);
        },
      )
    )
      return;
    if (
      await pilotRoutes(
        url.pathname,
        req.method || "POST",
        url.searchParams,
        data,
        database,
        user,
        session,
        stateFor(session),
        send,
        (id) => accounts.ownerName(session, id),
      )
    )
      return;
    if (await google.route(req, res, url, user, session, send, data)) return;
    if (
      await seoRoutes(
        req,
        res,
        url,
        database,
        stateFor(session),
        user,
        session,
        send,
        data,
      )
    )
      return;
    if (
      url.pathname.startsWith("/api/auth/") &&
      url.pathname !== "/api/auth/logout" &&
      !rateLimit.allow(
        `${session}:${req.socket.remoteAddress}:${url.pathname}:${String(data.email || user?.id || "")}`,
      )
    ) {
      if (url.pathname === "/api/auth/login")
        await recordLogin(database, session, "blocked", data.application, req.socket.remoteAddress);
      send(429, { error: "Demasiados intentos. Espera unos minutos." });
      return;
    }
    if (settingsPath) { await settingsRoute("POST", data); return; }
    if (url.pathname === "/api/demo/stream-ticket") {
      if (!user) {
        send(401, { error: "Inicia sesión." });
        return;
      }
      for (const [key, value] of streamTickets)
        if (value.expires < Date.now()) streamTickets.delete(key);
      const ticket = randomUUID();
      streamTickets.set(ticket, {
        token,
        session,
        expires: Date.now() + 60000,
        professional: selectedUser?.professionalId,
      });
      send(200, { ticket });
      return;
    }
    if(url.pathname==="/api/auth/owner-settings" || url.pathname==="/api/auth/revoke-others"){
      if(user?.role!=="owner"){send(403,{error:"Acceso restringido."});return;}
      if(url.pathname.endsWith("revoke-others")){send(200,await accounts.revokeOtherSessions(session,user.id,token));return;}
      const {name,...settings}=z.object({name:z.string().trim().min(2).max(100).optional(),phone:z.string().trim().max(32).optional(),area:z.string().trim().max(160).optional(),language:z.enum(["es","en"]).optional(),timeZone:z.string().max(90).refine(v=>{try{new Intl.DateTimeFormat("en",{timeZone:v});return true}catch{return false}}).optional(),notices:z.object({message:z.boolean(),proposal:z.boolean()}).optional()}).strict().parse(data);
      await accounts.updateOwner(session,user.id,name,settings);send(200,{ok:true});return;
    }
    if (url.pathname === "/api/auth/resend-verification") {
      if (!user) {
        send(401, { error: "Inicia sesión." });
        return;
      }
      const language = z.enum(["es", "en"]).optional().parse(data.language);
      await accounts.resend(user, user.role === "owner" ? "web" : user.role, language);
      send(200, { ok: true });
      return;
    }
    if (url.pathname === "/api/auth/verify-email") {
      await accounts.verify(z.string().min(32).max(128).parse(data.token));
      send(200, { ok: true });
      return;
    }
    if (url.pathname === "/api/auth/forgot-password") {
      const input = z
        .object({
          email: z.string().trim().email().max(160),
          application: z.enum(["web", "contractor", "admin", "public"]),
          language: z.enum(["es", "en"]).optional(),
        })
        .parse(data);
      await accounts.forgot(session, input.email, input.application, input.language);
      send(200, { ok: true });
      return;
    }
    if (url.pathname === "/api/auth/reset-password") {
      const input = z
        .object({
          token: z.string().min(32).max(128),
          password: z
            .string()
            .min(8)
            .max(128)
            .regex(/^(?=.*[A-Za-z])(?=.*\d).+$/),
        })
        .parse(data);
      await accounts.reset(input.token, input.password);
      send(200, { ok: true });
      return;
    }
    if (url.pathname === "/api/auth/login") {
      const input = z
        .object({
          email: z.string().trim().email().max(160),
          password: z.string().min(1).max(128),
          code: z.string().trim().max(48).optional(),
          application: z.enum(["web", "contractor", "admin", "public"]),
        })
        .parse(data);
      try {
        const login = await accounts.login(session, input.email, input.password, input.application, input.code);
        const portal = input.application === "public" ? (login.user.role === "contractor" ? "contractor" : "web") : input.application;
        await recordLogin(database, session, "accepted", portal, req.socket.remoteAddress, login.user.id);
        send(200, input.application === "public" && login.user.role === "contractor"
          ? createPortalTransfer(session, login.token, "contractor") : login);
      } catch (error) {
        await recordLogin(database, session, error instanceof SecondFactorError && !input.code ? "challenge" : "rejected", input.application, req.socket.remoteAddress);
        send(401, { error: (error as Error).message, secondFactor: error instanceof SecondFactorError });
      }
      return;
    }
    if (url.pathname === "/api/auth/portal-handoff") {
      if (user?.role !== "contractor") {
        send(403, { error: "Esta cuenta no tiene acceso a esa operación." });
        return;
      }
      if (!rateLimit.allow(session + ":portal-handoff:" + user.id, 30)) {
        send(429, { error: "Demasiadas operaciones de acceso. Intenta más tarde." });
        return;
      }
      const target = z.enum(["contractor", "web"]).parse(data.target);
      send(200, createPortalTransfer(session, token, target));
      return;
    }
    if (url.pathname === "/api/auth/contractor-handoff") {
      const { handoff, target } = z.object({
        handoff: z.uuid(), target: z.enum(["contractor", "web"]).default("contractor"),
      }).parse(data);
      const transfer = portalTransfers.get(handoff);
      const contractor = transfer?.namespace === session && transfer.target === target && transfer.expires > Date.now()
        ? accounts.user(session, transfer.token) : null;
      if (!transfer || contractor?.role !== "contractor") {
        send(401, { error: "El acceso ha caducado. Inicia sesión de nuevo." });
        return;
      }
      portalTransfers.delete(handoff);
      send(200, { token: transfer.token, user: contractor });
      return;
    }
    if (url.pathname === "/api/auth/register") {
      if (!registrationEnabled) {
        send(503, {
          error:
            "El registro estará disponible cuando se configure el envío de correo. Las cuentas existentes pueden iniciar sesión.",
        });
        return;
      }
      const registration = z
        .object({
          name: z.string().trim().min(2).max(100),
          email: z.string().trim().email().max(160),
          password: z
            .string()
            .min(8)
            .max(128)
            .regex(/^(?=.*[A-Za-z])(?=.*\d).+$/),
          role: z.enum(["owner", "contractor"]),
          language: z.enum(["es", "en"]).optional(),
          marketplace: z.boolean().optional(),
          registrationCounty: z.enum(registrationCounties).optional(),
          registrationZip: z.string().regex(/^\d{5}$/).optional(),
          categoryId: z.string().optional(),
          city: z.string().trim().max(100).optional(),
          residenceCityId: z.string().max(100).optional(),
          residenceCountry: z.enum(["United States", "España"]).optional(),
          coverageCityIds: z.array(z.string().max(100)).max(100).optional(),
          secondaryCategoryIds: z.array(z.string().max(100)).max(100).optional(),
          subcategoryIds: z.array(z.string().max(100)).max(250).optional(),
        })
        .safeParse(data);
      if (!registration.success) {
        const field = String(registration.error.issues[0]?.path[0] ?? "");
        const messages: Record<string, string> = {
          name: "Ingresa el nombre de la cuenta.",
          email: "Ingresa un correo electrónico válido.",
          password: "Usa al menos 8 caracteres, una letra y un número.",
          registrationCounty: "Selecciona un condado del catálogo de Georgia.",
          registrationZip: "Selecciona un código ZIP válido.",
        };
        send(400, { field, error: messages[field] ?? "Revisa los datos del registro." });
        return;
      }
      const input = registration.data;
      let city = "";
      if (input.role === "contractor") {
        const county = input.registrationCounty ?? "";
        const zip = input.registrationZip;
        const locations = registrationLocations(county);
        if (!locations.length) {
          send(400, { field: "registrationCounty", error: "Selecciona el condado de tu sede." });
          return;
        }
        const selected = locations.find((location) => location.city === input.city);
        if ((input.city && !selected) || (!input.city && !input.registrationZip)) {
          send(400, { field: "city", error: "Selecciona una ciudad o un ZIP del condado elegido." });
          return;
        }
        const matchingZip = zip
          ? locations.filter(({ zips }) => registrationPhysicalZips(zips).includes(zip))
          : [];
        if (input.registrationZip && (!matchingZip.length || (selected && !matchingZip.includes(selected)))) {
          send(400, { field: "registrationZip", error: "Este ZIP no corresponde al condado y la ciudad seleccionados." });
          return;
        }
        if (input.residenceCountry && input.residenceCountry !== "United States") {
          send(400, { field: "registrationCounty", error: "Selecciona una sede de Georgia, Estados Unidos." });
          return;
        }
        if (!input.categoryId || !categoryAvailable(input.categoryId, input.registrationCounty)
          || input.secondaryCategoryIds?.some((id) => !categoryAvailable(id, input.registrationCounty))) {
          send(400, { field: "categoryId", error: "Selecciona especialidades disponibles en este condado." });
          return;
        }
        if (!input.coverageCityIds?.length || !validServiceCities(input.coverageCityIds)) {
          send(400, { field: "coverage", error: "Añade al menos una ciudad de cobertura válida." });
          return;
        }
        // A shared ZIP establishes the selected county, without guessing a city.
        city = selected?.city ?? (matchingZip.length === 1 ? matchingZip[0].city : countyById.get(county) ?? county);
      }
      const categoryIds = [input.categoryId, ...(input.secondaryCategoryIds ?? [])];
      const specialties = {
        categoryId: input.categoryId ?? "",
        secondaryCategoryIds: input.secondaryCategoryIds,
        subcategoryIds: input.subcategoryIds,
        serviceIds: services.filter((service) => categoryIds.includes(service.categoryId) &&
          serviceAvailable(service.id, input.registrationCounty)).map(({ id }) => id),
      };
      if (input.role === "contractor" &&
        !validSpecialties(specialties)) {
        send(400, { field: "categoryId", error: "Revisa las profesiones y subcategorías seleccionadas." });
        return;
      }
      const professionalId =
        input.role === "contractor" ? "pro-" + randomUUID() : undefined;
      try {
        const result = await accounts.register(session, input, professionalId);
        if (professionalId) {
          const state = stateFor(session);
          state.professionals.push({
            id: professionalId,
            fur: "SN-" + professionalId.slice(4, 12).toUpperCase(),
            name: input.name,
            ...specialties,
            city,
            region: "Georgia",
            country: "United States",
            location: cityLocation(city, "Georgia", "United States"),
            coverageCityIds: input.coverageCityIds,
            coverage: namesOfServiceCities(input.coverageCityIds ?? []),
            years: 0,
            rating: 0,
            img: "/images/professional-1.jpg",
            bio: {
              es: "Completa tu presentación profesional.",
              en: "Complete your professional introduction.",
            },
            publication: "draft",
            credentials: [
              {
                id: "identity",
                name: { es: "Identidad comercial", en: "Business identity" },
                status: "declared",
                reference: "",
                note: "",
              },
            ],
            portfolio: [],
          });
          states.set(session, state);
          await persist(session);
          publish(session, state);
        }
        send(201, input.marketplace && input.role === "contractor"
          ? createPortalTransfer(session, result.token, "contractor") : result);
      } catch (error) {
        send(409, { error: (error as Error).message });
      }
      return;
    }
    if (url.pathname === "/api/auth/close") {
      if (!user) {
        send(401, { error: "Inicia sesión para dar de baja tu cuenta." });
        return;
      }
      const { password, code } = z
        .object({ password: z.string().min(1).max(128), code: z.string().max(48).optional() })
        .parse(data);
      if (!(await accounts.close(session, user.id, password, code))) {
        send(403, { error: "La contraseña actual es incorrecta." });
        return;
      }
      const state = states.get(session);
      if (state) publish(session, withdrawClosedProfiles(session, state));
      send(200, { ok: true });
      return;
    }
    if (url.pathname === "/api/auth/logout") {
      await accounts.logout(session, token);
      if (user?.team) publish(session, stateFor(session));
      send(200, { ok: true });
      return;
    }
    if (url.pathname === "/api/demo/bootstrap") {
      if (!states.has(session)) {
        states.set(session, withdrawClosedProfiles(session, createSeed()));
        await persist(session);
      }
      send(
        200,
        visibleState(states.get(session)!, selectedUser, (id) =>
          accounts.ownerName(session, id),
        ),
      );
      return;
    }
    if (url.pathname === "/api/demo/commands") {
      if (!user) {
        send(401, { error: "Inicia sesión para realizar esta acción." });
        return;
      }
      const action = value.parse(data);
      if (action.type === "reset" && (!user?.demo || process.env.NODE_ENV === "production")) {
        send(403, { error: "El restablecimiento solo está disponible en demostración." }); return;
      }
      if (
        accounts.retiredProfile(session, action.actingProfessional) ||
        accounts.retiredProfile(session, action.professionalId)
      ) {
        send(409, { error: "La cuenta de este profesional está cerrada." });
        return;
      }
      const validated = fields[action.type].parse(data);
      if (action.type === "request") action.value = (validated as {value: unknown}).value;
      if (action.type === "proposal") {
        // A budget can be linked only by the authenticated estimate workflow.
        action.value = (validated as { value: unknown }).value;
      }
      if (
        !user.emailVerified &&
        ["request", "proposal", "budget", "message", "reviewInvite", "invoiceNotice"].includes(action.type)
      ) {
        send(403, {
          error: "Confirma tu correo antes de realizar esta acción.",
        });
        return;
      }
      const management = ["admin", "supplier", "business", "ally"];
      if (
        user.role === "admin"
          ? !management.includes(action.actor)
          : action.actor !== user.role
      ) {
        send(403, { error: "Esta cuenta no tiene acceso a esa operación." });
        return;
      }
      if (
        user.role === "contractor" &&
        action.actingProfessional !==
          viewUser(user, action.actingProfessional)?.professionalId
      ) {
        send(403, { error: "Solo puedes gestionar tu perfil profesional." });
        return;
      }
      const state = stateFor(session);
      if (action.type === "request") {
        const existing = state.requests.find(({ id }) => id === action.id);
        if (existing) {
          if (existing.ownerId !== user.id) {
            send(409, { error: "No se pudo guardar la solicitud." });
            return;
          }
          send(200, visibleState(state, viewUser(user, action.actingProfessional), (id) =>
            accounts.ownerName(session, id)));
          return;
        }
      }
      if (action.type === "readMessages" && user.role !== "owner" && user.role !== "contractor") {
        send(403, { error: "No tienes acceso a esta conversación." });
        return;
      }
      if (action.type === "message") {
        const contractor = state.professionals.find((person) => person.id === action.professionalId);
        const owner = user.role === "owner" ? user.id : action.ownerId;
        const relatedRequests = state.requests.filter((request) => request.ownerId === owner);
        const related = state.messages.some((message) =>
          message.professionalId === contractor?.id && (message.ownerId || "demo-owner") === owner
        ) || relatedRequests.some((request) => request.professionalId === contractor?.id ||
          state.proposals.some((proposal) => proposal.requestId === request.id && proposal.professionalId === contractor?.id));
        if (!contractor || !owner ||
          (user.role === "contractor"
            ? contractor.id !== action.actingProfessional || !related
            : user.role !== "owner" || (!related && !isMarketplaceProfessional(contractor)) ||
              (!related && contractor.publication !== "published"))) {
          send(403, { error: "No tienes acceso a esta conversación." });
          return;
        }
      }
      if (action.type === "invoiceNotice" && user.role === "contractor") {
        const project = state.projects.find((entry) => entry.id === action.projectId && entry.professionalId === action.actingProfessional);
        const proposal = state.proposals.find((entry) => entry.id === project?.proposalId);
        const estimate = proposal?.status === "accepted" && proposal.contractorEstimateId ? (await database.sql.query<{ data: import("../src/domain/contractor-estimates").Estimate }>(
          "SELECT data FROM contractor_estimate WHERE namespace=$1 AND professional_id=$2 AND id=$3",
          [session, action.actingProfessional, proposal.contractorEstimateId],
        )).rows[0]?.data : undefined;
        const invoice = estimate?.requestId === project?.requestId ? estimate?.invoices?.find((entry) => entry.id === action.invoiceId) : undefined;
        if (!invoice) {
          send(404, { error: "Factura no disponible para este proyecto." });
          return;
        }
        action.number = invoice.number;
      }
      if (action.type === "reviewInvite" && user.role === "contractor") {
        const existing = await database.sql.query(
          "SELECT id FROM rating_rating WHERE namespace=$1 AND data->>'projectId'=$2",
          [session, action.projectId],
        );
        if (existing.rows.length) {
          send(409, { error: "El proyecto ya tiene una reseña." });
          return;
        }
      }
      if (action.type === "accept" || action.type === "proposalReview" || action.type === "cancel") {
        const ownerId = user.id;
        const target =
          action.type !== "cancel"
            ? state.proposals.find((p) => p.id === action.proposalId)?.requestId
            : action.requestId;
        if (
          !state.requests.some((r) => r.id === target && r.ownerId === ownerId)
        ) {
          send(403, { error: "Esta solicitud pertenece a otra cuenta." });
          return;
        }
      }
      let vipDelay: number | undefined;
      let distribution: { rules: LeadRules; territory: ReturnType<typeof operationTerritory> } | undefined;
      if (action.type === "request") {
        const quote = action.value as z.infer<typeof quoteInputSchema>;
        const operations = await readAdminOperations(database, session);
        const territory = operationTerritory(operations);
        const place = resolveTerritory(quote.location, territory);
        const county = place.area?.county;
        if (place.blocked) { send(409, { error: "La ciudad o el ZIP está fuera de la cobertura activa." }); return; }
        const recipient = quote.professionalId && state.professionals.find((item) => item.id === quote.professionalId);
        if (recipient && territory.assignments[recipient.id] && !coversRequestLocation(recipient, quote.location, undefined, territory, quote.categoryId)) {
          send(409, { error: "El contratista no tiene asignada esa zona de cobertura." }); return;
        }
        if (!territoryAllowsCategory(place.area, quote.categoryId, territory) || !serviceAvailable(quote.serviceId, county) || (catalogCounties("service", quote.serviceId)?.length && !county)) {
          send(409, { error: "El servicio no está disponible en esa ubicación. Revisa la ciudad o el ZIP." }); return;
        }
        vipDelay = (operations.vipMinutes ?? 5) * 60_000;
        if (!recipient && operations.leadRules?.mode === "automatic")
          distribution = { rules: operations.leadRules, territory };
      }
      const next = reducer(state, {
        ...action,
        ...(vipDelay !== undefined ? { vipDelay } : {}),
        at: new Date().toISOString(),
        actorId: user.id,
      } as Parameters<typeof reducer>[1]);
      if (
        next === state &&
        ["request", "projectPlan", "projectUpdate", "projectDeliverable", "milestone", "profile", "message", "reviewInvite", "invoiceNotice", "review", "credential"].includes(action.type)
      ) {
        const errors = {
          request: "Revisa el servicio, la categoría y el destinatario de la solicitud.",
          profile: "La ficha no admite estos cambios. Revisa los servicios y las imágenes seleccionadas.",
          message: "No se pudo enviar el mensaje en esta conversación.",
          reviewInvite: "El proyecto no admite otra invitación de reseña.",
          invoiceNotice: "La factura ya se envió o el cliente no está disponible en Mensajes.",
          review: "El documento cambió o dejó de estar en revisión. Revisa su versión actual.",
          credential: "Actualiza este documento desde Licencias y seguros.",
        };
        send(409, { error: errors[action.type as keyof typeof errors] ?? "El proyecto o el hito no admite este cambio." });
        return;
      }
      if (action.type === "reset") {
        next.credentialAlertDays = state.credentialAlertDays;
        next.territory = state.territory;
        next.professionals.push(
          ...state.professionals.filter((person) =>
            person.id.startsWith("pro-"),
          ),
        );
      }
      if (distribution && next !== state) {
        const index = next.requests.findIndex(({ id }) => id === action.id);
        if (index >= 0) {
          const lead = next.requests[index];
          const assigned = await automaticLead(database, session, next, lead, distribution.territory, distribution.rules, lead.createdAt);
          if (assigned) next.requests[index] = assigned;
        }
      }
      withdrawClosedProfiles(session, next);
      if (!hasValidRelations(next)) throw Error("Invalid state transition");
      const record = action.type === "review" &&
        typeof action.professionalId === "string" && typeof action.credentialId === "string"
        ? reviewRecord(next, action.professionalId, action.credentialId, user.name)
        : undefined;
      await database.saveState(session, next, record ? (tx) => saveCredentialReviews(tx, session, [record]) : undefined);
      states.set(session, next);
      publish(session, next);
      send(
        200,
        visibleState(next, viewUser(user, action.actingProfessional), (id) =>
          accounts.ownerName(session, id),
        ),
      );
      return;
    }
    send(404, { error: "Not found" });
  } catch (error) {
    const databaseError =
      typeof error === "object" && error !== null && "code" in error;
    send(databaseError ? 500 : 400, {
      error:
        error instanceof z.ZodError
          ? "Revisa los datos enviados. La contraseña debe incluir al menos 8 caracteres, una letra y un número."
          : databaseError
            ? "No fue posible guardar los cambios. Inténtalo nuevamente."
            : error instanceof Error
              ? error.message
              : "No se pudo completar la operación.",
    });
  } finally {
    releaseMutation();
  }
}
const server = createServer((req, res) => {
  void handle(req, res).catch(() => {
    if (!res.headersSent) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({ error: "Servicio temporalmente no disponible." }),
      );
    } else res.end();
  });
});
server.listen(port, process.env.SERVINEXO_API_HOST || "127.0.0.1", () =>
  console.log(`Servinexo demo API: http://127.0.0.1:${port}`),
);
function stop() {
  clearInterval(googleCacheCleanup);
  clearInterval(googleHealthTimer);
  clearInterval(integrationTimer);
  clearInterval(securityTimer);
  for (const set of streams.values())
    for (const stream of set) stream.res.end();
  server.close(async () => {
    await database.close();
    process.exit();
  });
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
