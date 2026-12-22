import { expect, origins, test } from "./fixtures";

const base = origins.admin + "/#/workspace/admin";
const api = "http://127.0.0.1:5197";

test("Administración invita cuentas y distribuye solicitudes con la ventana VIP guardada", async ({
  request,
  demoSession,
}) => {
  const url = (path: string) => api + path + "?session=" + demoSession;
  const login = async (
    application: string,
    email: string,
    password = "Servinexo2026!",
  ) =>
    request.post(url("/api/auth/login"), {
      data: { email, password, application },
    });
  const credentials = async (application: string, email: string) => ({
    Authorization:
      "Bearer " + (await (await login(application, email)).json()).token,
  });
  const admin = await credentials("admin", "admin@example.test");
  const owner = await credentials("web", "carolina@example.test");
  const contractor = await credentials("contractor", "ruiz@example.test");
  const manage = (data: Record<string, unknown>) =>
    request.post(url("/api/admin/operations"), { headers: admin, data });
  const email = "invitacion-qa@example.test";
  const invited = await manage({
    action: "invite",
    name: "Usuario Invitado de Prueba",
    email,
    role: "owner",
    county: "gwinnett",
  });
  await expect(invited).toBeOK();
  expect((await invited.json()).delivery).toBe("local");
  const { accounts } = await (
    await request.get(url("/api/admin/operations"), { headers: admin })
  ).json();
  const member = accounts.find(
    (item: { email: string }) => item.email === email,
  );
  expect(member.invited).toBe(true);
  const invitation = await manage({ action: "invitation-link", id: member.id });
  await expect(invitation).toBeOK();
  const { link } = await invitation.json();
  const inviteToken = new URLSearchParams(new URL(link).hash.split("?")[1]).get(
    "token",
  );
  const password = "IngresoInvitado2026!";
  await expect(
    await request.post(url("/api/auth/reset-password"), {
      data: { token: inviteToken, password },
    }),
  ).toBeOK();
  await expect(await login("web", email, password)).toBeOK();

  await expect(
    await manage({ action: "platform-settings", vipMinutes: 13 }),
  ).toBeOK();
  const submitted = await request.post(url("/api/demo/commands"), {
    headers: owner,
    data: {
      id: "admin-lead-test",
      type: "request",
      actor: "owner",
      actingProfessional: "ruiz",
      at: new Date().toISOString(),
      value: {
        title: "Solicitud de distribución QA",
        description: "Trabajo de remodelación para comprobar distribución.",
        categoryId: "remodeling",
        serviceId: "remodeling-1",
        location: "Miami, Florida",
        budget: null,
        date: "",
      },
    },
  });
  await expect(submitted).toBeOK();
  const lead = (await submitted.json()).requests.find(
    (item: { id: string }) => item.id === "admin-lead-test",
  );
  expect(Date.parse(lead.publicAt) - Date.parse(lead.createdAt)).toBe(
    13 * 60 * 1000,
  );
  await expect(
    await manage({
      action: "assign-lead",
      id: lead.id,
      professionalId: "ruiz",
    }),
  ).toBeOK();
  const contractorState = await (
    await request.post(url("/api/demo/bootstrap"), {
      headers: contractor,
      data: {},
    })
  ).json();
  expect(contractorState.requests).toContainEqual(
    expect.objectContaining({ id: lead.id, professionalId: "ruiz" }),
  );
});

