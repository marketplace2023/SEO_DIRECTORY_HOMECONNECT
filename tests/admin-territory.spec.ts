import { randomUUID } from "node:crypto";
import { expect, origins, test } from "./fixtures";

test("Zonas y ZIP conecta el registro, la asignación y la disponibilidad en el marketplace", async ({
  page,
  request,
  demoSession,
}) => {
  const api = (path: string) =>
    "http://127.0.0.1:5197" + path + "?session=" + demoSession;
  const login = async (email: string, application: string) => {
    const response = await request.post(api("/api/auth/login"), {
      data: { email, application, password: "Servinexo2026!" },
    });
    await expect(response).toBeOK();
    return { Authorization: "Bearer " + (await response.json()).token };
  };
  const admin = await login("admin@example.test", "admin");
  const customer = await login("carolina@example.test", "web");
  const snapshot = async () =>
    (
      await request.get(api("/api/admin/operations"), { headers: admin })
    ).json();
  await page.goto(origins.admin + "/#/workspace/admin/coverage");
  await expect(
    page.getByRole("heading", { name: "Zonas y ZIP", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nueva zona" }).click();
  await page.getByLabel("Nombre de la zona").fill("Zona de prueba QA");
  await page
    .getByText("Categorías habilitadas en la zona", { exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Techos y cubiertas", exact: true })
    .check();
  await page.getByRole("button", { name: "Guardar zona" }).click();
  await expect(page.getByText("Zona guardada.", { exact: true })).toBeVisible();
  const territory = (await snapshot()).coverage;
  const zone = territory.zones.find(
    (row: { name: string }) => row.name === "Zona de prueba QA",
  );

  await page.getByRole("button", { name: "Nueva ciudad" }).click();
  await page.getByLabel("Nombre de la ciudad").fill("Ciudad piloto QA");
  await page
    .getByRole("combobox", { name: "Condado de la ciudad" })
    .selectOption("cobb");
  await page
    .getByRole("combobox", { name: "Zona de la ciudad" })
    .selectOption(zone.id);
  await page.getByRole("button", { name: "Guardar ciudad" }).click();
  await expect(
    page.getByText("Ciudad guardada.", { exact: true }),
  ).toBeVisible();
  const city = (await snapshot()).coverage.cities.find(
    (row: { name: string }) => row.name === "Ciudad piloto QA",
  );

  await page.getByRole("button", { name: "Nuevo ZIP" }).click();
  await page.getByLabel("Código postal ZIP").fill("30061");
  await page
    .getByRole("combobox", { name: "Ciudad objetivo" })
    .selectOption(city.id);
  await page.getByRole("button", { name: "Guardar ZIP" }).click();
  await expect(page.getByText("ZIP guardado.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Asignar cobertura" }).click();
  await page
    .getByRole("combobox", { name: "Contratista", exact: true })
    .selectOption("peachtree");
  await page
    .getByRole("checkbox", { name: "Zona de prueba QA", exact: true })
    .check();
  await page.getByRole("button", { name: "Guardar cobertura" }).click();
  await expect(
    page.getByText("Cobertura asignada.", { exact: true }),
  ).toBeVisible();

  const publicZip = origins.web + "/#/professionals?city=30061";
  const web = await page.context().newPage();
  await web.goto(publicZip);
  await expect(
    web.getByText("Peachtree Roof Studio", { exact: true }).first(),
  ).toBeVisible();
  const quote = (location: string, categoryId = "roofing") =>
    request.post(api("/api/demo/commands"), {
      headers: customer,
      data: {
        type: "request",
        actor: "owner",
        actingProfessional: "ruiz",
        id: randomUUID(),
        at: new Date().toISOString(),
        value: {
          title: "Proyecto territorial QA",
          categoryId,
          serviceId: categoryId + "-1",
          location,
          description: "Alcance de prueba para cobertura territorial.",
          date: "",
          budget: null,
        },
      },
    });
  await expect(await quote("30061")).toBeOK();
  expect((await quote("30061", "plumbing")).status()).toBe(409);

  const failedImport = await request.post(api("/api/admin/operations"), {
    headers: admin,
    data: {
      action: "zip-import",
      rows: [
        { zip: "30063", cityId: city.id, active: true },
        { zip: "30064", cityId: "no-existe", active: true },
      ],
    },
  });
  expect(failedImport.status()).toBe(409);
  expect(
    (await snapshot()).zips.some((row: { zip: string }) => row.zip === "30063"),
  ).toBe(false);

  await page.getByRole("button", { name: "Importar ZIP", exact: true }).click();
  await page.getByLabel("Archivo ZIP").setInputFiles({
    name: "zip.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("ZIP,Ciudad ID,Estado\n30063," + city.id + ",Activo\n"),
  });
  await page.getByRole("button", { name: "Aplicar importación" }).click();
  await expect(
    page.getByText("1 ZIP importados.", { exact: true }),
  ).toBeVisible();
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar ZIP Excel" }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("home-connect-zip.xlsx");

  await page.getByRole("button", { name: /^Zonas \(/ }).click();
  await page
    .getByRole("button", { name: "Editar zona Zona de prueba QA" })
    .click();
  await page
    .getByRole("combobox", { name: "Estado de publicación", exact: true })
    .selectOption("hidden");
  await page.getByRole("button", { name: "Guardar zona" }).click();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: "Zona de prueba QA" })
      .filter({ hasText: "Oculto" }),
  ).toBeVisible();
  await expect
    .poll(async () => {
      const result = await request.get(api("/api/public/marketplace"));
      return (await result.json()).zips.some(
        (row: { zip: string }) => row.zip === "30061",
      );
    })
    .toBe(false);
  expect((await quote("Ciudad piloto QA, Georgia 30061")).status()).toBe(409);
  await web.reload();
  await expect(
    web.getByText("Peachtree Roof Studio", { exact: true }),
  ).toHaveCount(0);

  await page
    .getByRole("button", { name: "Eliminar zona Zona de prueba QA" })
    .click();
  await page.getByRole("button", { name: "Confirmar eliminación" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Reasigna las ciudades y contratistas",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
  await web.close();
});
