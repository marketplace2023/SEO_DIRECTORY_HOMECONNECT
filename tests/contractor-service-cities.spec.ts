import { expect, origins, test } from "./fixtures";
import { publicSubcategories as subcategories } from "../src/data/catalog";

test.use({ autoLogin: false });

test("el registro conecta las nueve combinaciones de ciudad y profesión y permite retirar cobertura", async ({
  page, context, demoSession,
}) => {
  await page.goto(origins.contractor + "/#/register");
  await page.getByLabel("Nombre profesional o empresa").fill("Equipo eléctrico de prueba");
  await page.getByLabel("Correo electrónico").fill("cobertura@example.test");
  await page.locator('input[name="password"]').fill("Prueba2026!");
  await page.locator('input[name="confirmation"]').fill("Prueba2026!");
  await page.getByRole("combobox", { name: "Especialidad", exact: true }).selectOption("electrical");
  await page.getByLabel("País de residencia").selectOption("España");
  await page.getByLabel("Ciudad de residencia o sede").fill("Alcalá de Henares");
  await page.getByText("Profesiones secundarias", { exact: true }).click();
  await page.getByRole("checkbox", { name: "Plomería", exact: true }).check();
  await page.getByRole("checkbox", { name: "Pintura", exact: true }).check();
  await page.getByText("Subcategorías profesionales", { exact: true }).click();
  const categories = ["electrical", "plumbing", "painting"];
  const areas = categories.map((category) => subcategories.find((area) => area.categoryId === category)!);
  for (const area of areas)
    await page.getByRole("checkbox", { name: area.name.es, exact: true }).check();
  const picker = page.getByRole("combobox", { name: "Buscar ciudad de cobertura" });
  const cities = ["Madrid", "Getafe", "Leganés"];
  for (const city of cities) {
    await picker.fill(city);
    await page.getByRole("option", { name: new RegExp("^" + city + ".*España") }).click();
  }
  await page.getByRole("checkbox", { name: /Entiendo/ }).check();
  const registering = page.waitForResponse((response) => response.url().includes("/api/auth/register"));
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click();
  const registered = await registering;
  expect(registered.status()).toBe(201);
  const { user } = await registered.json();

  const api = "http://127.0.0.1:5197/api/";
  const query = "?session=" + demoSession;
  const adminLogin = await context.request.post(api + "auth/login" + query, {
    data: { application: "admin", email: "admin@example.test", password: "Servinexo2026!" },
  });
  const { token } = await adminLogin.json();
  const publication = await context.request.post(api + "demo/commands" + query, {
    headers: { Authorization: "Bearer " + token },
    data: {
      type: "publication", actor: "admin", actingProfessional: "", id: crypto.randomUUID(),
      at: new Date().toISOString(), professionalId: user.professionalId,
    },
  });
  expect(publication.status()).toBe(200);
  const directory = await context.newPage();
  const card = directory.locator(`.directory-grid [data-professional="${user.professionalId}"]`);
  for (const city of cities) {
    for (const [index, category] of categories.entries()) {
      const params = new URLSearchParams({ city, category, subcategory: areas[index].id, country: "España" });
      await directory.goto(origins.web + "/#/professionals?" + params);
      await expect(card).toHaveCount(1);
    }
  }
  const unselectedArea = subcategories.find((area) => area.categoryId === "painting" && area.id !== areas[2].id)!;
  await directory.goto(origins.web + "/#/professionals?" + new URLSearchParams({
    city: "Madrid", category: "painting", subcategory: unselectedArea.id,
  }));
  await expect(card).toHaveCount(0);
  await directory.goto(origins.web + "/#/professionals?" + new URLSearchParams({
    city: "Alcalá de Henares", category: "electrical",
  }));
  await expect(card).toHaveCount(0);
  await directory.goto(origins.web + "/#/professionals/" + user.professionalId);
  await expect(directory.getByRole("heading", { name: "Equipo eléctrico de prueba", exact: true })).toBeVisible();
  await expect(directory.getByText(/Especialidades secundarias.*Plomería.*Pintura/)).toBeVisible();
  const coverage = directory.getByRole("list", { name: "Zonas de servicio" });
  for (const city of cities) await expect(coverage.getByText(city, { exact: true })).toBeVisible();
  await expect(coverage.getByText("Alcalá de Henares")).toHaveCount(0);

  await directory.goto(origins.web + "/#/professionals?category=painting&city=Legan%C3%A9s");
  await expect(card).toHaveCount(1);
  await page.goto(origins.contractor + "/#/workspace/contractor/profile");
  await page.getByRole("button", { name: "Quitar Leganés", exact: true }).click();
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click();
  await expect(page.getByText("Ficha actualizada.", { exact: true })).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Quitar Madrid", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Quitar Leganés", exact: true })).toHaveCount(0);

  await directory.goto(origins.web + "/#/professionals?category=painting&city=Madrid");
  await expect(card).toHaveCount(1);
  await page.getByText(/Profesiones secundarias/).click();
  await page.locator("#profile-services details").getByRole("checkbox", { name: "Pintura", exact: true }).uncheck();
  await page.getByRole("button", { name: "Guardar ficha", exact: true }).click();
  await expect(page.getByText("Ficha actualizada.", { exact: true })).toBeVisible();
  await expect(card).toHaveCount(0);
});
