import { test, expect, origins } from "./fixtures";

test("Perfil público edita la ficha, publica contactos y servicios y muestra actividad", async ({
  page,
  context,
}) => {
  await page.goto(origins.contractor + "/#/workspace/contractor/profile");
  await expect(
    page.getByRole("heading", { name: "Perfil público", exact: true }),
  ).toBeVisible();
  await page.getByLabel("Nombre profesional").fill("Ruiz Obras de prueba");
  await page
    .getByLabel("Presentación")
    .fill("Remodelación y acabados con atención a propietarios.");
  await page.getByLabel("Años de experiencia").fill("15");
  await page.getByLabel("Teléfono público").fill("+1 (404) 555-0123");
  await page.getByLabel("Correo público").fill("obra@example.test");
  await page.getByLabel("Horario de atención").fill("Lunes a viernes, 8 a 17");
  await page.getByLabel("Número de WhatsApp").fill("+1 404 555 0123");
  await expect(page.locator(".pp-preview")).toContainText(
    "Ruiz Obras de prueba",
  );
  await page
    .getByRole("combobox", { name: "Categoría principal" })
    .selectOption("painting");
  const service = page.locator(".pp-services").getByRole("checkbox", { name: "Pintura de interiores", exact: true });
  const serviceName = await service.evaluate((element) =>
    element.closest("label")!.textContent!.trim(),
  );
  await service.check();
  await page
    .getByRole("button", { name: "Publicar cambios", exact: true })
    .click();
  await expect(
    page.getByText("Ficha actualizada.", { exact: true }),
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Agregar imagen", exact: true })
    .click();
  await page
    .getByLabel("Título del trabajo", { exact: true })
    .fill("Foto de exhibición");
  await page
    .getByRole("combobox", { name: "Tipo de imagen" })
    .selectOption("photo");
  await page.locator('input[type="file"]').setInputFiles({
    name: "foto.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVQIHWP4DwABAQEAG7buVgAAAABJRU5ErkJggg==",
      "base64",
    ),
  });
  await page
    .getByRole("checkbox", { name: /Autorizo publicar esta imagen/ })
    .check();
  await page.getByRole("button", { name: /Subir archivo/ }).click();
  await expect(
    page.getByText("Archivo guardado.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Galería \(/ }).click();
  await expect(page.locator(".pp-gallery")).toContainText("Foto de exhibición");
  await page.getByText("Foto de perfil y portada", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Portada", exact: true })
    .selectOption({ label: "Foto de exhibición" });
  await page
    .getByRole("button", { name: "Guardar ficha", exact: true })
    .click();
  await expect(
    page.getByText("Ficha actualizada.", { exact: true }),
  ).toBeVisible();

  const publicPage = await context.newPage();
  await publicPage.goto(origins.web + "/#/professionals/ruiz");
  await expect(
    publicPage.getByRole("heading", {
      name: "Ruiz Obras de prueba",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    publicPage.getByRole("link", { name: "+1 (404) 555-0123" }),
  ).toHaveAttribute("href", "tel:+14045550123");
  await expect(
    publicPage.getByRole("link", { name: "obra@example.test" }),
  ).toBeVisible();
  await expect(
    publicPage.getByText("Horario · Lunes a viernes, 8 a 17"),
  ).toBeVisible();
  await expect(
    publicPage
      .locator(".profile-services-grid")
      .getByText(serviceName, { exact: true }),
  ).toBeVisible();
  await expect(publicPage.locator(".fur-hero > img")).toHaveAttribute(
    "src",
    /\/media\//,
  );
  const click = publicPage.waitForResponse(
    (response) =>
      response.url().includes("/api/local-seo/event") &&
      response.request().postDataJSON()?.kind === "contact_click",
  );
  await publicPage
    .getByRole("button", { name: "Solicitar presupuesto", exact: true })
    .click();
  expect((await click).ok()).toBeTruthy();
  await page.reload();
  await expect(
    page.getByText("Clics en contacto", { exact: true }).locator(".."),
  ).toContainText("1");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
