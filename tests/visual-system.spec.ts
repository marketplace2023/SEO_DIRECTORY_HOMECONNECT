import { test, expect, origins } from "./fixtures";

test("inicio y servicios explican las credenciales sin añadir el bloque al directorio", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const route of ["/", "/categories", "/catalog"]) {
    await page.goto("/#" + route);
    const block = page.getByRole("region", { name: "Encuentra contratistas locales con confianza" });
    await expect(block).toBeVisible();
    await expect(block.getByRole("listitem")).toHaveText([
      "Empresa registrada", "Licencia verificada", "Seguro verificado",
    ]);
    await expect(block).toContainText("Los requisitos de licencia varían según la profesión.");
    expect(await block.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("region", { name: "Find local contractors with confidence" })
    .getByRole("listitem")).toHaveText(["Registered business", "Verified license", "Verified insurance"]);
  await page.goto("/#/professionals");
  await expect(page.locator(".directory-title")).toContainText("Compare services and credentials before requesting a quote.");
  await expect(page.locator(".credential-overview")).toHaveCount(0);
});

test("portada: familias filtran el catálogo y las cinco tarjetas abren su especialidad", async ({
  page,
}) => {
  await page.goto("/");
  const trades = page.getByRole("tablist");
  await trades.getByRole("tab", { name: "Exterior", exact: true }).click();
  await expect(
    trades.getByRole("tab", { name: "Exterior", exact: true }),
  ).toHaveAttribute("data-state", "active");
  await expect(page.locator(".home-category-grid")).toContainText(
    "Techos y cubiertas",
  );
  await expect(page.locator(".home-category-grid")).not.toContainText(
    "Plomería",
  );
  await trades.getByRole("tab", { name: "Instalaciones", exact: true }).click();
  await expect(page.locator(".home-category-grid")).toContainText("Plomería");
  const featured = page.locator(".home-featured-trades");
  await expect(featured.getByRole("link")).toHaveCount(5);
  for (const category of ["roofing", "plumbing", "hvac", "flooring", "electrical"]) {
    const tile = featured.locator(`a[href="#/categories/${category}"]`);
    await tile.scrollIntoViewIfNeeded();
    await expect.poll(() => tile.locator("img").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
    await tile.click();
    await expect(page).toHaveURL(new RegExp(`/categories/${category}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goBack();
  }
});

test("portada: cotización y directorio accesibles por teclado, sin desbordamiento en móvil", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const action = page
    .locator(".home-welcome")
    .getByRole("button", {
      name: "Cuéntanos tu proyecto",
      exact: true,
    });
  await action.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/quote/);
  await page.goto("/");
  await expect(
    page.locator(".home-welcome"),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect.poll(() => page.locator(".home-welcome-image").evaluate((img) => img.naturalWidth)).toBeGreaterThan(0);
  await page.locator(".home-welcome").getByRole("button", { name: "Encontrar contratistas" }).press("Enter");
  await expect(page).toHaveURL(/#\/professionals$/);
});

test("portada: navegación, idioma, búsqueda por código postal y acceso por perfil", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  const services = nav.getByRole("button", { name: "Servicios", exact: true });
  await services.click();
  await expect(nav.getByRole("link", { name: "Categorías y subcategorías" })).toBeVisible();
  await services.press("Escape");
  await expect(services).toHaveAttribute("aria-expanded", "false");
  await services.click();
  await nav.getByRole("link", { name: "Categorías y subcategorías" }).click();
  await expect(page).toHaveURL(/#\/categories$/);
  await page.goto("/");
  await nav.getByRole("button", { name: "Solicitar cotización" }).click();
  await expect(page).toHaveURL(/#\/quote$/);
  await page.goto("/");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Start your home project");
  const headerSearch = page.getByRole("search", { name: "Find professionals" });
  await headerSearch.getByRole("combobox", { name: "What do you need?" }).fill("roofing");
  await headerSearch.getByRole("combobox", { name: "Where?" }).fill("30047");
  await headerSearch.getByRole("button", { name: "Find professionals" }).click();
  await expect(page).toHaveURL(/#\/professionals\?.*30047|#\/professionals\?.*lilburn/i);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "English", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.locator(".home-audiences").getByRole("link", { name: /For homeowners/ }).click();
  await expect(page).toHaveURL(/#\/quote$/);
  await page.goto("/");
  await page.locator(".home-audiences").getByRole("link", { name: /For contractors/ }).click();
  await expect(page).toHaveURL(origins.web + "/#/register?role=contractor");
  await expect(page.getByRole("button", { name: "Contratista", exact: true })).toHaveAttribute("aria-pressed", "true");
});
