import { test, expect, origins } from "./fixtures";

test("Avances registra, edita y comparte evidencias y conserva el acceso a valuaciones", async ({
  page,
  context,
}) => {
  const root = origins.contractor + "/#/workspace/contractor";
  await page.goto(root + "/valuations");
  await expect(
    page.getByRole("heading", { name: "Avances y valuaciones" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Proyectos y avance general" }),
  ).toBeVisible();
  await page
    .getByLabel("Buscar proyecto", { exact: true })
    .fill("sin resultados");
  await expect(
    page.getByText("No hay proyectos para estos filtros."),
  ).toBeVisible();
  await page.getByLabel("Buscar proyecto", { exact: true }).clear();
  await page.getByRole("button", { name: "Registrar avance" }).click();
  await page.getByLabel("Avance acumulado (%)").fill("60");
  await page
    .getByLabel("Descripción del avance")
    .fill("Instalación de gabinetes.");
  await page.getByRole("button", { name: "Guardar avance" }).click();
  await expect(page.getByText("Avance guardado.")).toBeVisible();
  await page
    .getByRole("button", { name: /Editar avance · Instalación de gabinetes/ })
    .click();
  await page.getByLabel("Avance acumulado (%)").fill("65");
  await page.getByLabel("Costo del período (USD)").fill("125");
  await page
    .getByLabel("Descripción del avance")
    .fill("Gabinetes y encimeras instalados.");
  await page.getByRole("button", { name: "Guardar avance" }).click();
  await expect(page.getByText("Avance guardado.")).toBeVisible();
  await expect(page.locator(".cp-gauge")).toContainText("65%");
  await expect(
    page.locator(".pv-table").nth(1).locator("tbody tr"),
  ).toHaveCount(1);

  await page
    .getByRole("button", { name: /Adjuntar evidencia · Gabinetes/ })
    .click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "evidencia.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVQIHWP4DwABAQEAG7buVgAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await page.getByRole("button", { name: "Compartir evidencias" }).click();
  await expect(page.getByText("Archivos compartidos: 1/1")).toBeVisible();
  await page.reload();
  await expect(page.locator(".cp-gauge")).toContainText("65%");
  await page
    .getByRole("button", { name: "Ver evidencia: evidencia.png" })
    .click();
  await expect(
    page
      .getByRole("dialog", { name: "evidencia.png" })
      .getByRole("img", { name: "evidencia.png" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();

  const owner = await context.newPage();
  await owner.goto(origins.web + "/#/workspace/owner/documents");
  await expect(
    owner.getByRole("button", { name: "evidencia.png", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reportes", exact: true }).click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Descargar avance del proyecto" })
    .click();
  expect((await download).suggestedFilename()).toBe("home-connect-avances.pdf");
  await page.getByRole("button", { name: /^Evaluaciones/ }).click();
  await expect(
    page.getByRole("heading", { name: "Evaluaciones de clientes" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Valuaciones", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Valuaciones por período" }),
  ).toBeVisible();
  await expect(
    page.getByText("Aún no hay expedientes de obra", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /^Avances de proyectos/ }).click();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
