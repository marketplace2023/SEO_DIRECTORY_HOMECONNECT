import { expect, origins, test } from "./fixtures";
import { subcategories } from "../src/data/catalog";

test("el perfil conserva especialidades y permite encontrar un único resultado por ciudad", async ({
  page,
  context,
}) => {
  await page.goto(origins.contractor + "/#/workspace/contractor/profile");
  await page.getByText(/Profesiones secundarias/).click();
  await page
    .locator("#profile-services details")
    .getByRole("checkbox", { name: "Plomería", exact: true })
    .check();
  const areas = page.getByRole("group", {
    name: "Subcategorías profesionales",
  });
  const plumbing = subcategories.find(
    (area) => area.categoryId === "plumbing",
  )!;
  await areas
    .getByRole("checkbox", { name: plumbing.name.es, exact: true })
    .check();
  const city = page.getByRole("combobox", { name: "Buscar ciudad de cobertura" });
  for (const name of ["Orlando", "Tampa"]) {
    await city.fill(name);
    await page.getByRole("option", { name: new RegExp(name + ".*Florida") }).click();
  }
  const saving = page.waitForResponse(
    (response) =>
      response.url().includes("/api/demo/commands") &&
      response.request().postDataJSON()?.type === "profile",
  );
  await page
    .getByRole("button", { name: "Guardar ficha", exact: true })
    .click();
  expect((await saving).ok()).toBe(true);
  await page.reload();
  await expect(page.getByLabel("Categoría principal")).toHaveValue(
    "remodeling",
  );
  await expect(page.getByLabel(/Ciudades de cobertura/)).toHaveValue(
    /Orlando.*Tampa/,
  );
  const directory = await context.newPage();
  for (const [category, location] of [
    ["remodeling", "Orlando"],
    ["plumbing", "Tampa"],
  ]) {
    const params = new URLSearchParams({
      category,
      city: location,
      region: "Florida",
    });
    if (category === "plumbing") params.set("subcategory", plumbing.id);
    await directory.goto(origins.web + "/#/professionals?" + params);
    await expect(
      directory.locator('.directory-grid [data-professional="ruiz"]'),
    ).toHaveCount(1);
  }
});

test("notifica mensajes entrantes, conserva el historial y persiste la lectura", async ({
  page,
  context,
}) => {
  const contractor = await context.newPage();
  await contractor.goto(origins.contractor + "/#/workspace/contractor");
  const menu = contractor
    .locator(".dashboard-sidebar")
    .getByRole("button", { name: /^Mensajes/ });
  await expect(menu).toBeVisible();
  const ownerPath = "/#/workspace/owner/messages?professional=ruiz";
  await page.goto(ownerPath);
  await page
    .getByRole("textbox", { name: "Mensaje", exact: true })
    .fill("Consulta de cobertura para mi proyecto");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByRole("log")).toContainText(
    "Consulta de cobertura para mi proyecto",
  );
  await contractor.getByLabel("Alertas del panel").click();
  const notice = contractor.getByRole("link", {
    name: /Consulta de cobertura para mi proyecto/,
  });
  await expect(notice).toBeVisible();
  await notice.click();
  await expect(contractor.getByRole("log")).toContainText(
    "Consulta de cobertura para mi proyecto",
  );
  await expect(
    contractor.getByRole("button", { name: /Carolina/ }),
  ).not.toContainText("sin leer");
  await contractor
    .getByRole("textbox", { name: "Mensaje", exact: true })
    .fill("Sí, podemos revisar la zona");
  await contractor.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByRole("log")).toContainText(
    "Sí, podemos revisar la zona",
  );
  await contractor.reload();
  await expect(contractor.getByRole("log")).toContainText(
    "Sí, podemos revisar la zona",
  );
  await expect(
    contractor.getByRole("button", { name: /Carolina/ }),
  ).not.toContainText("sin leer");
});
