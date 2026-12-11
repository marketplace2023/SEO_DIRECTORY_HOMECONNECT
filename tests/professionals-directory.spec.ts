import { expect, test } from "./fixtures";

test("El directorio distingue anuncios y filtra por insignia", async ({
  page,
}) => {
  await page.route("**/api/public/marketplace?**", async (route) => {
    if (
      new URL(route.request().url()).searchParams.get("placement") !==
      "directory"
    )
      return route.continue();
    await route.fulfill({
      json: {
        ads: [
          {
            id: "ad-example",
            professionalId: "ruiz",
            title: "Anuncio ficticio",
            offer: "Inspección con la primera visita",
          },
        ],
        zips: [],
        reviewCounts: { ruiz: 26 },
        popularServiceIds: ["remodeling-1"],
      },
    });
  });
  await page.goto(
    "/#/professionals?category=remodeling&city=Miami&region=Florida",
  );
  const sponsored = page.getByRole("region", {
    name: "Contratistas patrocinados",
  });
  await expect(sponsored.getByText("Anuncio ficticio")).toBeVisible();
  await expect(sponsored.getByText("Patrocinado", { exact: true })).toBeVisible();
  await expect(sponsored.locator(".professional-card-verifications")).toHaveCount(0);
  await expect(page.getByLabel("Ordenar resultados")).toHaveValue("recommended");
  await expect(
    sponsored.getByRole("link", { name: "Ver perfil de Construcciones Ruiz" }),
  ).toHaveAttribute("href", /professionals\/ruiz/);
  await expect(sponsored.getByText("(26 reseñas)", { exact: true })).toBeVisible();
  await expect(sponsored.getByText("Inspección con la primera visita")).toBeVisible();
  const sponsorQuote = sponsored.getByRole("link", { name: "Solicitar cotización" });
  await expect(sponsorQuote).toHaveAttribute("href", /professional=ruiz&location=Miami&service=remodeling-1&source=directory/);
  await expect(sponsorQuote).toHaveCSS("color", "rgb(255, 255, 255)");
  const sideAd = page.getByRole("region", { name: "Anuncio patrocinado" });
  await expect(sideAd.getByText("Inspección con la primera visita")).toBeVisible();
  await expect(sideAd.getByRole("link", { name: "Solicitar cotización" })).toHaveAttribute("href", /professional=ruiz/);
  const card = page.locator('.directory-grid [data-professional="ruiz"]');
  await expect(
    card.getByRole("link", { name: "Solicitar cotización" }),
  ).toHaveAttribute("href", /professional=ruiz/);
  await expect(
    card.getByRole("button", { name: "Ver perfil", exact: true }),
  ).toBeVisible();
  const filters = page.getByRole("complementary", {
    name: "Filtros de contratistas",
  });
  const registration = filters.getByRole("checkbox", {
    name: /Registro empresarial/,
  });
  await filters.getByRole("checkbox", { name: "Ofertas especiales" }).check();
  await expect(page).toHaveURL(/offers=1/);
  await expect(page.locator(".directory-grid article")).toHaveCount(1);
  await filters.getByRole("checkbox", { name: "Ofertas especiales" }).click();
  await expect(filters.getByRole("checkbox", { name: "Ofertas especiales" })).not.toBeChecked();
  await registration.click();
  await expect(registration).toBeChecked();
  await expect(page).toHaveURL(/badge=business-registration/);
  await expect(page.getByText("0 perfiles publicados")).toBeVisible();
  await expect(sponsored).toHaveCount(0);
  await registration.click();
  await expect(registration).not.toBeChecked();
  await expect(card).toBeVisible();
});

test("los patrocinados se recorren en una fila y conservan sus accesos en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const professionals = ["ruiz", "habita", "peachtree", "gwinnett", "atlanta-clima"];
  await page.route("**/api/public/marketplace?**", async (route) => {
    if (new URL(route.request().url()).searchParams.get("placement") !== "directory")
      return route.continue();
    await route.fulfill({ json: {
      ads: professionals.map((professionalId, index) => ({
        id: `ad-${index}`, title: `Campaña ${index + 1}`, professionalId,
      })),
      zips: [],
    } });
  });
  await page.goto("/#/professionals");
  const sponsored = page.getByRole("region", { name: "Contratistas patrocinados" });
  const track = sponsored.locator(".directory-sponsor-grid");
  const cards = sponsored.getByRole("article");
  await expect.poll(() => cards.evaluateAll((elements) =>
    [elements.length, new Set(elements.map((card) => card.getBoundingClientRect().top)).size],
  )).toEqual([professionals.length, 1]);
  const next = sponsored.getByRole("button", { name: "Anuncios siguientes" });
  await expect(next).toHaveCSS("color", "rgb(255, 255, 255)");
  const previous = sponsored.getByRole("button", { name: "Anuncios anteriores" });
  await expect(previous).toBeDisabled();
  await next.click();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await previous.click();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBe(0);
  await cards.first().getByRole("link", { name: "Solicitar cotización" }).click();
  await expect(page).toHaveURL(/#\/quote\?professional=ruiz&/);
});

