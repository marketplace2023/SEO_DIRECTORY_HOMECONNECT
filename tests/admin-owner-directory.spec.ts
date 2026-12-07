import { expect, origins, test } from "./fixtures";

test("Usuarios finales permite gestionar cuentas y exportar los resultados filtrados", async ({
  page,
}) => {
  await page.goto(origins.admin + "/#/workspace/admin/users");
  for (const name of [
    "Usuarios finales",
    "Listado de usuarios finales",
    "Detalle del usuario",
    "Usuarios por estado",
    "Registro de usuarios · últimos 6 meses",
    "Actividad de usuarios",
  ]) {
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  }

  await page.getByRole("button", { name: "Invitar usuario" }).click();
  await page.getByLabel("Nombre completo").fill("Lucía QA");
  await page
    .getByLabel("Correo electrónico", { exact: true })
    .fill("lucia.qa@example.test");
  await page.getByRole("combobox", { name: "Condado", exact: true }).selectOption("cobb");
  await page.getByRole("button", { name: "Crear invitación" }).click();
  await expect(page.getByText("Invitación local creada.")).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Nombre o correo" });
  await search.fill("lucia.qa@example.test");
  const row = page
    .getByRole("row")
    .filter({ hasText: "lucia.qa@example.test" });
  await expect(row.getByText("Pendiente", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Editar usuario" }).click();
  await page.getByLabel("Teléfono").fill("+1 678 555 0123");
  await page.getByLabel("Ciudad o ZIP").fill("Marietta, GA 30060");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(row.getByText("Marietta, GA 30060")).toBeVisible();
  await search.fill("6785550123");
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: "Ver actividad" }).click();
  await expect(page.getByText("Perfil editado", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Invitación generada", { exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await page.getByRole("combobox", { name: "Condado" }).selectOption("fulton");
  await expect(row).toHaveCount(0);
  await page.getByRole("combobox", { name: "Condado" }).selectOption("cobb");
  await expect(row).toBeVisible();
  await page.getByRole("button", { name: /^Activos/ }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: /^Pendientes/ }).click();
  await expect(row).toBeVisible();

  for (const [format, suffix] of [
    ["Excel", "xlsx"],
    ["PDF", "pdf"],
  ]) {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exportar " + format }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(
      "home-connect-usuarios." + suffix,
    );
    expect(await download.failure()).toBeNull();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
});
