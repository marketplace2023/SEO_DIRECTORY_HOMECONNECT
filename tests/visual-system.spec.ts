import { test, expect, origins } from "./fixtures";

test("inicio y servicios explican las credenciales sin añadir el bloque al directorio", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const trust = page.getByRole("region", {
    name: "Encuentra contratistas locales con confianza",
  });
  await expect(trust.getByRole("link")).toHaveText([
    "Empresa registrada",
    "Licencia verificada",
    "Seguro verificado",
  ]);
  await expect(trust.locator(".credential-overview-check")).toHaveCount(3);
  await trust.getByRole("link", { name: "Licencia verificada" }).click();
  await expect(page).toHaveURL(/\/resources\/credenciales$/);
  for (const route of ["/categories", "/catalog"]) {
    await page.goto("/#" + route);
    const block = page.getByRole("region", {
      name: "Encuentra contratistas locales con confianza",
    });
    await expect(block).toBeVisible();
    await expect(block).toContainText(
      "Los requisitos de licencia varían según la profesión.",
    );
  }
  await page.goto("/#/professionals");
  await expect(page.locator(".credential-overview")).toHaveCount(0);
});

test("la portada conecta servicios, perfiles, proyectos y ciudades", async ({
  page,
}) => {
  await page.goto("/");
  const services = page.getByRole("region", {
    name: "Explora servicios para el hogar",
  });
  await expect(services.getByRole("listitem")).toHaveCount(8);
  await services.locator('a[href="#/categories/roofing"]').click();
  await expect(page).toHaveURL(/\/categories\/roofing$/);
  await page.goto("/");
  const featured = page.getByRole("region", {
    name: "Profesionales destacados cerca de ti",
  });
  await expect(featured.getByRole("article")).toHaveCount(3);
  const profile = featured.getByRole("link").first();
  const profileName = await profile.getByRole("heading").innerText();
  await profile.click();
  await expect(
    page.getByRole("heading", { level: 1, name: profileName }),
  ).toBeVisible();
  await page.goto("/");
  await page.getByRole("button", { name: "Proyectos", exact: true }).click();
  await page.getByRole("link", { name: "Renovación de cocinas" }).click();
  await expect(page).toHaveURL(/\/services\/remodeling-1$/);
  await page.goto("/");
  await page
    .getByRole("link", { name: "Lawrenceville, GA", exact: true })
    .click();
  await expect(page).toHaveURL(/areaCity=lawrenceville-ga/);
  await expect(
    page.getByRole("region", { name: "Contratistas disponibles" }),
  ).toBeVisible();
});

test("portada móvil sin desbordamiento y con búsqueda accesible por teclado", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const hero = page.locator(".market-hero");
  await expect(hero).toBeVisible();
  await expect
    .poll(() => hero.locator("img").evaluate((img) => img.naturalWidth))
    .toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await hero
    .getByRole("combobox", { name: "¿Qué necesitas?" })
    .fill("electricidad");
  await hero.getByRole("combobox", { name: "¿Qué necesitas?" }).press("Enter");
  await expect(page).toHaveURL(/#\/professionals\?.*category=electrical/);
});

test("las guías del home abren artículos y una cotización con el servicio elegido", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const guides = page.getByRole("region", {
    name: "Guías para cuidar tu hogar",
  });
  await expect(guides.getByRole("article")).toHaveCount(3);
  await guides.getByRole("link", { name: "Ver todos los artículos" }).click();
  await expect(page).toHaveURL(/#\/resources$/);
  await page.goto("/");
  await guides
    .getByRole("link", { name: /reemplazar un calentador de agua/ })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "reemplazar un calentador de agua",
  );
  await page.getByRole("link", { name: "Solicitar presupuesto" }).click();
  await expect(page).toHaveURL(/#\/quote\?service=plumbing-4$/);
});

test("actividad reciente muestra reseñas públicas y filtra una ubicación sin resultados", async ({
  page,
  request,
  demoSession,
}) => {
  const endpoint = "http://127.0.0.1:5197/api/public/review-activity";
  const isolated = await request.get(
    endpoint + "?scope=community&session=" + demoSession,
  );
  expect(isolated.ok()).toBeTruthy();
  expect((await isolated.json()).reviews).toEqual([]);
  await page.addInitScript(() =>
    localStorage.setItem("servinexo.demo-session", "default"),
  );
  await page.goto("/");
  const activity = page.getByRole("region", { name: "Actividad reciente" });
  const sample = activity
    .getByRole("article")
    .filter({ hasText: "dejó el estudio listo para la entrega" });
  await expect(sample).toBeVisible();
  await expect(sample.getByText("Reseña ficticia")).toBeVisible();
  await expect(
    sample.getByRole("link", { name: "Ver reseñas" }),
  ).toHaveAttribute("href", /\/professionals\/ruiz\?review=1$/);
  await activity.getByRole("tab", { name: "Cerca de ti" }).click();
  await activity
    .getByRole("textbox", { name: "Ciudad o código postal" })
    .fill("Ciudad sin coincidencias");
  await activity.getByRole("button", { name: "Aplicar" }).click();
  await expect(
    activity.getByText("Aún no hay reseñas recientes para esta selección."),
  ).toBeVisible();
  await activity.getByRole("tab", { name: "Favoritos" }).click();
  await expect(
    activity.getByRole("link", { name: "Iniciar sesión" }),
  ).toHaveAttribute("href", "#/login");
  await activity.getByRole("tab", { name: "Comunidad" }).click();
  await sample.getByRole("link", { name: /Ver galería/ }).click();
  await expect(page).toHaveURL(/\/professionals\/ruiz\?portfolio=1$/);
  await expect(page.locator(".fur-portfolio figure").first()).toBeVisible();
  await page.goto("/");
  await sample.getByRole("link", { name: "Ver reseñas" }).click();
  await expect(page).toHaveURL(/\/professionals\/ruiz\?review=1$/);
});

test("portada ofrece navegación, idioma, búsqueda por ZIP y registro profesional", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  const services = nav.getByRole("button", { name: "Servicios", exact: true });
  await services.click();
  await expect(
    nav.getByRole("link", { name: "Categorías y subcategorías" }),
  ).toBeVisible();
  await services.press("Escape");
  await expect(services).toHaveAttribute("aria-expanded", "false");
  await nav.getByText("Recursos", { exact: true }).click();
  await nav.getByRole("link", { name: "Guías para propietarios" }).click();
  await expect(page).toHaveURL(/#\/resources$/);
  await page.goto("/");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Find local pros.",
  );
  const search = page.getByRole("search", { name: "Find professionals" });
  await search
    .getByRole("combobox", { name: "What do you need?" })
    .fill("roofing");
  await search.getByRole("combobox", { name: "Where?" }).fill("30047");
  await search.getByRole("button", { name: "Find professionals" }).click();
  await expect(page).toHaveURL(
    /#\/professionals\?.*30047|#\/professionals\?.*lilburn/i,
  );
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "English", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("link", { name: "List your business", exact: true })
    .click();
  await expect(page).toHaveURL(origins.web + "/#/register?role=contractor");
  await expect(
    page.getByRole("button", { name: "Contractor", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});
