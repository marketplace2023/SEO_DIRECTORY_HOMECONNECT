import { test, expect, origins } from "./fixtures";

test("Facturación SaaS emite, aplica crédito y registra pagos contra un saldo", async ({
  page,
}) => {
  await page.goto(origins.admin + "/#/workspace/admin/saas");
  await expect(
    page.getByRole("heading", { name: "Facturación SaaS", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Impuestos", exact: true }).click();
  await page.getByLabel("Tasa de impuesto (%)").fill("5");
  await page.getByRole("button", { name: "Guardar configuración" }).click();
  await expect(
    page.getByText("Configuración guardada.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Facturas", exact: true }).click();
  await page
    .getByRole("button", { name: "Emitir factura de publicidad" })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByRole("combobox", { name: "Contratista" })
    .selectOption("ruiz");
  await dialog.getByLabel("Concepto").fill("Campaña de prueba de facturación");
  await dialog.getByLabel("Importe USD").fill("100");
  await dialog
    .getByRole("button", { name: "Emitir factura", exact: true })
    .click();
  const row = page.getByRole("row", { name: /SAA-000001/ });
  await expect(row).toContainText("105,00");
  await row.getByRole("button", { name: "Ver factura" }).click();
  await dialog
    .getByRole("button", { name: "Registrar nota de crédito" })
    .click();
  await dialog.getByLabel("Importe USD").fill("10");
  await dialog.getByLabel("Motivo").fill("Ajuste pactado por alcance.");
  await dialog.getByRole("button", { name: "Guardar nota de crédito" }).click();
  await expect(dialog).toBeHidden();
  await row.getByRole("button", { name: "Ver factura" }).click();
  await dialog.getByRole("button", { name: "Registrar pago" }).click();
  await dialog.getByLabel("Importe USD").fill("96");
  await dialog.getByLabel("Referencia de cobro").fill("PRUEBA-SAA-01");
  await dialog.getByRole("button", { name: "Guardar pago" }).click();
  await expect(dialog.getByRole("alert")).toContainText("saldo");
  await dialog.getByLabel("Importe USD").fill("95");
  await dialog.getByRole("button", { name: "Guardar pago" }).click();
  await expect(row).toContainText("Saldada");
  const pdf = page.waitForEvent("download");
  await row.getByRole("button", { name: "PDF" }).click();
  expect((await pdf).suggestedFilename()).toBe("SAA-000001.pdf");
  await page.getByRole("button", { name: "Reportes", exact: true }).click();
  const csv = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar CSV" }).click();
  expect((await csv).suggestedFilename()).toBe("facturacion-saas.csv");
});
