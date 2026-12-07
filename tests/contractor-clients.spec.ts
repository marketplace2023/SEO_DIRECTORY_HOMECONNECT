import { test, expect, origins } from "./fixtures";

test("Clientes vincula CRM, agenda, proyectos y presupuestos externos", async ({
  page,
}) => {
  const root = origins.contractor + "/#/workspace/contractor";
  await page.goto(root + "/clients");
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill("Ana de prueba");
  await page.getByLabel("Empresa o nombre comercial").fill("Residencia Rivera");
  await page.getByLabel("Correo", { exact: true }).fill("rivera@example.test");
  await page.getByLabel("Teléfono", { exact: true }).fill("+1 (678) 555-0198");
  await page
    .getByRole("combobox", { name: "Estado del cliente" })
    .selectOption("following");
  await page.getByRole("button", { name: "Guardar cliente" }).click();
  await expect(page.getByText("Ficha guardada.")).toBeVisible();
  await expect(page.locator(".cp-detail-title")).toContainText(
    "Residencia Rivera",
  );
  await page.getByLabel("Buscar cliente").fill("rivera@example");
  await expect(page.locator(".cp-table tbody tr")).toHaveCount(1);

  await page.getByText("Más acciones", { exact: true }).click();
  await page.getByRole("button", { name: "Agregar nota" }).click();
  await page
    .getByLabel("Nota de seguimiento")
    .fill("Confirmar materiales con la clienta.");
  await page.getByRole("button", { name: "Guardar nota" }).click();
  await expect(page.getByText("Nota guardada.")).toBeVisible();
  await page.getByRole("button", { name: "Programar seguimiento" }).click();
  await page.getByLabel("Título del seguimiento").fill("Revisar materiales");
  const future = new Date();
  future.setDate(future.getDate() + 3);
  const day = new Intl.DateTimeFormat("sv-SE").format(future);
  await page.getByLabel("Fecha", { exact: true }).fill(day);
  await page.getByLabel("Hora", { exact: true }).fill("10:00");
  await page.getByRole("button", { name: "Guardar seguimiento" }).click();
  await expect(
    page.getByText("Seguimiento programado en la agenda."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Agenda · Revisar materiales" }).click();
  await expect(
    page.getByRole("heading", { name: "Revisar materiales" }),
  ).toBeVisible();
  await expect(page.getByText("Ana de prueba", { exact: true })).toBeVisible();

  await page.goto(root + "/catalog");
  await page.getByRole("button", { name: "Nueva partida" }).click();
  await page.getByLabel("Código", { exact: true }).fill("CLI-001");
  await page.getByLabel("Nombre de la partida").fill("Traslado");
  await page.getByLabel("Precio base manual (USD)").fill("100");
  await page.getByRole("button", { name: "Guardar partida" }).click();
  await expect(page.getByText("Partida guardada.")).toBeVisible();
  await page.goto(root + "/clients");
  await page
    .locator(".cp-table")
    .getByRole("button", { name: /Residencia Rivera/ })
    .click();
  await page.getByRole("link", { name: "Nueva cotización" }).click();
  await page
    .getByLabel("Nombre de la obra")
    .fill("Presupuesto materiales Rivera");
  await page.getByRole("button", { name: "Crear expediente" }).click();
  await expect(
    page.getByText("Mediciones de la obra", { exact: true }),
  ).toBeVisible();
  await page.goto(root + "/clients");
  await page
    .locator(".cp-table")
    .getByRole("button", { name: /Residencia Rivera/ })
    .click();
  await page
    .getByText("Cotizaciones y expedientes (1)", { exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Presupuesto materiales Rivera" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Vincular proyecto" }).click();
  await page
    .getByRole("combobox", { name: /Proyecto del mismo cliente/ })
    .selectOption("seed-project-kitchen");
  await page.getByRole("button", { name: "Confirmar vínculo" }).click();
  await expect(page.getByText("Proyecto vinculado.")).toBeVisible();
  await page.getByText("Proyectos vinculados (1)", { exact: true }).click();
  await expect(
    page.getByRole("link", {
      name: "Una cocina más abierta en Miami",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Enviar mensaje" }),
  ).toHaveAttribute("href", /owner=demo-owner/);

  await page.getByText("Exportar", { exact: true }).click();
  for (const [label, extension] of [
    ["Excel", ".xlsx"],
    ["PDF", ".pdf"],
  ]) {
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: label, exact: true }).click();
    expect((await download).suggestedFilename()).toBe(
      "home-connect-clientes" + extension,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
