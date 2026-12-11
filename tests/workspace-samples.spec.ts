import { test, expect, origins } from "./fixtures";

test.use({ autoLogin: false });

test("las campañas de muestra hacen visible la navegación del carrusel en escritorio", async ({
  page, request, demoSession,
}) => {
  const endpoint = "http://127.0.0.1:5197/api/public/marketplace?placement=directory&session=";
  const isolated = await request.get(endpoint + demoSession);
  expect((await isolated.json()).ads).toHaveLength(0);

  await page.addInitScript(() => localStorage.setItem("servinexo.demo-session", "default"));
  await page.goto(origins.web + "/#/professionals");
  const sponsored = page.getByRole("region", { name: "Contratistas patrocinados" });
  const track = sponsored.locator(".directory-sponsor-grid");
  await expect(sponsored.getByRole("article").filter({ hasText: "· muestra" })).not.toHaveCount(0);
  expect(await sponsored.getByRole("article").count()).toBeGreaterThanOrEqual(6);
  const previous = sponsored.getByRole("button", { name: "Anuncios anteriores" });
  await expect(previous).toBeDisabled();
  await sponsored.getByRole("button", { name: "Anuncios siguientes" }).click();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await previous.click();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBe(0);
});

test("Inicio intercala los accesos entre patrocinados y las dos filas de más cotizados sin cabecera azul", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("servinexo.demo-session", "default"));
  await page.goto(origins.web + "/#/");
  const sponsored = page.getByRole("region", { name: "Contratistas patrocinados" });
  const requested = page.getByRole("region", { name: "Contratistas más cotizados" });
  await expect(requested.locator(".contractor-carousel-heading")).toHaveCSS("background-image", "none");
  await expect(requested).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect.poll(() => sponsored.getByRole("article").count()).toBeGreaterThan(4);
  const quote = sponsored.getByRole("link", { name: "Solicitar cotización" }).first();
  await expect(quote).toHaveAttribute("href", /source=marketplace/);
  await expect(quote).toHaveCSS("background-color", "rgb(194, 83, 0)");
  await expect(quote).toHaveCSS("color", "rgb(255, 255, 255)");
  const order = await page.evaluate(() =>
    [...document.querySelectorAll(".categories-section, .home-sponsored-carousel, .home-requested-carousel, .home-audiences, #how-it-works")]
      .map((element) => element.id || [...element.classList].find((name) =>
        ["categories-section", "home-sponsored-carousel", "home-requested-carousel", "home-audiences"].includes(name),
      )),
  );
  expect(order).toEqual(["categories-section", "home-sponsored-carousel", "home-audiences", "home-requested-carousel", "how-it-works"]);
  const track = requested.locator(".home-professional-grid");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => track.locator(":scope > div").evaluateAll((cards) =>
      new Set(cards.map((card) => card.getBoundingClientRect().top)).size,
    )).toBe(2);
    await requested.getByRole("button", { name: "Contratistas siguientes" }).click();
    await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await requested.getByRole("button", { name: "Contratistas anteriores" }).click();
    await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("El directorio de muestra presenta contratistas con cero, una, dos y tres insignias", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("servinexo.demo-session", "default"));
  await page.goto(origins.web + "/#/professionals?region=all");
  for (const [id, count] of [
    ["habita", 0],
    ["demo-public-taller-doral", 1],
    ["demo-public-acabados-gables", 2],
    ["demo-gwinnett", 3],
  ] as const) {
    const card = page.locator(`.directory-grid [data-professional="${id}"]`);
    await expect(card).toBeVisible();
    await expect(card.locator('.professional-card-verifications button')).toHaveCount(count);
    await expect(card.locator('[data-verified="false"]')).toHaveCount(0);
  }
});

