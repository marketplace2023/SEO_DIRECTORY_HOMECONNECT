import { randomUUID } from "node:crypto";
import { expect, origins, test } from "./fixtures";

const adminHome = origins.admin + "/#/workspace/admin/overview";
const api = "http://127.0.0.1:5197";

test("Inicio ejecutivo muestra datos registrados, filtros, accesos y estado comprobable", async ({
  page,
  request,
  demoSession,
}) => {
  const url = (path: string) => api + path + "?session=" + demoSession;
  const auth = async (email: string, application: string) => {
    const result = await request.post(url("/api/auth/login"), {
      data: { email, application, password: "Servinexo2026!" },
    });
    return { Authorization: "Bearer " + (await result.json()).token };
  };
  const admin = await auth("admin@example.test", "admin");
  const contractor = await auth("ruiz@example.test", "contractor");
  const businessDay = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/New_York",
  }).format(new Date());
  const current = new Date(businessDay + "T12:00:00Z");
  const prior = new Date(+current - 35 * 86_400_000).toISOString().slice(0, 10);
  const expiry = new Date(+current + 8 * 86_400_000).toISOString().slice(0, 10);
  for (const [cents, date] of [
    [9000, businessDay],
    [6000, prior],
  ] as const) {
    await expect(
      await request.post(url("/api/admin/operations"), {
        headers: admin,
        data: {
          action: "payment",
          kind: "subscription",
          professionalId: "ruiz",
          reference: "ING-" + cents,
          date,
          cents,
        },
      }),
    ).toBeOK();
  }
  await expect(
    await request.post(url("/api/files/credentials"), {
      headers: contractor,
      data: {
        action: "save",
        id: randomUUID(),
        title: "Licencia QA próxima",
        reference: "QA-2026",
        kind: "license",
        issuer: "Entidad QA",
        issuedOn: businessDay,
        expiresOn: expiry,
        file: {
          name: "licencia.pdf",
          data: Buffer.from("%PDF-1.4\n%%EOF").toString("base64"),
        },
      },
    }),
  ).toBeOK();
  await page.goto(adminHome);
  for (const heading of [
    "Actividad del ecosistema",
    "Distribución por tipo de usuario",
    "Contratistas por estado de verificación",
    "Actividad reciente del sistema",
    "Ingresos SaaS (USD)",
    "Comportamiento por módulo",
    "Estado por módulo",
    "Acciones rápidas",
    "Alertas y pendientes",
    "Estado del sistema",
  ]) {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  await expect(page.locator(".exec-health").getByRole("status")).toHaveText(
    "Operativo",
  );
  const revenueCard = page
    .locator(".exec-metrics .adm-metric")
    .filter({ hasText: "Ingresos SaaS" });
  await expect(revenueCard).toContainText(/90/);
  await expect(revenueCard).toContainText(/\+50/);
  await page.getByRole("combobox", { name: "Período" }).selectOption("90");
  await expect(revenueCard).toContainText(/150/);
  await page.getByRole("combobox", { name: "Período" }).selectOption("30");
  const activity = page
    .getByRole("heading", { name: "Actividad del ecosistema" })
    .locator("..");
  const plot = activity.locator('svg[role="img"]');
  await expect(plot).toHaveAttribute("aria-label", /Solicitudes/);
  await activity
    .getByRole("button", { name: "Solicitudes", exact: true })
    .click();
  await expect(plot).not.toHaveAttribute("aria-label", /Solicitudes/);
  await page
    .locator(".exec-county-map")
    .getByRole("button", { name: "Gwinnett" })
    .click();
  await expect(page.getByRole("combobox", { name: "Condado" })).toHaveValue(
    "gwinnett",
  );
  await expect(revenueCard).not.toContainText(/90/);
  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(
    page.getByRole("link", { name: /1 · Licencias por vencer/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Licencias por vencer/ }).click();
  await expect(
    page.getByRole("button", {
      name: "Ver detalle de Licencia QA próxima",
      exact: true,
    }),
  ).toBeVisible();
  await page.goto(adminHome);
  await page.getByRole("link", { name: "Crear usuario", exact: true }).click();
  await expect(
    page.getByLabel("Correo electrónico", { exact: true }),
  ).toBeVisible();
  await page.goto(adminHome);
  await page
    .getByRole("link", { name: "Agregar contratista", exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Ciudad", exact: true }),
  ).toBeVisible();
  await page.goto(adminHome);
  const route = "**/api/admin/operations?*";
  await page.route(route, (request) => request.abort());
  await page.getByRole("button", { name: "Comprobar estado" }).click();
  await expect(page.locator(".exec-health").getByRole("status")).toHaveText(
    "Consulta interrumpida",
  );
  await page.unroute(route);
  await page.getByRole("button", { name: "Comprobar estado" }).click();
  await expect(page.locator(".exec-health").getByRole("status")).toHaveText(
    "Operativo",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
});
