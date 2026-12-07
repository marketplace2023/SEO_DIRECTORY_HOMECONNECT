import { test, expect, origins } from "./fixtures";

test("CRM crea cuentas, registra oportunidades y completa seguimientos con trazabilidad", async ({
  page,
  request,
  demoSession,
}) => {
  const api = "http://127.0.0.1:5197/api";
  const login = await request.post(api + "/auth/login?session=" + demoSession, {
    data: {
      application: "web",
      email: "carolina@example.test",
      password: "Servinexo2026!",
    },
  });
  expect(login.ok()).toBeTruthy();
  const headers = { Authorization: "Bearer " + (await login.json()).token };
  expect(
    (
      await request.get(api + "/admin/crm?session=" + demoSession, { headers })
    ).status(),
  ).toBe(403);
  await page.goto(origins.admin + "/#/workspace/admin/crm");
  await expect(
    page.getByRole("heading", { name: "CRM", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Muestra ficticia", { exact: true })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Nueva cuenta", exact: true }).click();
  const company = "Alianza Comercial QA";
  await page
    .getByRole("textbox", { name: "Nombre de la cuenta" })
    .fill(company);
  await page
    .getByRole("textbox", { name: "Condado", exact: true })
    .fill("Gwinnett");
  await page
    .getByRole("textbox", { name: "Oficio o segmento" })
    .fill("Construcción");
  await page.getByRole("button", { name: "Guardar cuenta" }).click();
  await expect(
    page.getByRole("heading", { name: new RegExp(company) }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Nueva oportunidad", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Título de la oportunidad" })
    .fill("Acuerdo de remodelación QA");
  await page.getByRole("spinbutton", { name: /Valor potencial/ }).fill("1750");
  await page
    .getByRole("combobox", { name: "Etapa", exact: true })
    .selectOption("proposal");
  await page.getByRole("button", { name: "Guardar oportunidad" }).click();
  const opportunity = page.getByRole("row", {
    name: /Acuerdo de remodelación QA/,
  });
  await expect(opportunity).toContainText("$1,750");
  await opportunity
    .getByRole("button", { name: "Editar Acuerdo de remodelación QA" })
    .click();
  await page
    .getByRole("combobox", { name: "Etapa", exact: true })
    .selectOption("won");
  await page.getByRole("button", { name: "Guardar oportunidad" }).click();
  await expect(opportunity).toContainText("Ganado");
  await opportunity.getByRole("button", { name: company, exact: true }).click();
  await page
    .getByRole("button", { name: "Programar seguimiento", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Asunto del seguimiento" })
    .fill("Confirmar próxima reunión");
  await page.getByRole("button", { name: "Guardar seguimiento" }).click();
  const followup = page.getByRole("row", { name: /Confirmar próxima reunión/ });
  await followup.getByRole("button", { name: "Completar" }).click();
  await expect(followup).toContainText("Completado");
  await followup.getByRole("button", { name: company, exact: true }).click();
  await page
    .getByRole("button", { name: "Registrar interacción", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "Detalle de la interacción" })
    .fill("El aliado confirmó el alcance del acuerdo.");
  await page.getByRole("button", { name: "Guardar interacción" }).click();
  await page.reload();
  await page.getByRole("button", { name: "Historial", exact: true }).click();
  await expect(
    page.getByRole("row", { name: /Completado.*Confirmar próxima reunión/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: /confirmó el alcance del acuerdo/ }),
  ).toBeVisible();
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  expect((await file).suggestedFilename()).toBe("homeconnect-crm.csv");
});
