import { randomUUID } from "node:crypto";
import { test, expect, origins } from "./fixtures";

test("El inventario independiente registra proveedores y conserva la configuración real", async ({
  page,
}) => {
  await page.goto(origins.admin + "/#/workspace/admin/integrations");
  await page
    .getByRole("button", { name: "Configuración real", exact: true })
    .click();
  await expect(
    page.getByText("Buzón local de pruebas", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Agregar integración" }).click();
  await expect(
    page.getByRole("checkbox", { name: "Simulación local" }),
  ).toHaveCount(0);
  await page.getByRole("combobox", { name: "Proveedor" }).selectOption("email");
  await page.getByRole("button", { name: "Guardar integración" }).click();
  await page.getByRole("button", { name: "Ver Correo electrónico" }).click();
  await expect(
    page.getByText(/Buzón local de pruebas · Entrega local/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Verificar configuración" }).click();
  await expect(page.getByRole("status")).toHaveText("Operación registrada.");
  await page.getByRole("button", { name: "Ver historial" }).click();
  await expect(
    page.getByRole("row", {
      name: /Correo electrónico.*Verificación.*Pendiente.*Buzón local/,
    }),
  ).toBeVisible();
});

test.describe("Demostración local", () => {
  test.use({ demoSession: "default" });

  test("La simulación registra errores, reintentos, frecuencia y exportación", async ({
    page,
  }) => {
    await page.goto(origins.admin + "/#/workspace/admin/integrations");
    await page.getByRole("button", { name: "Agregar integración" }).click();
    const name = "Proveedor ficticio " + randomUUID().slice(0, 8);
    await page.getByRole("textbox", { name: "Nombre", exact: true }).fill(name);
    await page.getByRole("checkbox", { name: "Simulación local" }).check();
    await page
      .getByRole("checkbox", { name: "Simular fallo al sincronizar" })
      .check();
    await page
      .getByRole("combobox", { name: "Frecuencia de simulación" })
      .selectOption("1");
    await page.getByRole("button", { name: "Guardar integración" }).click();
    await page
      .getByRole("button", { name: "Ver " + name, exact: true })
      .click();
    await expect(page.getByText(/Cada hora · Próxima ejecución/)).toBeVisible();
    await page.getByRole("button", { name: "Simular sincronización" }).click();
    const row = page.getByRole("row", { name: new RegExp(name) });
    await expect(row).toContainText("Con error");
    await page.getByRole("button", { name: "Editar configuración" }).click();
    await page
      .getByRole("checkbox", { name: "Simular fallo al sincronizar" })
      .uncheck();
    await page.getByRole("button", { name: "Guardar integración" }).click();
    await page.getByRole("button", { name: "Simular sincronización" }).click();
    await expect(row).toContainText("Activa");
    await page.getByRole("button", { name: "Ver historial" }).click();
    await expect(
      page.getByRole("row", { name: /Error.*Fallo simulado/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("row", {
        name: /Correcto.*Ejecución simulada completada/,
      }),
    ).toBeVisible();
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar CSV" }).click();
    expect((await file).suggestedFilename()).toBe(
      "homeconnect-integraciones.csv",
    );
  });
});
