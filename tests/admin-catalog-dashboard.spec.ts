import { randomUUID } from "node:crypto";
import { expect, origins, test } from "./fixtures";

test("Categorías y oficios importa el catálogo, aplica cobertura y actualiza la oferta pública", async ({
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
  const key = "catalogo-qa-" + demoSession.slice(0, 8);
  const category = key + "-categoria",
    area = key + "-area",
    service = key + "-oficio";
  const text = {
    es: "Alcance de prueba para el catálogo.",
    en: "Test scope for the catalog.",
  };
  const image = "/CATEGORY_PICS/compatible/electrical.jpg";
  const rows = [
    [
      "Nivel",
      "Identificador",
      "Nombre ES",
      "Nombre EN",
      "Padre",
      "Estado",
      "Orden",
      "Condados",
      "Ficha JSON",
    ],
    [
      "Oficio",
      service,
      "Oficio de prueba QA",
      "QA test trade",
      area,
      "Activo",
      "2",
      "",
      JSON.stringify({
        scope: text,
        requirements: text,
        completion: text,
        separate: text,
        mode: "repair",
        additionalSubcategoryIds: [],
      }),
    ],
    [
      "Categoría",
      category,
      "Categoría de prueba QA",
      "QA test category",
      "",
      "Activo",
      "0",
      "",
      JSON.stringify({
        description: text,
        concept: text,
        when: text,
        excluded: text,
        image,
      }),
    ],
    [
      "Subcategoría",
      area,
      "Área de prueba QA",
      "QA test area",
      category,
      "Activo",
      "1",
      "",
      JSON.stringify({
        concept: text,
        when: text,
        image,
      }),
    ],
  ];
  const buffer = Buffer.from(
    rows
      .map((row) =>
        row.map((cell) => '"' + cell.replace(/"/g, '""') + '"').join(","),
      )
      .join("\n"),
  );
  await page.goto(origins.admin + "/#/workspace/admin/catalog");
  await expect(
    page.getByRole("heading", { name: "Categorías y oficios", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Importar catálogo", exact: true })
    .click();
  await page
    .getByLabel("Archivo del catálogo")
    .setInputFiles({ name: "catalogo-qa.csv", mimeType: "text/csv", buffer });
  await page.getByRole("button", { name: "Aplicar importación" }).click();
  await expect(
    page.getByText("Catálogo importado.", { exact: true }),
  ).toBeVisible();
  const catalogRow = page.getByRole("row").filter({ hasText: category });
  await expect(catalogRow).toBeVisible();
  await catalogRow
    .getByRole("button", { name: "Ver Categoría de prueba QA", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Oficio de prueba QA", exact: true }),
  ).toBeVisible();

  const web = await page.context().newPage();
  await web.goto(origins.web + "/#/services/" + service);
  await expect(
    web.getByRole("heading", { name: "Oficio de prueba QA", exact: true }),
  ).toBeVisible();

  await catalogRow
    .getByRole("button", {
      name: "Configurar Categoría de prueba QA",
      exact: true,
    })
    .click();
  await page.getByRole("checkbox", { name: "Cobb", exact: true }).check();
  await page.getByRole("button", { name: "Guardar disponibilidad" }).click();
  await expect(
    page.getByText("Disponibilidad y orden guardados.", { exact: true }),
  ).toBeVisible();

  const quote = (location: string) =>
    request.post(api("/api/demo/commands"), {
      headers: customer,
      data: {
        type: "request",
        actor: "owner",
        actingProfessional: "ruiz",
        id: randomUUID(),
        at: new Date().toISOString(),
        value: {
          title: "Proyecto QA",
          categoryId: category,
          serviceId: service,
          location,
          description: "Alcance del trabajo de demostración.",
          date: "",
          budget: null,
        },
      },
    });
  expect((await quote("Lawrenceville, Georgia")).status()).toBe(409);
  await expect(await quote("Marietta, Georgia")).toBeOK();

  const invalid = await request.post(api("/api/catalog"), {
    headers: admin,
    data: {
      action: "import",
      records: [
        {
          kind: "category",
          id: category,
          name: {
            es: "Nombre que debe revertirse",
            en: "Name that must roll back",
          },
        },
        { kind: "service", id: service, subcategoryId: "padre-que-no-existe" },
      ],
    },
  });
  expect(invalid.status()).toBe(400);
  expect((await invalid.json()).error).toContain("Fila 3");
  const after = await request.get(api("/api/catalog"));
  expect(
    (await after.json()).categories.find(
      (row: { id: string }) => row.id === category,
    ).name.es,
  ).toBe("Categoría de prueba QA");

  await catalogRow
    .getByRole("button", {
      name: "Configurar Categoría de prueba QA",
      exact: true,
    })
    .click();
  await page
    .getByRole("combobox", { name: "Estado de publicación" })
    .selectOption("hidden");
  await page.getByRole("button", { name: "Guardar disponibilidad" }).click();
  await expect(catalogRow).toContainText("Oculto");
  await web.reload();
  await expect(
    web.getByRole("heading", { name: "Oficio de prueba QA", exact: true }),
  ).toHaveCount(0);
  expect((await quote("Marietta, Georgia")).status()).toBe(409);
  for (const [format, suffix] of [
    ["Excel", "xlsx"],
    ["CSV", "csv"],
  ]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exportar " + format }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(
      "home-connect-catalogo." + suffix,
    );
    expect(await download.failure()).toBeNull();
    if (suffix === "xlsx") {
      await page
        .getByRole("button", { name: "Importar catálogo", exact: true })
        .click();
      const exported = await download.path();
      await page.getByLabel("Archivo del catálogo").setInputFiles({
        name: "catalogo.xlsx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: await import("node:fs/promises").then((fs) =>
          fs.readFile(exported),
        ),
      });
      await page.getByRole("button", { name: "Aplicar importación" }).click();
      await expect(
        page.getByText("Catálogo importado.", { exact: true }),
      ).toBeVisible();
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
});
