import { test, expect, origins } from "./fixtures";

test("Proyectos del contratista: planificación, avances, entregables y documentos compartidos", async ({
  page,
  context,
}) => {
  await page.goto(
    origins.contractor +
      "/#/workspace/contractor/projects/seed-project-kitchen",
  );
  await expect(page.locator(".cp-detail-title")).toContainText(
    "Una cocina más abierta",
  );
  await page
    .getByRole("button", { name: "Planificación", exact: true })
    .click();
  await page
    .locator(".cp-form")
    .getByLabel("Inicio", { exact: true })
    .fill("2026-11-30");
  await page.getByLabel("Fin estimado", { exact: true }).fill("2027-12-15");
  await page.getByLabel("Poner proyecto en pausa").check();
  await page.getByRole("button", { name: "Guardar planificación" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(page.locator(".cp-detail-title")).toContainText("En pausa");
  await page.getByRole("button", { name: "Avances", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Registrar avance" }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Planificación", exact: true })
    .click();
  await page.getByLabel("Poner proyecto en pausa").uncheck();
  await page.getByRole("button", { name: "Guardar planificación" }).click();
  await expect(page.locator(".cp-detail-title")).toContainText("En ejecución");
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await page.getByRole("button", { name: "Avances", exact: true }).click();
  await page.getByLabel("Avance acumulado (%)").fill("65");
  await page.getByLabel("Costo del período (USD)").fill("500");
  await page.getByLabel("Descripción del avance").fill("Gabinetes instalados.");
  await page.getByRole("button", { name: "Registrar avance" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(page.locator(".cp-gauge")).toContainText("65%");
  await page.getByRole("button", { name: "Costos / APU" }).click();
  await expect(page.getByText("Costos registrados")).toBeVisible();
  await expect(page.getByText(/500[,.]00/)).toBeVisible();
  await page.getByRole("button", { name: "Entregables", exact: true }).click();
  await page.getByLabel("Nombre del entregable").fill("Recorrido de obra");
  await page.getByLabel("Fecha de entrega").fill("2027-12-06");
  await page.getByRole("button", { name: "Agregar entregable" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Recorrido de obra/ }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Subir y compartir documento" })
    .click();
  await page
    .getByLabel("Nombre del archivo (opcional)")
    .fill("Avance de cocina.pdf");
  await page
    .getByRole("combobox", { name: "Carpeta", exact: true })
    .selectOption("progress");
  await page.getByLabel("Archivo (PDF o imagen, hasta 5 MB)").setInputFiles({
    name: "avance.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  });
  await page.getByRole("button", { name: "Compartir con el cliente" }).click();
  await expect(
    page.getByText("Documento compartido con el cliente."),
  ).toBeVisible();
  await page.getByText("Avances e informes (1)", { exact: true }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Avance de cocina.pdf" }).click();
  expect((await download).suggestedFilename()).toBe("Avance de cocina.pdf");
  await page.reload();
  await expect(page.locator(".cp-gauge")).toContainText("65%");

  const owner = await context.newPage();
  await owner.goto(origins.web + "/#/workspace/owner/documents");
  await expect(
    owner.getByRole("button", { name: "Avance de cocina.pdf", exact: true }),
  ).toBeVisible();
  await expect(
    owner.getByRole("button", {
      name: "Eliminar · Avance de cocina.pdf",
      exact: true,
    }),
  ).toHaveCount(0);
  await owner.goto(
    origins.web + "/#/workspace/owner/projects/seed-project-kitchen",
  );
  await expect(owner.getByText("65%", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("heading", { name: /Gestión integral de obras/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
