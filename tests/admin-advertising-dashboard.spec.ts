import { daysFrom, subscriptionDay } from "../src/domain/subscriptions";
import { expect, origins, test } from "./fixtures";

test("Publicidad segmenta una campaña, registra resultados y retira la publicación al archivar", async ({
  page,
  request,
  demoSession,
}) => {
  const endpoint = (path: string) =>
    "http://127.0.0.1:5197" +
    path +
    (path.includes("?") ? "&" : "?") +
    "session=" +
    demoSession;
  const session = await request.post(endpoint("/api/auth/login"), {
    data: {
      application: "admin",
      email: "admin@example.test",
      password: "Servinexo2026!",
    },
  });
  const headers = { Authorization: "Bearer " + (await session.json()).token };
  const zip = await request.post(endpoint("/api/admin/operations"), {
    headers,
    data: {
      action: "zip",
      zip: "30046",
      cityId: "lawrenceville-ga",
      active: true,
    },
  });
  expect(zip.ok(), await zip.text()).toBeTruthy();
  await page.goto(origins.admin + "/#/workspace/admin/advertising");
  await page.getByRole("button", { name: "Nueva campaña" }).click();
  const form = page.getByRole("dialog", { name: "Nueva campaña" });
  await form
    .getByLabel("Título de campaña")
    .fill("Campaña de acabados segmentada");
  await form
    .getByRole("combobox", { name: "Contratista" })
    .selectOption("ruiz");
  await form.getByRole("combobox", { name: "Canal" }).selectOption("directory");
  await form.getByLabel("Oferta especial (opcional)").fill("Visita inicial sin costo");
  await form
    .getByRole("combobox", { name: "Zona", exact: true })
    .selectOption("gwinnett");
  await form
    .getByRole("combobox", { name: "ZIP", exact: true })
    .selectOption("30046");
  await form
    .getByLabel("Fin", { exact: true })
    .fill(daysFrom(subscriptionDay(), 5));
  await form.getByLabel("Presupuesto USD").fill("50");
  await form.getByRole("button", { name: "Crear campaña" }).click();
  const row = page.getByRole("row", {
    name: /Campaña de acabados segmentada.*Directorio.*Ver|Campaña de acabados segmentada.*Directorio.*Editar/,
  });
  await expect(row).toBeVisible();

  const publicAds = async (location: string, placement = "directory") => {
    const response = await request.get(
      endpoint(
        "/api/public/marketplace?" +
          new URLSearchParams({ location, placement }),
      ),
    );
    return (await response.json()).ads;
  };
  expect(await publicAds("30046")).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ title: "Campaña de acabados segmentada", offer: "Visita inicial sin costo" }),
    ]),
  );
  expect(await publicAds("")).toHaveLength(0);
  expect(await publicAds("30046", "marketplace")).toHaveLength(0);
  await row.getByRole("button", { name: "Pausar" }).click();
  await expect(row).toContainText("Pausada");
  expect(await publicAds("30046")).toHaveLength(0);
  await row.getByRole("button", { name: "Activar" }).click();
  await expect(row).toContainText("Activa");

  await row.getByRole("button", { name: "Resultados" }).click();
  const measurement = page.getByRole("dialog", {
    name: "Registrar resultados",
  });
  await measurement.getByLabel("Impresiones").fill("200");
  await measurement.getByLabel("Clics").fill("20");
  await measurement.getByLabel("Leads").fill("4");
  await measurement.getByLabel("Inversión USD").fill("50");
  await measurement.getByLabel("Ingresos atribuidos USD").fill("200");
  await measurement.getByRole("button", { name: "Guardar resultados" }).click();
  await expect(row).toContainText("Presupuesto agotado");
  await expect(
    page.getByRole("row", { name: /200.*20.*4.*50,00.*200,00/ }).last(),
  ).toBeVisible();
  expect(await publicAds("30046")).toHaveLength(0);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar CSV" }).click();
  expect((await downloading).suggestedFilename()).toBe("publicidad.csv");

  await row.getByRole("button", { name: "Archivar" }).click();
  await page.getByRole("button", { name: "Confirmar archivo" }).click();
  await page
    .getByRole("combobox", { name: "Estado", exact: true })
    .selectOption("archived");
  await expect(
    page.getByRole("row", {
      name: /Campaña de acabados segmentada.*Archivada/,
    }),
  ).toBeVisible();
});
