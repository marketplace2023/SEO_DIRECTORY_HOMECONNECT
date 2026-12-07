import { test, expect, origins } from "./fixtures";

test("Configuración cambia la cabecera, avisos y reglas del panel y registra cada revisión", async ({
  page,
}) => {
  const settings = origins.admin + "/#/workspace/admin/settings";
  await page.goto(settings);
  await page.getByRole("button", { name: "Editar configuración" }).click();
  await page
    .getByRole("textbox", { name: "Nombre del ecosistema" })
    .fill("Home Connect QA");
  await page
    .getByRole("combobox", { name: "Color de cabecera" })
    .selectOption("navy");
  await page
    .getByRole("combobox", { name: "Zona horaria del historial" })
    .selectOption("UTC");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("status")).toHaveText("Configuración guardada.");
  await expect(page.locator(".adm-platform-appearance")).toHaveAttribute(
    "data-accent",
    "navy",
  );
  await expect(page.locator(".portal-header")).toContainText("Home Connect QA");

  await page
    .getByRole("button", { name: "Notificaciones", exact: true })
    .click();
  await page.getByRole("checkbox", { name: "Documentos pendientes" }).uncheck();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("status")).toHaveText("Configuración guardada.");
  const bell = page.locator(".adm-notice-menu");
  await bell.locator("summary").click();
  await expect(
    bell.getByRole("link", { name: /Tickets en espera/ }),
  ).toBeVisible();
  await expect(
    bell.getByRole("link", { name: /Documentos pendientes/ }),
  ).toHaveCount(0);
  await bell.locator("summary").click();

  await page.getByRole("button", { name: "Operaciones", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Aviso de mantenimiento" })
    .fill("Revisión del entorno de prueba.");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.locator(".adm-maintenance")).toContainText(
    "Revisión del entorno de prueba.",
  );
  await page.reload();
  await expect(page.locator(".portal-header")).toContainText("Home Connect QA");
  await expect(page.locator(".adm-maintenance")).toBeVisible();
  await page.getByRole("button", { name: "Historial", exact: true }).click();
  await expect(
    page.getByRole("row", { name: /Nombre del ecosistema: Home Connect QA/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", {
      name: /Documentos pendientes: alerta desactivada/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: /Aviso de mantenimiento publicado/ }),
  ).toBeVisible();
  await expect(page.getByRole("row", { name: /Muestra ficticia/ })).toHaveCount(
    0,
  );
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  expect((await file).suggestedFilename()).toBe(
    "homeconnect-configuracion.csv",
  );

  await page.getByRole("button", { name: "Reglas", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: "Minutos de acceso anticipado" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "SLA de soporte", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Política de SLA y asignación" }),
  ).toBeVisible();
});
