import { randomUUID } from "node:crypto";
import { test, expect, origins } from "./fixtures";

test("El administrador distribuye, califica y rastrea solicitudes con reglas persistentes", async ({
  page,
  request,
  demoSession,
}) => {
  const endpoint = (path: string) =>
    "http://127.0.0.1:5197" + path + "?session=" + demoSession;
  async function login(application: string, email: string) {
    const response = await request.post(endpoint("/api/auth/login"), {
      data: { application, email, password: "Servinexo2026!" },
    });
    expect(response.ok()).toBe(true);
    return { Authorization: "Bearer " + (await response.json()).token };
  }
  const admin = await login("admin", "admin@example.test");
  const owner = await login("web", "carolina@example.test");
  const contractor = await login("contractor", "ruiz@example.test");
  const lead = async (title: string, direct?: string) => {
    const id = randomUUID();
    const response = await request.post(endpoint("/api/demo/commands"), {
      headers: owner,
      data: {
        id,
        type: "request",
        actor: "owner",
        actingProfessional: "ruiz",
        at: new Date().toISOString(),
        value: {
          title,
          description: "Prueba del flujo administrativo de distribución.",
          categoryId: "remodeling",
          serviceId: "remodeling-1",
          location: "Miami, Florida",
          budget: null,
          date: "",
          professionalId: direct,
          origin: direct ? "profile" : "marketplace",
        },
      },
    });
    expect(response.ok(), await response.text()).toBe(true);
    return {
      id,
      data: (await response.json()).requests.find(
        (row: { id: string }) => row.id === id,
      ),
    };
  };
  const pending = await lead("Remodelación de cocina para asignación manual");
  await page.goto(origins.admin + "/#/workspace/admin/leads");
  await expect(
    page.getByRole("heading", { name: "Leads y distribución", exact: true }),
  ).toBeVisible();
  const row = page.getByRole("row", {
    name: /Remodelación de cocina para asignación manual/,
  });
  await expect(row).toContainText("Pendientes");
  await row.getByRole("button", { name: "Ver lead" }).click();
  const detail = page.getByRole("dialog", { name: "Detalle del lead" });
  await detail
    .getByRole("combobox", { name: "Asignar contratista" })
    .selectOption("ruiz");
  await detail.getByRole("button", { name: "Guardar distribución" }).click();
  await expect(row).toContainText("Construcciones Ruiz");
  await row.getByRole("button", { name: "Ver lead" }).click();
  await expect(
    detail.getByRole("region", { name: "Historial de distribución" }),
  ).toContainText("Asignación manual");
  await detail
    .getByRole("combobox", { name: "Calificación y seguimiento" })
    .selectOption("unqualified");
  await detail
    .getByLabel("Nota de seguimiento")
    .fill("Falta información de alcance para distribuir.");
  await detail.getByRole("button", { name: "Guardar seguimiento" }).click();
  await expect(row).toContainText("No calificados");
  const contractorState = await request.post(endpoint("/api/demo/bootstrap"), {
    headers: contractor,
    data: {},
  });
  expect(
    (await contractorState.json()).requests.some(
      ({ id }: { id: string }) => id === pending.id,
    ),
  ).toBe(false);
  await row.getByRole("button", { name: "Ver lead" }).click();
  await expect(
    detail.getByRole("region", { name: "Historial de distribución" }),
  ).toContainText("Falta información de alcance");
  await detail.getByRole("button", { name: "Cerrar editor" }).click();

  await page.getByRole("button", { name: "Configurar reglas" }).click();
  const rules = page.getByRole("dialog", { name: "Configurar distribución" });
  await rules
    .getByRole("combobox", { name: "Método de distribución" })
    .selectOption("automatic");
  await rules
    .getByRole("combobox", { name: "Prioridad automática" })
    .selectOption("reputation");
  await rules.getByRole("button", { name: "Guardar reglas" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Reglas de distribución guardadas." }),
  ).toBeVisible();
  const automatic = await lead(
    "Nueva remodelación distribuida automáticamente",
  );
  expect(automatic.data.professionalId).toBeTruthy();
  expect(automatic.data.lead).toBeUndefined();
  const requested = await lead(
    "Solicitud que el cliente dirigió a Ruiz",
    "ruiz",
  );
  expect(requested.data.professionalId).toBe("ruiz");
  await page.reload();
  const autoRow = page.getByRole("row", {
    name: /Nueva remodelación distribuida automáticamente/,
  });
  await autoRow.getByRole("button", { name: "Ver lead" }).click();
  await expect(
    detail.getByRole("region", { name: "Historial de distribución" }),
  ).toContainText("Asignación automática · Sistema");
  await detail.getByRole("button", { name: "Cerrar editor" }).click();

  await page
    .getByRole("combobox", { name: "Origen", exact: true })
    .selectOption("Marketplace");
  await expect(
    page.getByRole("row", { name: /Solicitud que el cliente dirigió a Ruiz/ }),
  ).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar CSV" }).click();
  expect((await download).suggestedFilename()).toBe("leads-y-distribucion.csv");
  const blocked = await request.post(endpoint("/api/admin/operations"), {
    headers: admin,
    data: { action: "assign-lead", id: pending.id, professionalId: "ruiz" },
  });
  expect(blocked.ok()).toBe(false);
});