test("La sesión de demostración tiene expedientes relacionados en los tres paneles", async ({
  context,
  page,
}) => {
  const access: Record<string, string> = {};
  for (const [app, email] of [
    ["web", "carolina@example.test"],
    ["contractor", "ruiz@example.test"],
    ["admin", "admin@example.test"],
  ] as const) {
    const response = await context.request.post(
      "http://127.0.0.1:5197/api/auth/login?session=default",
      {
        data: { application: app, email, password: "Servinexo2026!" },
      },
    );
    expect(response.ok(), await response.text()).toBeTruthy();
    access[origins[app]] = (await response.json()).token;
  }
  await context.addInitScript((tokens) => {
    localStorage.setItem("servinexo.demo-session", "default");
    if (tokens[location.origin])
      localStorage.setItem("servinexo.auth.default", tokens[location.origin]);
  }, access);
  await page.goto(origins.web + "/#/workspace/owner/billing");
  await expect(page.getByRole("row", { name: /FAC-MUE-001/ })).toBeVisible();
  await page.goto(origins.web + "/#/workspace/owner/documents");
  await expect(
    page.getByText("Contrato de muestra.pdf", { exact: true }).first(),
  ).toBeVisible();
  await page.goto(origins.contractor + "/#/workspace/contractor/catalog");
  await expect(
    page.getByText("MUE-001", { exact: true }).first(),
  ).toBeVisible();
  await page.goto(origins.contractor + "/#/workspace/contractor/billing");
  await expect(page.getByRole("row", { name: /FAC-MUE-002/ })).toBeVisible();
  await page.goto(origins.contractor + "/#/workspace/contractor/credentials");
  await expect(page.getByRole("row", { name: /REG-MUE-01/ })).toBeVisible();
  await page.goto(
    origins.admin + "/#/workspace/admin/verifications?professional=ruiz",
  );
  await expect(
    page.getByRole("row", { name: /REG-MUE-01/ }),
  ).toContainText("Registro empresarial · muestra");
  await page.goto(origins.admin + "/#/workspace/admin/saas");
  await expect(
    page.getByRole("row", { name: /SAA-MUE-001.*Pagada/ }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Notas de crédito", exact: true })
    .click();
  await expect(page.getByRole("row", { name: /NC-SAA-MUE-001/ })).toBeVisible();
  await page.goto(origins.admin + "/#/workspace/admin/seo");
  await expect(
    page.getByRole("row", { name: /Directorio vecinal/ }),
  ).toBeVisible();
  await page.goto(origins.admin + "/#/workspace/admin/advertising");
  await expect(
    page
      .getByRole("row", { name: /Remodelación de cocinas.*Marketplace/ })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Historial de resultados" }),
  ).toBeVisible();
  await page.goto(origins.admin + "/#/workspace/admin/local-seo");
  await expect(
    page.getByRole("heading", { name: "SEO local / GBP", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Condado", exact: true })
    .selectOption("gwinnett");
  await page
    .getByRole("combobox", { name: "Ciudad", exact: true })
    .selectOption("Dacula");
  await page
    .getByRole("combobox", { name: "ZIP", exact: true })
    .selectOption("30019");
  await expect(
    page.getByRole("combobox", { name: "Negocio a gestionar" }),
  ).toHaveValue("demo-gwinnett");
  await expect(
    page.getByRole("row", { name: /Directorio de reformas.*Publicada/ }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Motor", exact: true })
    .selectOption("google_local");
  await expect(
    page.getByText("Local Pack en el punto central", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Cuadrícula de posiciones").locator("span"),
  ).toHaveCount(25);
  const downloadable = page.waitForEvent("download");
  await page.getByRole("button", { name: "PDF por cliente" }).click();
  expect((await downloadable).suggestedFilename()).toBe(
    "seo-local-cliente.pdf",
  );
  await page.getByRole("button", { name: "Cargar contenido final" }).click();
  await expect(
    page.getByRole("button", { name: "Registrar actualización" }),
  ).toBeVisible();
  await page.goto(origins.admin + "/#/workspace/admin/support");
  const sampleTicket = page.getByRole("row", { name: /Error al acceder al perfil GBP.*Muestra/ });
  await expect(sampleTicket).toBeVisible();
  await sampleTicket.getByRole("button", { name: /Ver HC-/ }).click();
  await page.getByRole("button", { name: "Bitácora" }).click();
  await expect(page.getByRole("row", { name: /Ticket ficticio registrado/ })).toBeVisible();
  await page.goto(origins.admin + "/#/workspace/admin/integrations");
  await expect(page.getByRole("row", { name: /Slack.*Muestra ficticia.*Con error/ })).toBeVisible();
  await page.getByRole("button", { name: /Conexiones con error/ }).click();
  await expect(page.getByRole("combobox", { name: "Estado", exact: true })).toHaveValue("Con error");
  await expect(page.getByRole("row", { name: /Zapier/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Ver Slack", exact: true }).click();
  await page.getByRole("button", { name: "Ver historial" }).click();
  await expect(page.getByRole("row", { name: /Slack.*Error.*Error simulado/ })).toBeVisible();
  await page.goto(origins.admin + "/#/workspace/admin/activity");
  await expect(page.getByRole("row", { name: /Observador de muestra/ })).toBeVisible();
  await expect(page.getByText("Última copia ficticia")).toBeVisible();
  await page.getByRole("button", { name: "Acceso desde ubicación inusual", exact: true }).click();
  await expect(page.getByRole("row", { name: /Acceso desde ubicación inusual.*Florida.*Muestra/ })).toBeVisible();
  await page.goto(origins.admin + "/#/workspace/admin/settings");
  await expect(page.getByRole("row", { name: /Observador de muestra.*Ficticio/ })).toBeVisible();
  await page.getByRole("button", { name: "Historial", exact: true }).click();
  await expect(page.getByRole("row", { name: /Alertas de documentos y tickets habilitadas.*Muestra ficticia/ })).toBeVisible();
  await page.goto(origins.admin + "/#/workspace/admin/crm");
  await expect(page.getByRole("row", { name: /Red de oficios del Norte.*Muestra ficticia/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "Oportunidades", exact: true }).click();
  await expect(page.getByRole("row", { name: /Ampliación de sala.*Muestra ficticia/ })).toBeVisible();
  await page.getByRole("button", { name: "Seguimientos", exact: true }).click();
  await expect(page.getByRole("row", { name: /Reunión de cobertura comercial.*Muestra ficticia/ })).toBeVisible();
  await page.getByRole("button", { name: "Historial", exact: true }).click();
  await expect(page.getByRole("row", { name: /Llamada ficticia para confirmar/ })).toBeVisible();
});
