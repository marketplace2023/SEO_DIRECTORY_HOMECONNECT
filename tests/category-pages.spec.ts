import { test, expect } from "./fixtures";
import { categories, services, subcategories } from "../src/data/catalog";
import {
  categoryGuides,
  subcategoryConcepts,
} from "../src/data/category-guides";
import { serviceGuide, subcategoryWhen } from "../src/data/service-guides";

test.use({ autoLogin: false });

test("guías editoriales completas para todas las categorías y subcategorías", () => {
  expect(Object.keys(categoryGuides).sort()).toEqual(
    categories.map((category) => category.id).sort(),
  );
  expect(Object.keys(subcategoryConcepts).sort()).toEqual(
    subcategories.map((area) => area.id).sort(),
  );
  for (const language of ["es", "en"] as const) {
    const concepts = Object.values(categoryGuides).map(
      (guide) => guide.concept[language],
    );
    const areas = Object.values(subcategoryConcepts).map(
      (concept) => concept[language],
    );
    expect(new Set(concepts).size).toBe(48);
    expect(new Set(areas).size).toBe(96);
    expect(concepts.every((text) => text.trim().length > 0)).toBe(true);
    expect(areas.every((text) => text.trim().length > 0)).toBe(true);
    const scenarios = subcategories.map(
      (area) => subcategoryWhen(area.id)?.[language],
    );
    expect(scenarios.every((text) => text?.trim())).toBe(true);
    expect(new Set(scenarios).size).toBe(subcategories.length);
    const details = services.map(serviceGuide);
    expect(
      details.every(
        (service) =>
          service.scope?.[language] &&
          service.requirements?.[language] &&
          service.completion[language],
      ),
    ).toBe(true);
    expect(
      new Set(details.map((service) => service.scope?.[language])).size,
    ).toBe(services.length);
    expect(
      Object.values(categoryGuides).every(
        (guide) => guide.when[language].trim().length > 0,
      ),
    ).toBe(true);
  }
});

test("categoría y fichas exponen alcances por servicio y conservan la selección al cotizar", async ({
  page,
}) => {
  await page.goto("/#/categories/hvac");
  const equipment = page.locator(
    '[data-category-subcategory="hvac-installation"]',
  );
  const serviceBox = equipment.getByRole("link", {
    name: "Instalación de aire acondicionado",
    exact: true,
  });
  await expect(serviceBox).toHaveText("Instalación de aire acondicionado");
  await expect(serviceBox.locator("svg")).toHaveCount(1);
  await equipment.getByRole("link", { name: "Explorar subcategoría" }).click();
  await expect(page.locator("[data-category-when]")).toContainText(
    "instalas o sustituyes un equipo",
  );
  await page
    .getByRole("link", {
      name: "Instalación de aire acondicionado",
      exact: true,
    })
    .click();
  await expect(page).toHaveTitle(
    "Instalación de aire acondicionado · HOME CONNECT",
  );
  await expect(page.locator("[data-service-scope]")).toContainText(
    "prueba de enfriamiento",
  );
  await expect(
    page.getByText(/Adaptar ductos, añadir un circuito/),
  ).toBeVisible();
  await expect(page.locator("[data-service-deliverable]")).toContainText(
    "termostato",
  );
  await expect(
    page.getByRole("heading", { name: "Proceso de contratación" }),
  ).toBeVisible();
  const coverage = page.getByRole("region", { name: "Mapa de cobertura por categoría" });
  await expect(coverage).toBeVisible();
  await expect(coverage.locator(".map-results")).toHaveCount(0);
  await expect(page.locator("[data-service-page] + .services-coverage")).toHaveCount(1);
  await expect(
    page
      .getByRole("navigation", { name: "Ruta del servicio" })
      .getByRole("link", { name: "Equipos y ventilación" }),
  ).toHaveAttribute("href", "#/categories/hvac/hvac-installation");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.locator("[data-service-scope]")).toContainText(
    "testing cooling",
  );
  await page
    .locator("[data-service-page]")
    .getByRole("link", { name: "Request a quote" })
    .click();
  await expect(page).toHaveURL(/#\/quote\?service=hvac-1$/);
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await page.locator('input[type="email"]').fill("carolina@example.test");
  await page.locator('input[type="password"]').fill("Servinexo2026!");
  await page.locator('form button[type="submit"]').click();
  await expect(
    page.getByRole("combobox", { name: "Service", exact: true }),
  ).toHaveValue("hvac-1");
});

