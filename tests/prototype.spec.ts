import { test, expect } from "./fixtures";

test("la portada muestra las fotografías y secciones principales sin errores", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Profesionales cerca de ti.");
  await expect(page.locator(".market-services li")).toHaveCount(8);
  await expect(page.locator(".market-featured-grid article")).toHaveCount(3);
  await expect(page.locator(".market-project-grid a")).toHaveCount(4);
  for (const img of await page.locator(".market-hero-photo, .market-featured-grid img, .market-project-grid img").all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.screenshot({ path: ".artifacts/home-desktop.png", fullPage: true });
  expect(errors).toEqual([]);
});

test("buscador, filtros y perfil conservan su comportamiento", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("combobox", { name: "¿Qué necesitas?", exact: true })
    .fill("electricidad");
  await page
    .getByRole("button", { name: "Buscar profesionales", exact: true })
    .click();
  const results = page.getByRole("region", { name: "Contratistas disponibles" });
  await expect(results.getByRole("status")).toHaveText(/^[1-9]\d* perfiles publicados$/);
  await page
    .locator(".directory-grid")
    .getByRole("button", { name: "Roswell Circuit Lab", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Roswell Circuit Lab" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Volver a profesionales", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "¿Dónde?", exact: true })
    .fill("Venezuela");
  await page
    .getByRole("listbox", { name: "Ubicaciones sugeridas" })
    .getByRole("option", { name: "Venezuela", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Buscar profesionales", exact: true })
    .click();
  await expect(
    page.getByText("No hay perfiles publicados con estos filtros."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(results.getByRole("status")).toHaveText(/^[1-9]\d* perfiles publicados$/);
});

test("móvil sin desbordamiento y cambio de idioma", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  expect(fits).toBeTruthy();
  await page.locator("#home-projects").scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      page
        .locator(".market-project-grid img").first()
        .evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
  await page.screenshot({ path: ".artifacts/home-mobile.png", fullPage: true });
  await page
    .getByRole("button", { name: "English", exact: true })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Find local pros.",
  );
  await page
    .getByRole("button", { name: "Find professionals", exact: true })
    .click();
  await expect(page.getByRole("region", { name: "Available contractors" }).getByRole("status"))
    .toHaveText(/^[1-9]\d* published profiles$/);
});
