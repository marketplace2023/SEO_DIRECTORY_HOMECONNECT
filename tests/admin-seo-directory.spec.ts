import { test, expect, origins } from "./fixtures";

test("El directorio administra fuentes y registra la publicación manual de contenido", async ({
  page,
}) => {
  await page.goto(origins.admin + "/#/workspace/admin/seo");
  await expect(
    page.getByRole("heading", { name: "Directorio y contenidos", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nueva fuente", exact: true }).click();
  const source = page.getByRole("dialog", { name: "Nueva fuente local" });
  await source.getByLabel("Nombre").fill("Guía de servicios de Georgia");
  await source.getByLabel("Tipo de fuente").selectOption("maps");
  await source
    .getByLabel("URL de la fuente")
    .fill("https://fuentes.example.test/georgia");
  await source.getByRole("button", { name: "Guardar registro" }).click();
  await expect(source).toBeHidden();
  const directory = page.getByRole("row", {
    name: /Guía de servicios de Georgia/,
  });
  await expect(directory).toContainText("Mapa local");
  await directory.getByRole("button", { name: /Editar fuente/ }).click();
  const editSource = page.getByRole("dialog", { name: "Editar fuente local" });
  await editSource.getByLabel("Activo").uncheck();
  await editSource.getByRole("button", { name: "Guardar registro" }).click();
  await expect(directory).toContainText("Inactiva");

  await page
    .getByRole("button", { name: "Registrar contenido final", exact: true })
    .click();
  const content = page.getByRole("dialog", {
    name: "Registrar contenido final",
  });
  await content.getByLabel("Cliente / contratista").selectOption("ruiz");
  await content.getByLabel("Tipo de contenido").selectOption("update");
  await content
    .getByLabel("Título")
    .fill("Actualización de servicios de invierno");
  await content
    .getByLabel("Contenido final")
    .fill("El cliente confirmó los servicios para esta temporada.");
  await content.getByRole("button", { name: "Guardar registro" }).click();
  const recent = page.getByRole("row", {
    name: /Actualización de servicios de invierno/,
  });
  await expect(recent).toContainText("En revisión");
  await recent.getByRole("button", { name: "Editar contenido" }).click();
  const editContent = page.getByRole("dialog", {
    name: "Editar contenido final",
  });
  await editContent.getByLabel("Estado").selectOption("published");
  await editContent
    .getByLabel("URL de origen")
    .fill("https://fuentes.example.test/invierno");
  await editContent
    .getByLabel("Evidencia")
    .fill("Publicación confirmada por el cliente.");
  await editContent
    .getByLabel("Fecha y hora de publicación")
    .fill("2025-10-15T10:00");
  await editContent.getByRole("button", { name: "Guardar registro" }).click();
  await expect(recent).toContainText("Publicado");
  await page.getByLabel("Estado del contenido").selectOption("pending");
  await expect(recent).toHaveCount(0);

  await page.getByRole("button", { name: "Nuevo backlink" }).click();
  const backlink = page.getByRole("dialog", { name: "Registrar backlink" });
  await backlink.getByLabel("Cliente / contratista").selectOption("ruiz");
  await backlink
    .getByLabel("URL de origen")
    .fill("https://fuentes.example.test/georgia");
  await backlink
    .getByLabel("URL de destino")
    .fill("https://contratista.example.test/servicios");
  await backlink.getByRole("button", { name: "Guardar registro" }).click();
  await expect(
    page.getByRole("row", { name: /fuentes.example.test.*Editar backlink/ }),
  ).toBeVisible();
  await page.reload();
  await expect(recent).toContainText("Publicado");

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar Excel" }).click();
  expect((await downloading).suggestedFilename()).toBe(
    "directorio-y-contenidos.xlsx",
  );
  await page.getByRole("button", { name: "Páginas del directorio" }).click();
  await expect(
    page.getByText("Páginas por localidad y servicio"),
  ).toBeVisible();
});