test("servicios muestra las categorías y subcategorías antes del mapa de cobertura", async ({ page }) => {
  await page.goto("/#/categories");
  await expect(page.locator(".site-header .home-language")).toBeVisible();
  const listings = page.getByRole("region", { name: "Directorio de categorías" });
  const plumbing = listings.locator('[data-category-summary="plumbing"]');
  await expect(plumbing.locator('a[href="#/categories/plumbing/plumbing-installation"]')).toBeVisible();
  const coverage = page.getByRole("region", { name: "Mapa de cobertura por categoría" });
  expect((await coverage.boundingBox())!.y).toBeGreaterThan((await listings.boundingBox())!.y);
  await coverage.getByLabel("Categoría en el mapa").selectOption("plumbing");
  await coverage.getByRole("link", { name: "Gwinnett · 1 categoría" }).click();
  await expect(page).toHaveURL(/coverageCategory=plumbing&coverageCounty=gwinnett/);
  await expect(coverage.locator(".services-coverage-summary a[href^='#/categories/plumbing/']")).toHaveCount(2);
  await expect(coverage.locator(".leaflet-container, .us-city, .map-results")).toHaveCount(0);
  await page.reload();
  await expect(coverage.getByLabel("Condado en el mapa")).toHaveValue("gwinnett");
  await expect(coverage.getByLabel("Categoría en el mapa")).toHaveValue("plumbing");
  await page.goto("/#/catalog");
  await expect(coverage).toHaveCount(1);
  expect((await coverage.boundingBox())!.y).toBeGreaterThan(
    (await page.locator("[data-catalog-category-tile]").last().boundingBox())!.y,
  );
  await expect(page.locator('[data-catalog-category-tile="plumbing"] .services-subcategories a')).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("HVAC explica el concepto, cuándo se necesita y sus dos áreas sin concatenar servicios", async ({
  page,
}) => {
  await page.goto("/#/categories/hvac");
  const concept = page.locator("[data-category-concept]");
  await expect(concept).toContainText(
    "regulan la temperatura, la humedad y la renovación del aire",
  );
  await expect(concept).toContainText(
    "HVAC: calefacción, ventilación y aire acondicionado",
  );
  await expect(
    page.getByRole("heading", { name: "¿Cuándo necesitas un profesional?" }),
  ).toBeVisible();
  await expect(
    page.locator('[data-category-subcategory="hvac-installation"]'),
  ).toContainText("funcionen como un sistema");
  await expect(
    page.locator('[data-category-subcategory="hvac-care"]'),
  ).toContainText("El diagnóstico busca explicar");
  await expect(
    page.locator('[data-category-subcategory="hvac-care"]'),
  ).not.toContainText("Esta área de climatización comprende:");
  await page.screenshot({
    path: ".artifacts/hvac-concept-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: ".artifacts/hvac-concept-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(concept).toContainText(
    "indoor temperature, humidity and air renewal",
  );
  await page.goto("/#/categories/hvac/hvac-care");
  await expect(page.locator("[data-category-concept]")).toContainText(
    "Diagnostics investigates issues",
  );
});

test("el menú de Servicios abre las subcategorías de una categoría a la vez", async ({ page }) => {
  await page.goto("/");
  const services = page.getByRole("button", { name: "Servicios", exact: true });
  const menu = page.locator("#header-services-menu");
  await services.click();
  const main = menu.getByRole("list", { name: "Categorías principales" });
  await expect(main.getByRole("button")).toHaveCount(categories.length);
  await expect(menu.getByRole("link")).toHaveCount(0);

  const plumbing = main.getByRole("button", { name: "Plomería", exact: true });
  await plumbing.press("Enter");
  await expect(menu.getByRole("heading", { name: "Plomería" })).toBeVisible();
  await expect(main).toHaveCount(0);
  const plumbingAreas = menu.getByRole("list", { name: "Subcategorías", exact: true });
  await expect(plumbingAreas.getByRole("link")).toHaveText([
    "Redes y aparatos sanitarios",
    "Fugas y desagües",
  ]);
  const back = menu.getByRole("button", { name: "Volver a categorías" });
  await expect(back).toBeFocused();
  await back.press("Enter");
  await expect(plumbing).toBeFocused();
  await main.getByRole("button", { name: "Techos y cubiertas", exact: true }).click();
  await expect(menu.getByRole("link", { name: "Cubiertas y reemplazos", exact: true })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Fugas y desagües", exact: true })).toHaveCount(0);
  await back.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(services).toBeFocused();
});

test("el menú de categorías en móvil abre la subcategoría en el idioma elegido", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 768 });
  await page.goto("/");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.getByRole("button", { name: "Services", exact: true }).click();
  const menu = page.locator("#header-services-menu");
  const bounds = await menu.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(390);
  await menu.getByRole("button", { name: "Plumbing", exact: true }).click();
  await menu.getByRole("link", { name: "Leaks and drains", exact: true }).click();
  await expect(page).toHaveURL(/#\/categories\/plumbing\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Leaks and drains");
  await expect(menu).toHaveCount(0);
});

test("páginas dedicadas: categorías, búsqueda por subcategoría y alcance exclusivo", async ({
  page,
}) => {
  await page.goto("/");
  const homeIcon = await page
    .locator('.market-services a[href="#/categories/plumbing"] svg')
    .innerHTML();
  await page.getByRole("link", { name: "Ver todos los servicios", exact: true }).click();
  await expect(page).toHaveURL(/#\/categories$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Categorías y subcategorías",
  );
  await expect(page.locator("[data-category-summary]")).toHaveCount(
    categories.length,
  );
  await expect(page.locator("[data-category-summary] svg")).toHaveCount(
    categories.length,
  );
  const plumbingIcon = page.locator(
    '[data-category-summary="plumbing"] .category-icon',
  );
  expect(await plumbingIcon.innerHTML()).toBe(homeIcon);
  await expect(page.locator("[data-category-summary] img")).toHaveCount(0);
  await page
    .getByRole("searchbox", { name: "Buscar categorías o subcategorías" })
    .fill("Daños y conservación");
  await expect(page.locator("[data-category-summary]")).toHaveCount(1);
  await page
    .getByRole("link", { name: "Revestimientos exteriores", exact: true })
    .click();
  await expect(page).toHaveURL(/categories\/siding$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Revestimientos exteriores",
  );
  await expect(page.locator("[data-category-page]")).toContainText(
    "El revestimiento exterior es la capa que recubre las fachadas",
  );
  await expect(page.locator("[data-category-subcategory]")).toHaveCount(2);
  await expect(
    page.getByRole("navigation", { name: "Categorías del catálogo" }),
  ).toHaveCount(0);
  await expect(page).toHaveTitle("Revestimientos exteriores · HOME CONNECT");
  await page.screenshot({
    path: ".artifacts/category-page-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Siding");
  await expect(page).toHaveTitle("Siding · HOME CONNECT");
  await expect(
    page.getByRole("heading", { name: "Subcategories of siding" }),
  ).toBeVisible();
});

test("subcategoría propia: servicios correctos, regreso y enlaces inválidos", async ({
  page,
}) => {
  await page.goto("/#/categories/siding");
  await page
    .locator('[data-category-subcategory="siding-installation"]')
    .getByRole("link", { name: "Explorar subcategoría" })
    .click();
  await expect(page).toHaveURL(/categories\/siding\/siding-installation$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Fachadas y revestimientos",
  );
  await expect(
    page.getByRole("link", { name: "Ver profesionales de esta especialidad" }),
  ).toHaveAttribute(
    "href",
    "#/professionals?category=siding&subcategory=siding-installation",
  );
  await expect(
    page.locator('[data-category-page] a[href^="#/services/"]'),
  ).toHaveCount(2);
  await page
    .getByRole("link", { name: "Revestimiento de fachadas", exact: true })
    .click();
  await expect(page).toHaveURL(/services\/siding-1$/);
  await page.goto("/#/categories/siding/siding-installation");
  await page.getByRole("link", { name: "Volver a la categoría" }).click();
  await expect(page).toHaveURL(/categories\/siding$/);
  await page.goto("/#/categories/plumbing/siding-care");
  await expect(
    page.getByRole("heading", { name: "Esta página no está disponible" }),
  ).toBeVisible();
});

test("categorías en móvil: imágenes completas, búsqueda vacía y enlaces compartibles", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/categories/siding");
  const photo = page.locator('[data-category-page="siding"] header img');
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Revestimientos exteriores",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: ".artifacts/category-page-mobile.png",
    fullPage: true,
  });
  await page.goto("/#/categories");
  await page
    .getByRole("searchbox", { name: "Buscar categorías o subcategorías" })
    .fill("xxxxx-no-existe");
  await expect(
    page.getByRole("heading", { name: "No encontramos esa especialidad" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Limpiar búsqueda" }).click();
  await expect(page.locator("[data-category-summary]")).toHaveCount(
    categories.length,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
