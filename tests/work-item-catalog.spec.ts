import { test, expect, origins } from "./fixtures";

test("Catálogo de partidas: clasifica, calcula, duplica e intercambia partidas con el Motor APU", async ({
  page,
}) => {
  await page.goto(origins.contractor + "/#/workspace/contractor/catalog");
  await page.getByRole("button", { name: "Nueva partida" }).click();
  const editor = page.locator(".wc-editor");
  await editor.getByLabel("Código", { exact: true }).fill("ALB-021");
  await editor.getByLabel("Nombre de la partida").fill("Muro de tabique");
  await editor.getByLabel("Categoría", { exact: true }).fill("Obra civil");
  await editor.getByLabel("Subcategoría", { exact: true }).fill("Albañilería");
  await editor.getByLabel("Descripción y alcance").fill("Incluye colocación.");
  await editor.getByLabel("Rendimiento por jornada").fill("8");
  await editor.getByRole("button", { name: "Añadir recurso manual" }).click();
  await editor
    .getByRole("combobox", { name: "Tipo", exact: true })
    .selectOption("labor");
  await editor.getByLabel("Descripción", { exact: true }).fill("Oficial");
  await editor.getByLabel("Unidad del recurso").fill("jornada");
  await editor.getByLabel("Tarifa (USD)").fill("400");
  await editor.getByLabel("Cantidad por jornada").check();
  await editor.getByLabel("Indirectos (%)").fill("10");
  await editor.getByLabel("Utilidad (%)").fill("5");
  await editor.getByRole("button", { name: "Guardar partida" }).click();
  const detail = page.locator(".wc-detail");
  await expect(detail).toContainText(/57[,.]75/);
  await expect(detail).toContainText("Obra civil / Albañilería");
  await page.getByText("Obra civil (1)", { exact: true }).click();
  await page.getByRole("button", { name: "Albañilería (1)" }).click();
  await expect(page.locator(".wc-results h2")).toContainText(
    "Obra civil / Albañilería",
  );
  await page.getByLabel("Buscar partida").fill("colocación");
  await expect(page.locator(".wc-results tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "Duplicar ALB-021" }).click();
  await expect(editor.getByLabel("Partida personalizada")).toBeChecked();
  await editor
    .getByRole("combobox", { name: "Estado", exact: true })
    .selectOption("review");
  await editor.getByRole("button", { name: "Guardar partida" }).click();
  await page
    .getByRole("button", { name: "Partidas personalizadas (1)" })
    .click();
  await expect(page.locator(".wc-results tbody tr")).toHaveCount(1);
  await expect(page.locator(".wc-results")).toContainText("En revisión");
  await page
    .getByLabel("Más acciones para ALB-021-COPIA", { exact: true })
    .click();
  await page.getByRole("button", { name: "Eliminar partida" }).click();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(page.getByRole("status")).toHaveText("Partida eliminada.");

  await page.getByRole("button", { name: "Nueva partida" }).click();
  await editor.getByLabel("Código", { exact: true }).fill("MAN-001");
  await editor.getByLabel("Nombre de la partida").fill("Movilización");
  await editor.getByLabel("Precio base manual (USD)").fill("123.45");
  await editor.getByRole("button", { name: "Guardar partida" }).click();
  await expect(detail).toContainText("Precio base manual");
  await page.getByRole("button", { name: "Importar / Exportar" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar Excel" }).click();
  const file = await (await download).path();

  for (const code of ["ALB-021", "MAN-001"]) {
    await page.getByLabel("Más acciones para " + code, { exact: true }).click();
    await page.getByRole("button", { name: "Eliminar partida" }).click();
    await page.getByRole("button", { name: "Confirmar eliminación" }).click();
    await expect(
      page.getByLabel("Más acciones para " + code, { exact: true }),
    ).toHaveCount(0);
  }
  await page.getByLabel("Archivo CSV o Excel").setInputFiles({
    name: "partidas.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await import("node:fs/promises").then((fs) => fs.readFile(file!)),
  });
  await page.getByRole("button", { name: "Confirmar importación" }).click();
  await expect(page.getByText("Partidas importadas: 2")).toBeVisible();
  await page.getByRole("button", { name: /Muro de tabique/ }).click();
  await expect(detail).toContainText(/57[,.]75/);
  await detail.getByRole("link", { name: "Abrir en Motor APU" }).click();
  await expect(page.locator(".apu-item-title")).toContainText("ALB-021");
  await expect(page.locator(".apu-item-title")).toContainText(/57[,.]75/);
});
