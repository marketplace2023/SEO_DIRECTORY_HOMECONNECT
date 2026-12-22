import { test, expect, origins } from "./fixtures";
import type { Page } from "@playwright/test";
test.use({ autoLogin: false });
async function login(page: Page, email: string) {
  await page
    .getByRole("textbox", { name: "Correo electrónico", exact: true })
    .fill(email);
  await page.locator('input[name="password"]').fill("Servinexo2026!");
  await page
    .getByRole("button", { name: "Iniciar sesión", exact: true })
    .click();
}
async function register(
  page: Page,
  name: string,
  email: string,
  contractor = false,
) {
  await page
    .getByRole("textbox", {
      name: contractor ? "Nombre profesional o empresa" : "Nombre completo",
      exact: true,
    })
    .fill(name);
  await page
    .getByRole("textbox", { name: "Correo electrónico", exact: true })
    .fill(email);
  await page.locator('input[name="password"]').fill("Prueba2026!");
  await page.locator('input[name="confirmation"]').fill("Prueba2026!");
  if (contractor) {
    await page.getByLabel("Condado de registro").selectOption("gwinnett");
    await page
      .getByRole("combobox", { name: "Especialidad", exact: true })
      .selectOption("painting");
    await page.getByLabel("Ciudad de la sede", { exact: true }).selectOption("Lawrenceville");
    await page.getByRole("combobox", { name: "Buscar ciudad de cobertura" }).fill("Lawrenceville");
    await page.getByRole("listbox", { name: "Ciudades disponibles" })
      .getByRole("option", { name: /^Lawrenceville/ }).click();
  }
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  await expect(page).toHaveURL(/workspace/);
  const dashboard = page.url();
  await page
    .getByRole("button", { name: "Ver buzón de pruebas local" })
    .click();
  await page
    .getByRole("link", { name: "Abrir enlace de prueba" })
    .first()
    .click();
  await page.getByRole("button", { name: "Confirmar mi correo" }).click();
  await expect(page.getByRole("status")).toContainText("Correo confirmado");
  await page.goto(dashboard);
}

