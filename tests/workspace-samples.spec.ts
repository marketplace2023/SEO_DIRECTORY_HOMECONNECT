import { test, expect, origins } from "./fixtures";

test.use({ autoLogin: false });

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
