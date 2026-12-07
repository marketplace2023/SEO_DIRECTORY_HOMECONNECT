import { expect, origins, test } from "./fixtures";

test.use({ autoLogin: false, demoSession: "default" });

test("La presentación de Estudio Habita muestra misión y visión y reserva la foto principal para la portada", async ({
  page,
}) => {
  await page.goto(origins.web + "/#/professionals/habita");
  await expect(page.locator(".fur-hero > img")).toBeVisible();
  const about = page.locator(".eco-panel").filter({
    has: page.getByRole("heading", { name: "Conoce nuestro trabajo" }),
  });
  await expect(about.getByText(/El primer paso es conocer/)).toBeVisible();
  for (const title of ["Misión", "Visión"]) {
    const heading = about.getByRole("heading", { name: title, exact: true });
    await expect(heading).toBeVisible();
    await expect(heading.locator("svg")).toBeVisible();
  }
  await expect(about.locator("img")).toHaveCount(0);
});

test("La ficha pública muestra reseñas, sede, resúmenes de credenciales y perfiles del rubro", async ({
  page,
  request,
}) => {
  await page.goto(origins.web + "/#/professionals/ruiz");
  await expect(
    page.getByRole("heading", { level: 1, name: "Construcciones Ruiz" }),
  ).toBeVisible();
  const reviews = page.getByRole("region", { name: "Reseñas de clientes" });
  await expect(
    reviews.getByText("Reseña de muestra", { exact: true }),
  ).toHaveCount(3);
  await expect(
    reviews.getByText("Carolina Mendoza", { exact: true }),
  ).toHaveCount(3);
  await expect(
    reviews.getByText(/distribución antes de comenzar/),
  ).toBeVisible();
  await expect(
    reviews.getByText("Interacción documentada", { exact: true }),
  ).toHaveCount(0);

  await expect(
    page.getByRole("heading", { name: "Sede y cobertura", exact: true }),
  ).toBeVisible();
  const areas = page.getByRole("list", {
    name: "Zonas de servicio",
    exact: true,
  });
  await expect(areas).toContainText("Miami");
  await expect(areas).toContainText("Coral Gables");
  await expect(areas).toContainText("Doral");
  await expect(
    page.getByRole("link", { name: "Ver cobertura en el mapa" }),
  ).toHaveAttribute("href", /category=remodeling.*selected=ruiz/);

  const preview = page
    .locator("details")
    .filter({ hasText: "Permiso municipal de obra" });
  await preview.locator("summary").click();
  await expect(
    preview.getByText("Documento ficticio · demostración"),
  ).toBeVisible();
  const trust = await request.get(
    "http://127.0.0.1:5197/api/public/profile-trust?professional=ruiz&session=default",
  );
  await expect(trust).toBeOK();
  const { credentials } = await trust.json();
  expect(JSON.stringify(credentials)).not.toMatch(
    /LIC-MUE|fileId|referen|issuer|LICENCIA DE MUESTRA\.PDF/i,
  );
  const isolated = await request.get(
    "http://127.0.0.1:5197/api/public/profile-trust?professional=ruiz&session=profile-isolated",
  );
  expect((await isolated.json()).credentials).toEqual([]);

  const related = page.getByRole("region", {
    name: "Contratistas del mismo rubro",
  });
  await expect(related.getByRole("article")).toHaveCount(3);
  await expect(
    related.getByText("Estudio Habita", { exact: true }),
  ).toBeVisible();
  await expect(
    related.getByText("Construcciones Ruiz", { exact: true }),
  ).toHaveCount(0);
  await related
    .getByRole("button", { name: "Taller de Renovación Doral", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Taller de Renovación Doral" }),
  ).toBeVisible();
});

test("Los servicios tienen tres columnas y el panel lateral se fija solo al desplazarse", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origins.web + "/#/professionals/ruiz");
  const services = page.locator(
    ".profile-services-grid .profile-service-choice",
  );
  await expect(services.first()).toBeVisible();
  const cards = await services.evaluateAll((items) =>
    items.map((item) => {
      const { y, width, height } = item.getBoundingClientRect();
      return { y, width, height };
    }),
  );
  expect(cards.filter(({ y }) => y === cards[0].y)).toHaveLength(3);
  expect(
    cards.every(
      ({ width, height }) =>
        Math.abs(width - cards[0].width) < 1 &&
        Math.abs(height - cards[0].height) < 1,
    ),
  ).toBe(true);
  expect(cards[0].height).toBeLessThan(100);

  const sidebar = page.getByRole("complementary", {
    name: "Información del contratista",
  });
  await expect(sidebar).toHaveCSS("overflow-y", "visible");
  await expect(sidebar).toHaveCSS("max-height", "none");
  await expect(
    sidebar.getByRole("heading", { name: "Sede y cobertura" }),
  ).toBeVisible();
  const original = await sidebar.evaluate(
    (element) => element.getBoundingClientRect().top,
  );
  await sidebar.evaluate((element) => {
    const limit = parseFloat(getComputedStyle(element).top);
    window.scrollTo({
      top: element.getBoundingClientRect().top + window.scrollY - limit + 32,
      behavior: "instant",
    });
  });
  await expect
    .poll(() =>
      sidebar.evaluate((element) =>
        Math.abs(
          element.getBoundingClientRect().top -
            parseFloat(getComputedStyle(element).top),
        ),
      ),
    )
    .toBeLessThan(2);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect
    .poll(() =>
      sidebar.evaluate((element) => element.getBoundingClientRect().top),
    )
    .toBeGreaterThanOrEqual(original - 2);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(sidebar).toHaveCSS("position", "static");
  expect(
    await services.evaluateAll(
      (items) =>
        items.filter(
          (item) =>
            item.getBoundingClientRect().top ===
            items[0].getBoundingClientRect().top,
        ).length,
    ),
  ).toBe(3);
});