test("El directorio muestra servicios cotizados, contratistas filtrados, mapa y cotización", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(
    "/#/professionals?category=remodeling&city=Miami&region=Florida",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /remodelación.*Miami/i,
  );
  const filters = page.getByRole("complementary", {
    name: "Filtros de contratistas",
  });
  const tools = page.getByRole("complementary", { name: "Cotización y mapa" });
  const featured = page.getByRole("region", {
    name: "Servicios más cotizados",
  });
  const results = page.getByRole("region", {
    name: "Contratistas disponibles",
  });
  await expect(
    featured.locator('a[href="#/services/remodeling-1"]'),
  ).toBeVisible();
  await expect(featured.locator("img")).toHaveCount(0);
  await expect(
    results.getByRole("button", { name: "Construcciones Ruiz", exact: true }),
  ).toBeVisible();
  await expect(
    results.getByRole("button", { name: "Estudio Habita", exact: true }),
  ).toBeVisible();
  const preview = tools.getByRole("region", { name: "Mapa de contratistas" });
  await expect(preview.locator(".leaflet-interactive").first()).toBeVisible();
  const [left, middle, bottom, right] = await Promise.all([
    filters.boundingBox(),
    featured.boundingBox(),
    results.boundingBox(),
    tools.boundingBox(),
  ]);
  expect(left!.x).toBeLessThan(middle!.x);
  expect(middle!.x).toBeLessThan(right!.x);
  expect(middle!.y).toBeGreaterThan(bottom!.y);

  await filters
    .getByRole("combobox", { name: "Subcategoría", exact: true })
    .selectOption("remodeling-installation");
  await expect(page).toHaveURL(/subcategory=remodeling-installation/);
  await expect(
    results.getByRole("button", { name: "Construcciones Ruiz", exact: true }),
  ).toBeVisible();

  await tools
    .getByRole("combobox", { name: "Servicio para cotizar" })
    .selectOption("remodeling-1");
  await tools.getByLabel("Ciudad o ZIP del proyecto").fill("33101");
  await tools.getByLabel("Fecha deseada (opcional)").fill("2030-01-15");
  await tools.getByRole("button", { name: "Comenzar cotización" }).click();
  await expect(page).toHaveURL(
    /#\/quote\?category=remodeling&service=remodeling-1&location=33101&date=2030-01-15/,
  );
  await expect(
    page.getByRole("combobox", { name: "Servicio", exact: true }),
  ).toHaveValue("remodeling-1");
  await expect(page.getByLabel("Ciudad y país")).toHaveValue("33101");
  await expect(page.getByLabel("Fecha deseada (opcional)")).toHaveValue(
    "2030-01-15",
  );
});

test("Buscar por ZIP de Lilburn permite ampliar el radio, ordenar y filtrar experiencia", async ({ page }) => {
  await page.goto("/#/professionals");
  const search = page.getByRole("search", { name: "Buscar profesionales" });
  await search.getByRole("combobox", { name: "¿Qué necesitas?" }).fill("Techos y cubiertas");
  await search.getByRole("combobox", { name: "¿Dónde?" }).fill("30047");
  await search.getByRole("button", { name: "Buscar profesionales" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Lilburn, GA");
  const radius = page.getByRole("combobox", { name: /Área de servicio/ });
  await radius.selectOption("50");
  await expect(page).toHaveURL(/radius=50/);
  const results = page.getByRole("region", { name: "Contratistas disponibles" });
  await expect(results.getByText("Peachtree Roof Studio", { exact: true })).toBeVisible();
  await results.getByLabel("Ordenar resultados").selectOption("experience");
  await expect(page).toHaveURL(/sort=experience/);
  await page.getByRole("combobox", { name: "Años de experiencia" }).selectOption("20");
  await expect(results.getByText("Peachtree Roof Studio", { exact: true })).toHaveCount(0);
});

test("En móvil se pueden abrir los filtros y los resultados sin desbordar la página", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    "/#/professionals?category=remodeling&city=Miami&region=Florida",
  );
  const filters = page.getByRole("complementary", {
    name: "Filtros de contratistas",
  });
  await expect(filters).toHaveCSS("position", "static");
  await expect(
    page.getByRole("complementary", { name: "Cotización y mapa" }),
  ).toHaveCSS("position", "static");
  const category = filters.getByRole("combobox", {
    name: "Categoría",
    exact: true,
  });
  await expect(category).toBeHidden();
  await filters.getByRole("button", { name: "Mostrar filtros" }).click();
  await expect(category).toBeVisible();
  await expect(category).toHaveValue("remodeling");
  const results = page.getByRole("region", {
    name: "Contratistas disponibles",
  });
  await results
    .getByRole("button", { name: "Construcciones Ruiz", exact: true })
    .click();
  await expect(page).toHaveURL(/#\/professionals\/ruiz$/);
  await page.goBack();
  await expect(results).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("Al bajar y subir el directorio, el listado se mueve y los laterales quedan fijos", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/professionals");
  const filters = page.getByRole("complementary", {
    name: "Filtros de contratistas",
  });
  const tools = page.getByRole("complementary", { name: "Cotización y mapa" });
  const results = page.getByRole("region", {
    name: "Contratistas disponibles",
  });
  await expect(results.getByRole("article").first()).toBeVisible();
  await expect(tools.locator(".leaflet-interactive").first()).toBeVisible();

  const columns = [filters, tools];
  const readTop = () =>
    Promise.all(
      columns.map((column) =>
        column.evaluate((element) => element.getBoundingClientRect().top),
      ),
    );
  for (const column of columns) {
    await expect(column).toHaveCSS("position", "sticky");
    await expect(column).toHaveCSS("overflow-y", "visible");
    await expect(column).toHaveCSS("max-height", "none");
  }
  const original = await readTop();
  await page.evaluate(() => window.scrollTo({ top: 360, behavior: "instant" }));
  const pinned = await readTop();
  const contentTop = (await results.boundingBox())!.y;
  await page.evaluate(() => window.scrollBy({ top: 180, behavior: "instant" }));
  expect((await results.boundingBox())!.y).toBeLessThan(contentTop - 100);
  expect(await readTop()).toEqual(pinned);
  await page.evaluate(() =>
    window.scrollBy({ top: -180, behavior: "instant" }),
  );
  expect(await readTop()).toEqual(pinned);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  expect(await readTop()).toEqual(original);
});