test("Superadministración tiene el menú ejecutivo y controla suspensiones con trazabilidad", async ({
  page,
  request,
  demoSession,
}) => {
  await page.goto(base);
  await expect(
    page.getByRole("heading", { name: "Panel ejecutivo" }),
  ).toBeVisible();
  const menu = page.getByRole("navigation", { name: "Secciones del espacio" });
  await expect
    .poll(() =>
      menu
        .getByRole("button")
        .evaluateAll((buttons) =>
          buttons.map((button) => button.getAttribute("aria-label")),
        ),
    )
    .toEqual([
      "Inicio",
      "Usuarios finales",
      "Contratistas",
      "Roles y permisos",
      "Verificación documental",
      "Categorías y oficios",
      "Zonas y ZIP",
      "Directorio y contenidos",
      "Reseñas y denuncias",
      "Leads y distribución",
      "Planes y suscripciones",
      "Facturación SaaS",
      "Publicidad",
      "SEO local / GBP",
      "Tickets y soporte",
      "Integraciones",
      "CRM",
      "Seguridad",
      "Configuración",
    ]);
  await page
    .getByRole("combobox", { name: "Condado" })
    .selectOption("gwinnett");
  await page
    .getByRole("searchbox", { name: "Buscar en el panel" })
    .fill("carolina@example.test");
  await page
    .getByRole("link", { name: /Carolina.*carolina@example.test/ })
    .click();
  await expect(
    page.getByRole("searchbox", { name: "Nombre o correo" }),
  ).toHaveValue("carolina@example.test");
  const row = page
    .getByRole("row")
    .filter({ hasText: "carolina@example.test" });
  const endpoint = (path: string) => api + path + "?session=" + demoSession;
  const login = () =>
    request.post(endpoint("/api/auth/login"), {
      data: {
        email: "carolina@example.test",
        password: "Servinexo2026!",
        application: "web",
      },
    });
  const { token } = await (await login()).json();
  expect(
    (
      await request.get(endpoint("/api/admin/operations"), {
        headers: { Authorization: "Bearer " + token },
      })
    ).status(),
  ).toBe(403);
  await row.getByRole("button", { name: "Suspender", exact: true }).click();
  await page
    .getByLabel("Motivo de suspensión")
    .fill("Incidencia de prueba documentada");
  await page.getByRole("button", { name: "Confirmar suspensión" }).click();
  await expect(row.getByText("Suspendida", { exact: true })).toBeVisible();
  expect(
    (
      await request.get(endpoint("/api/auth/me"), {
        headers: { Authorization: "Bearer " + token },
      })
    ).status(),
  ).toBe(401);
  expect((await login()).status()).toBe(401);
  await row.getByRole("button", { name: "Reactivar" }).click();
  await expect(row.getByText("Activa", { exact: true })).toBeVisible();
  await expect(await login()).toBeOK();
  await menu.getByRole("button", { name: "Seguridad", exact: true }).click();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "Incidencia de prueba documentada" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Mi cuenta", exact: true }).click();
  await expect(page.getByRole("button", { name: "Activar MFA" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
});

test("Facturación SaaS, ZIP y publicidad se conectan con el panel y el marketplace", async ({
  page,
  request,
  demoSession,
}) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 5);
  const future = date.toISOString().slice(0, 10);
  await page.goto(base + "/coverage");
  await page.getByRole("button", { name: "Nuevo ZIP", exact: true }).click();
  await page.getByLabel("Código postal ZIP").fill("30046");
  await page
    .getByRole("combobox", { name: "Ciudad objetivo" })
    .selectOption("lawrenceville-ga");
  await page.getByRole("button", { name: "Guardar ZIP" }).click();
  await expect(
    page
      .getByRole("heading", { name: "Listado de códigos ZIP" })
      .locator("..")
      .getByRole("row")
      .filter({ hasText: "30046" }),
  ).toBeVisible();
  await page.goto(base + "/plans");
  await page.getByRole("button", { name: "Nuevo plan" }).click();
  await page.getByLabel("Nombre del plan").fill("Plan piloto");
  await page.getByLabel("Precio USD").fill("49.50");
  await page.getByLabel("Incluye acceso anticipado VIP").check();
  await page.getByRole("button", { name: "Crear plan" }).click();
  await page.getByRole("button", { name: "Asignar suscripción", exact: true }).click();
  const subscription = page.getByRole("dialog", { name: "Asignar suscripción" });
  await subscription
    .getByRole("combobox", { name: "Contratista", exact: true })
    .selectOption("ruiz");
  await subscription.getByLabel("Fecha de fin").fill(future);
  await subscription
    .getByRole("button", { name: "Asignar suscripción", exact: true })
    .click();
  await expect(
    page.getByRole("row").filter({ hasText: /Ruiz.*Plan piloto/ }),
  ).toBeVisible();
  await page.goto(base + "/saas");
  await page.getByRole("button", { name: "Pagos", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Contratista", exact: true })
    .selectOption("ruiz");
  await page.getByLabel("Importe USD").fill("49.50");
  await page.getByLabel("Referencia de cobro").fill("HC-QA-4950");
  await page.getByRole("button", { name: "Registrar ingreso SaaS" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: "HC-QA-4950" }),
  ).toBeVisible();
  await page.goto(base + "/advertising");
  await page.getByRole("button", { name: "Nueva campaña" }).click();
  await page
    .getByLabel("Título de campaña")
    .fill("Reformas para hogares de prueba");
  await page
    .getByRole("combobox", { name: "Contratista", exact: true })
    .selectOption("ruiz");
  await page.getByLabel("Fin", { exact: true }).fill(future);
  await page.getByRole("button", { name: "Crear campaña" }).click();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "Reformas para hogares de prueba" }),
  ).toBeVisible();
  const response = await request.get(
    api + "/api/public/marketplace?session=" + demoSession,
  );
  const market = await response.json();
  expect(market.zips).toContainEqual(
    expect.objectContaining({ zip: "30046", cityId: "lawrenceville-ga" }),
  );
  expect(market.ads).toContainEqual(
    expect.objectContaining({ professionalId: "ruiz" }),
  );
  const marketplace = await page.context().newPage();
  await marketplace.goto(origins.web + "/#/");
  await expect(
    marketplace
      .getByRole("region", { name: "Contratistas patrocinados" })
      .getByText("Reformas para hogares de prueba"),
  ).toBeVisible();
  await page.goto(base);
  await expect(
    page.getByRole("link", { name: /Ingresos SaaS.*49/ }),
  ).toBeVisible();
});
