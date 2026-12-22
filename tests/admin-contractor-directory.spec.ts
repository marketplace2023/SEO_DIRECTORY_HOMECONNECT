import { randomUUID } from "node:crypto";
import { expect, origins, test } from "./fixtures";

test("Contratistas integra registro, documentos, planes, estado y exportación", async ({
  page,
  request,
  demoSession,
}) => {
  const home = origins.admin + "/#/workspace/admin/profiles";
  const endpoint = (path: string) =>
    "http://127.0.0.1:5197" + path + "?session=" + demoSession;
  const login = await request.post(endpoint("/api/auth/login"), {
    data: {
      email: "ruiz@example.test",
      password: "Servinexo2026!",
      application: "contractor",
    },
  });
  const { token } = await login.json();
  const issuedOn = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/New_York",
  }).format(new Date());
  const expiresOn = new Date(Date.parse(issuedOn) + 45 * 86400000)
    .toISOString()
    .slice(0, 10);
  await expect(
    await request.post(endpoint("/api/files/credentials"), {
      headers: { Authorization: "Bearer " + token },
      data: {
        action: "save",
        id: randomUUID(),
        title: "Licencia Directorio QA",
        reference: "DIR-QA-01",
        kind: "license",
        issuer: "Entidad QA",
        issuedOn,
        expiresOn,
        file: {
          name: "licencia.pdf",
          data: Buffer.from("%PDF-1.4\n%%EOF").toString("base64"),
        },
      },
    }),
  ).toBeOK();

  await page.goto(home);
  for (const name of [
    "Contratistas",
    "Listado de contratistas",
    "Contratistas por estado",
    "Registro de contratistas · últimos 6 meses",
    "Desempeño del directorio",
  ]) {
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  }
  const search = page.getByRole("searchbox", { name: "Buscar contratista" });
  await page.getByRole("button", { name: /^En revisión/ }).click();
  await search.fill("ruiz@example.test");
  const contractor = page
    .getByRole("row")
    .filter({ hasText: "Construcciones Ruiz" });
  await expect(
    contractor.getByText("En revisión", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Validar documentos" }).click();
  await expect(page).toHaveURL(/verifications\?professional=ruiz/);
  await page
    .getByRole("searchbox", { name: "Buscar documento" })
    .fill("DIR-QA-01");
  const credential = page
    .locator("form.review-card")
    .filter({ hasText: "DIR-QA-01" });
  await credential.getByRole("button", { name: "Aprobar en demo" }).click();
  await expect(credential).toHaveCount(0);

  await page.goto(home + "?q=ruiz%40example.test");
  await page.getByRole("link", { name: "Gestionar plan" }).click();
  await expect(page).toHaveURL(/plans\?professional=ruiz/);
  for (const [name, vip] of [
    ["Plan Estándar QA", false],
    ["Plan VIP QA", true],
  ] as const) {
    await page.getByRole("button", { name: "Nuevo plan", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "Nuevo plan" });
    await editor.getByLabel("Nombre del plan").fill(name);
    await editor.getByLabel("Precio USD").fill("15");
    await editor.getByLabel("Incluye acceso anticipado VIP").setChecked(vip);
    await editor.getByRole("button", { name: "Crear plan" }).click();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  }
  await page
    .getByRole("button", { name: "Asignar suscripción", exact: true })
    .click();
  const assigning = page.getByRole("dialog", { name: "Asignar suscripción" });
  await assigning.getByRole("combobox", { name: "Plan", exact: true }).selectOption({ label: "Plan Estándar QA" });
  await assigning.getByLabel("Fecha de fin").fill(expiresOn);
  await assigning.getByRole("button", { name: "Asignar suscripción", exact: true }).click();
  const standard = page.getByRole("row").filter({ hasText: /Ruiz.*Plan Estándar QA/ });
  await expect(standard).toBeVisible();
  await standard.getByRole("button", { name: "Editar", exact: true }).click();
  const editing = page.getByRole("dialog", { name: "Guardar suscripción" });
  await editing.getByRole("combobox", { name: "Plan", exact: true }).selectOption({ label: "Plan VIP QA" });
  await editing.getByRole("button", { name: "Guardar suscripción" }).click();
  await expect(
    page.getByRole("row").filter({ hasText: /Ruiz.*Plan VIP QA/ }),
  ).toBeVisible();

  await page.goto(home + "?q=ruiz%40example.test");
  await page.getByRole("button", { name: "Editar ficha", exact: true }).click();
  await page.getByLabel("Nombre comercial").fill("Ruiz Obras QA");
  await page.getByRole("button", { name: "Guardar ficha" }).click();
  const updated = page.getByRole("row").filter({ hasText: "Ruiz Obras QA" });
  await expect(updated).toContainText("Plan VIP QA");
  await expect(updated).toContainText("Verificado");
  await page.getByRole("button", { name: "Retirar publicación" }).click();
  await expect(
    page.getByRole("link", { name: "Ver perfil público" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Publicar ficha" }).click();
  await expect(
    page.getByRole("link", { name: "Ver perfil público" }),
  ).toHaveAttribute("href", /professionals\/ruiz/);
  await page
    .getByRole("link", { name: "Reseñas y denuncias", exact: true })
    .click();
  await expect(page).toHaveURL(/reviews\?professional=ruiz/);

  await page.goto(home + "?q=ruiz%40example.test");
  await page.getByRole("button", { name: "Suspender", exact: true }).click();
  await page
    .getByLabel("Motivo de suspensión")
    .fill("Revisión interna documentada");
  await page.getByRole("button", { name: "Confirmar suspensión" }).click();
  await expect(updated).toContainText("Suspendido");
  await expect(updated).toContainText("Verificado");
  await page.getByRole("button", { name: /^Suspendidos/ }).click();
  await expect(updated).toBeVisible();
  for (const [label, extension] of [
    ["Excel", "xlsx"],
    ["PDF", "pdf"],
  ]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exportar " + label }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(
      "home-connect-contratistas." + extension,
    );
    expect(await download.failure()).toBeNull();
  }
  await page.getByRole("button", { name: "Reactivar" }).click();
  await expect(updated).toHaveCount(0);
  await page.getByRole("button", { name: /^Todos/ }).click();
  await expect(updated).toContainText("Activo");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
});