test("los tres accesos privados requieren sesión y conservan la ruta solicitada", async ({
  page,
}) => {
  for (const [origin, path] of [
    [origins.web, "/workspace/owner/projects"],
    [origins.contractor, "/workspace/contractor/proposals"],
    [origins.admin, "/workspace/admin/activity"],
  ]) {
    await page.goto(origin + "/#" + path);
    await expect(page).toHaveURL(/#\/login\?next=/);
    await expect(
      page.getByRole("heading", { name: "Inicia sesión", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".dashboard-sidebar")).toHaveCount(0);
    await expect(
      page.getByText(/cuentas? de (demostración|prueba)|usar estos datos/i),
    ).toHaveCount(0);
  }
  await login(page, "admin@example.test");
  await expect(page).toHaveURL(origins.admin + "/#/workspace/admin/activity");
  await expect(
    page.getByRole("heading", { name: "Actividad del ecosistema" }),
  ).toBeVisible();
});

test("el registro de cliente y contratista muestra solo el formulario de alta", async ({
  page,
}) => {
  for (const origin of [origins.web, origins.contractor]) {
    const role = origin === origins.web ? "owner" : "contractor";
    await page.goto(origin + "/#/register?role=" + role);
    await expect(
      page.getByRole("heading", { name: "Crea tu cuenta" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Crear cuenta", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(/cuentas? de (demostración|prueba)|datos ficticios|usar estos datos/i),
    ).toHaveCount(0);
  }
});

test("login valida credenciales, separa roles y cierra la sesión", async ({
  page,
}) => {
  await page.goto(origins.contractor + "/#/login");
  await page
    .getByRole("textbox", { name: "Correo electrónico", exact: true })
    .fill("ruiz@example.test");
  await page.locator('input[name="password"]').fill("incorrecta");
  await page
    .getByRole("button", { name: "Iniciar sesión", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Correo o contraseña incorrectos",
  );
  await login(page, "admin@example.test");
  await expect(page.getByRole("alert")).toContainText("otro portal");
  await login(page, "ruiz@example.test");
  await expect(
    page.getByRole("heading", { name: "Panel del contratista", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Panel del contratista", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Cerrar sesión", exact: true })
    .click();
  await page.goto(origins.contractor + "/#/workspace/contractor/profile");
  await expect(page).toHaveURL(/#\/login/);
});

test("registro del consumidor crea una cuenta propia sin las solicitudes de otra cuenta", async ({
  page,
}) => {
  await page.goto("/#/register");
  await page.getByRole("button", { name: "Cliente", exact: true }).click();
  await register(page, "Andrea López", "andrea@example.test");
  await expect(
    page.getByRole("heading", { name: "Panel del consumidor", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "0 Solicitudes activas" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Una cocina más abierta/ }),
  ).toHaveCount(0);
  await page.goto("/#/quote");
  await page
    .getByRole("textbox", { name: "Título del proyecto", exact: true })
    .fill("Proyecto de Andrea");
  await page
    .getByRole("textbox", { name: "Ciudad y país", exact: true })
    .fill("Caracas, Venezuela");
  await page
    .getByRole("textbox", { name: "Descripción del proyecto", exact: true })
    .fill("Una solicitud de prueba vinculada a la cuenta nueva.");
  await page
    .getByRole("button", { name: "Publicar solicitud de prueba" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Proyecto de Andrea", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Proyecto de Andrea", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Cerrar sesión", exact: true })
    .click();
  await expect(page).toHaveURL(/#\/$/);
  await page.goto("/#/login");
  await login(page, "carolina@example.test");
  await expect(
    page.getByRole("heading", { name: "Panel del consumidor", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Proyecto de Andrea/ }),
  ).toHaveCount(0);
});

test("registro profesional crea una ficha propia y conserva sus datos al recargar", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(origins.web + "/#/login");
  await page.getByRole("link", { name: "Crear cuenta", exact: true }).click();
  await expect(page.getByRole("group", { name: "¿Qué tipo de cuenta quieres crear?" })).toBeVisible();
  await page.getByRole("button", { name: "Contratista", exact: true }).click();
  await register(page, "Taller Color Caracas", "color@example.test", true);
  await expect(
    page.getByRole("heading", { name: "Panel del contratista", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Perfil de prueba" }),
  ).toHaveCount(0);
  await expect(
    page.getByText("Ficha en borrador", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Perfil público", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Nombre profesional", exact: true }),
  ).toHaveValue("Taller Color Caracas");
  await page
    .getByRole("textbox", { name: "Presentación", exact: true })
    .fill("Pintura residencial de prueba con planificación y acabados.");
  await page
    .getByRole("button", { name: "Guardar ficha", exact: true })
    .click();
  await expect(page.getByText("Ficha actualizada.", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("textbox", { name: "Presentación", exact: true }),
  ).toHaveValue("Pintura residencial de prueba con planificación y acabados.");
  expect(errors).toEqual([]);
});

test("administración no admite registro público y la API rechaza acciones sin sesión o con otro rol", async ({
  page,
  request,
  demoSession,
}) => {
  await page.goto(origins.admin + "/#/login");
  await expect(
    page.getByRole("link", { name: "Regístrate", exact: true }),
  ).toHaveCount(0);
  await page.goto(origins.admin + "/#/register");
  await expect(
    page.getByRole("heading", { name: "Esta página no está disponible" }),
  ).toBeVisible();
  const url = "http://127.0.0.1:5197/api/demo/commands?session=" + demoSession;
  const action = {
    type: "reset",
    actor: "admin",
    actingProfessional: "ruiz",
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
  };
  expect((await request.post(url, { data: action })).status()).toBe(401);
  const auth = await request.post(
    "http://127.0.0.1:5197/api/auth/login?session=" + demoSession,
    {
      data: {
        email: "carolina@example.test",
        password: "Servinexo2026!",
        application: "web",
      },
    },
  );
  const { token } = await auth.json();
  expect(
    (
      await request.post(url, {
        headers: { Authorization: "Bearer " + token },
        data: action,
      })
    ).status(),
  ).toBe(403);
});

test("formularios de acceso y registro funcionan en móvil sin desbordamiento", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const url of [
    origins.web + "/#/register",
    origins.contractor + "/#/register",
    origins.admin + "/#/login",
  ]) {
    await page.goto(url);
    if (url === origins.web + "/#/register") {
      await page.getByRole("button", { name: "Cliente", exact: true }).click();
      await expect(page.getByLabel("Nombre completo")).toBeVisible();
      await page.getByRole("button", { name: "Contratista", exact: true }).click();
      await expect(page.getByLabel("Nombre profesional o empresa")).toBeVisible();
    }
    await expect(page.locator("form")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
  }
  await page.screenshot({
    path: ".artifacts/admin-login-mobile.png",
    fullPage: true,
  });
});

test("el acceso público abre el panel correcto para clientes y contratistas", async ({ page, context }) => {
  await page.goto(origins.web + "/#/login?next=%2Fworkspace%2Fcontractor%2Fproposals");
  await login(page, "ruiz@example.test");
  await expect(page).toHaveURL(origins.contractor + "/#/workspace/contractor/proposals");
  await page.reload();
  await expect(page).toHaveURL(origins.contractor + "/#/workspace/contractor/proposals");
  const owner = await context.newPage();
  await owner.goto(origins.web + "/#/login?next=%2Fworkspace%2Fowner%2Fprojects");
  await login(owner, "carolina@example.test");
  await expect(owner).toHaveURL(origins.web + "/#/workspace/owner/projects");
});

test("el enlace interno para transferir la sesión profesional es de un solo uso", async ({ request, demoSession }) => {
  const endpoint = "http://127.0.0.1:5197/api/auth/";
  const login = await request.post(endpoint + "login?session=" + demoSession, {
    data: { application: "public", email: "ruiz@example.test", password: "Servinexo2026!" },
  });
  expect(login.ok()).toBeTruthy();
  const exchange = await login.json();
  expect(exchange).toEqual({ handoff: expect.any(String) });
  const redeem = (namespace: string) => request.post(endpoint + "contractor-handoff?session=" + namespace, { data: exchange });
  expect((await redeem("unrelated-" + demoSession)).status()).toBe(401);
  const contractor = await redeem(demoSession);
  const session = await contractor.json();
  expect(session.user.role).toBe("contractor");
  expect((await redeem(demoSession)).status()).toBe(401);
  const returned = await request.post(endpoint + "portal-handoff?session=" + demoSession, {
    headers: { Authorization: "Bearer " + session.token },
    data: { target: "web" },
  });
  expect(returned.ok()).toBeTruthy();
  const transfer = await returned.json();
  const redeemReturn = (target: string) =>
    request.post(endpoint + "contractor-handoff?session=" + demoSession, {
      data: { ...transfer, target },
    });
  expect((await redeemReturn("contractor")).status()).toBe(401);
  expect((await redeemReturn("web")).status()).toBe(200);
  expect((await redeemReturn("web")).status()).toBe(401);
});

test("registro profesional marca campos pendientes y filtra ciudades y ZIP por condado", async ({ page }) => {
  await page.goto(origins.contractor + "/#/register");
  const submit = page.getByRole("button", { name: "Crear cuenta", exact: true });
  await submit.click();
  await expect(page.getByLabel("Nombre profesional o empresa")).toBeFocused();
  await expect(page.getByLabel("Correo electrónico")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Condado de registro")).toHaveAttribute("aria-invalid", "true");
  const county = page.getByLabel("Condado de registro");
  const city = page.getByLabel("Ciudad de la sede", { exact: true });
  const zip = page.getByLabel("Código ZIP de la sede", { exact: true });
  await expect(city).toBeDisabled();
  await county.selectOption("gwinnett");
  await expect(city.getByRole("option", { name: "Suwanee", exact: true })).toHaveCount(1);
  await expect(zip.getByRole("option", { name: "30024", exact: true })).toHaveCount(1);
  await city.selectOption("Suwanee");
  await zip.selectOption("30024");
  await county.selectOption("fulton");
  await expect(city).toHaveValue("");
  await expect(zip).toHaveValue("");
  await expect(city.getByRole("option", { name: "Suwanee", exact: true })).toHaveCount(0);
  await expect(city.getByRole("option", { name: "Johns Creek", exact: true })).toHaveCount(1);
  await expect(zip.getByRole("option", { name: "30024", exact: true })).toHaveCount(1);
  await submit.click();
  await expect(city).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Selecciona una ciudad o un código ZIP de este condado.")).toBeVisible();
});

test("la API valida las asociaciones territoriales y acepta un ZIP compartido sin ciudad", async ({ request, demoSession }) => {
  const endpoint = "http://127.0.0.1:5197/api/auth/register?session=" + demoSession;
  const account = {
    role: "contractor",
    name: "Empresa de prueba postal",
    email: "empresa-postal@example.test",
    password: "Prueba2026!",
    categoryId: "roofing",
    registrationCounty: "gwinnett",
    coverageCityIds: ["suwanee-ga"],
  };
  for (const [location, field] of [
    [{ city: "Johns Creek" }, "city"],
    [{ city: "Suwanee", registrationZip: "30017" }, "registrationZip"],
    [{ registrationCounty: "dekalb", registrationZip: "30072" }, "registrationZip"],
    [{ registrationZip: "30024", coverageCityIds: [] }, "coverage"],
  ] as const) {
    const rejected = await request.post(endpoint, { data: { ...account, ...location } });
    expect(rejected.status()).toBe(400);
    expect((await rejected.json()).field).toBe(field);
  }
  const created = await request.post(endpoint, { data: { ...account, registrationZip: "30024" } });
  expect(created.status()).toBe(201);
});

test("English follows registration, validation and verification across portals", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByRole("link", { name: "List your business", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText("Select the county where your business is based.")).toBeVisible();
  await page.getByLabel("Professional or business name").fill("English Roofing Company");
  await page.getByLabel("Email address").fill("english-roofing@example.test");
  await page.locator('input[name="password"]').fill("English2026!");
  await page.getByLabel("Confirm password").fill("English2026!");
  await page.getByLabel("Registration county").selectOption("gwinnett");
  await page.getByLabel("Business city").selectOption("Lawrenceville");
  await page.getByLabel("Specialty", { exact: true }).selectOption("roofing");
  await page.getByRole("combobox", { name: "Search for a service city" }).fill("Lawrenceville");
  await page.getByRole("listbox", { name: "Available cities" })
    .getByRole("option", { name: /^Lawrenceville/ }).click();
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(origins.contractor + "/#/workspace/contractor"));
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.getByRole("button", { name: "View local test inbox" }).click();
  await expect(page.getByRole("heading", { name: "Verify your email for HOME CONNECT" })).toBeVisible();
  await page.getByRole("link", { name: "Open test link" }).first().click();
  await expect(page.getByRole("heading", { name: "Verify your email", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Verify my email" }).click();
  await expect(page.getByRole("status")).toContainText("Email verified.");
});

test("public sign-in and recovery follow the chosen language and can switch back", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.getByLabel("Email address").fill("missing@example.test");
  await page.locator('input[name="password"]').fill("Wrong2026!");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Incorrect email or password.");
  await page.getByRole("link", { name: "Forgot password" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a valid email address.");
  await page.getByRole("button", { name: "Español", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Recuperar contraseña" })).toBeVisible();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
});

test("el contratista vuelve al marketplace con su cuenta, sus alertas y sus propios favoritos", async ({ page, context }) => {
  await page.goto(origins.contractor + "/#/login");
  await login(page, "ruiz@example.test");
  await expect(page).toHaveURL(/\/workspace\/contractor/);
  const back = page.getByRole("link", { name: "Volver al marketplace" });
  await back.click();
  await expect(page).toHaveURL(origins.web + "/#/");
  const header = page.locator(".market-header");
  await expect(header.getByRole("link", { name: "Mi cuenta" })).toContainText("Construcciones");
  await expect(header.getByLabel("Notificaciones", { exact: true })).toBeVisible();
  await header.getByLabel("Notificaciones", { exact: true }).click();
  await expect(header.getByText("Alertas del panel")).toBeVisible();

  await page.goto(origins.web + "/#/professionals/peachtree");
  const profileFavorite = page.getByRole("button", { name: "Añadir a favoritos" });
  await profileFavorite.click();
  await expect(page.getByRole("button", { name: "En favoritos" })).toHaveAttribute("aria-pressed", "true");
  await header.getByRole("button", { name: /^Favoritos/ }).click();
  await expect(page).toHaveURL(origins.web + "/#/favorites");
  await expect(page.getByText("Peachtree Roof Studio", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(header.getByRole("button", { name: "Favoritos (1)" })).toBeVisible();

  await header.getByRole("link", { name: "Mi cuenta" }).click();
  await expect(page).toHaveURL(origins.contractor + "/#/workspace/contractor");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/#\/login$/);
  const web = await context.newPage();
  await web.goto(origins.web);
  await expect(web.locator(".market-header").getByRole("button", { name: "Iniciar sesión" })).toBeVisible();
});

test("el cliente conserva la campana y los favoritos al salir de su panel", async ({ page }) => {
  await page.goto(origins.web + "/#/login");
  await login(page, "carolina@example.test");
  await expect(page).toHaveURL(/\/workspace\/owner/);
  const header = page.locator(".market-header");
  await header.getByRole("button", { name: /HOME CONNECT/ }).click();
  await expect(page).toHaveURL(origins.web + "/#/");
  await expect(header.getByRole("button", { name: "Mi cuenta" })).toContainText("Carolina");
  await expect(header.getByRole("button", { name: /^Notificaciones/ })).toBeVisible();
  await header.getByRole("button", { name: /^Favoritos/ }).click();
  await expect(page).toHaveURL(/\/workspace\/owner\/favorites$/);
});

test("el registro refleja la disponibilidad indicada por la API", async ({ page, request, demoSession }) => {
  const response = await request.get("http://127.0.0.1:5197/api/auth/registration-status?session=" + demoSession);
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toEqual({ enabled: true });
  await page.route("**/api/auth/registration-status?*", (route) =>
    route.fulfill({ json: { enabled: false } }),
  );
  await page.goto(origins.web + "/#/register");
  await expect(page.getByRole("status")).toContainText("correo de confirmación");
  await expect(page.getByRole("button", { name: "Crear cuenta", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Iniciar sesión", exact: true })).toBeVisible();
});

test("un fallo al restaurar la sesión permite volver a iniciar sesión", async ({ page, demoSession }) => {
  await page.addInitScript((session) => {
    localStorage.setItem("servinexo.auth." + session, "sesion-anterior");
  }, demoSession);
  await page.route("**/api/auth/me?*", async (route) => {
    if (route.request().headers().authorization === "Bearer sesion-anterior")
      await route.fulfill({ status: 503, contentType: "text/html", body: "Servicio temporalmente ocupado" });
    else await route.continue();
  });
  await page.goto(origins.web + "/#/login");
  await login(page, "carolina@example.test");
  await expect(page).toHaveURL(origins.web + "/#/workspace/owner");
});

test("la sesión transferida abre el panel aunque siga pendiente la comprobación anterior", async ({
  page,
  request,
  demoSession,
}) => {
  const response = await request.post("http://127.0.0.1:5197/api/auth/login?session=" + demoSession, {
    data: { application: "public", email: "ruiz@example.test", password: "Servinexo2026!" },
  });
  expect(response.ok()).toBeTruthy();
  const { handoff } = await response.json();
  await page.addInitScript((session) => {
    localStorage.setItem("servinexo.auth." + session, "sesion-anterior");
  }, demoSession);

  let finishRestore!: () => void;
  const pendingRestore = new Promise<void>((resolve) => { finishRestore = resolve; });
  await page.route("**/api/auth/me?*", async (route) => {
    if (route.request().headers().authorization !== "Bearer sesion-anterior") {
      await route.continue();
      return;
    }
    await pendingRestore;
    await route.fulfill({ status: 401, json: { error: "Sesión anterior vencida." } });
  });

  try {
    const oldSession = page.waitForRequest((req) =>
      req.url().includes("/api/auth/me?") && req.headers().authorization === "Bearer sesion-anterior",
    );
    await page.goto(origins.contractor + "/#/login?" + new URLSearchParams({
      handoff,
      next: "/workspace/contractor/proposals",
    }));
    await oldSession;
    await expect(page).toHaveURL(origins.contractor + "/#/workspace/contractor/proposals");
    await expect(page.getByRole("button", { name: "Cerrar sesión", exact: true })).toBeVisible();
  } finally {
    finishRestore();
  }
});
