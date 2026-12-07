import { daysFrom, subscriptionDay } from "../src/domain/subscriptions";
import { expect, origins, test } from "./fixtures";

test("Superadministración configura promociones, suspende y renueva sin perder los períodos", async ({
  page,
  request,
  demoSession,
}) => {
  const today = subscriptionDay();
  await page.goto(origins.admin + "/#/workspace/admin/plans");
  await expect(
    page.getByRole("heading", { name: "Planes y suscripciones", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nuevo plan" }).click();
  const plan = page.getByRole("dialog", { name: "Nuevo plan" });
  await plan.getByLabel("Nombre del plan").fill("Profesional QA");
  await plan.getByLabel("Precio USD").fill("60");
  await plan
    .getByLabel("Beneficios, uno por línea")
    .fill("Informes de actividad\nPerfil destacado");
  await plan.getByLabel("Límite de oficios del plan").fill("15");
  await plan.getByLabel("Incluye acceso anticipado VIP").check();
  await plan.getByLabel("Aplicar promoción").check();
  await plan.getByLabel("Descuento (%)").fill("25");
  await plan.getByLabel("Inicio de promoción").fill(today);
  await plan.getByLabel("Fin de promoción").fill(daysFrom(today, 15));
  await plan.getByRole("button", { name: "Crear plan" }).click();
  await expect(
    page.getByText("Hasta 15 oficios", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Perfil destacado", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Asignar suscripción", exact: true })
    .click();
  const assigning = page.getByRole("dialog", { name: "Asignar suscripción" });
  await assigning
    .getByRole("combobox", { name: "Contratista" })
    .selectOption("ruiz");
  await assigning.getByLabel("Fecha de fin").fill(daysFrom(today, 4));
  await expect(assigning.getByText(/45,00.*25% de descuento/)).toBeVisible();
  await assigning.getByRole("button", { name: "Asignar suscripción" }).click();
  const subscription = page.getByRole("row", {
    name: /Ruiz.*Profesional QA.*Por vencer/,
  });
  await subscription.getByRole("button", { name: "Ver detalle" }).click();
  const details = page.getByRole("dialog", { name: "Detalle de suscripción" });
  await details.getByRole("button", { name: "Suspender" }).click();
  await details
    .getByLabel("Motivo del cambio")
    .fill("Pausa comercial solicitada por el contratista.");
  await details.getByRole("button", { name: "Confirmar suspensión" }).click();
  const paused = page.getByRole("row", { name: /Profesional QA.*Suspendida/ });
  await paused.getByRole("button", { name: "Ver detalle" }).click();
  await expect(
    details.getByText("Pausa comercial solicitada por el contratista."),
  ).toBeVisible();
  await details.getByRole("button", { name: "Reactivar" }).click();
  await details
    .getByLabel("Motivo del cambio")
    .fill("Se confirmó la reactivación del servicio.");
  await details.getByRole("button", { name: "Confirmar reactivación" }).click();
  await subscription.getByRole("button", { name: "Renovar" }).click();
  const renew = page.getByRole("dialog", { name: "Renovar suscripción" });
  await expect(renew.getByLabel("Fecha de inicio")).toHaveValue(
    daysFrom(today, 5),
  );
  await renew.getByRole("button", { name: "Renovar suscripción" }).click();
  const scheduled = page.getByRole("row", {
    name: /Profesional QA.*Programada/,
  });
  await scheduled.getByRole("button", { name: "Ver detalle" }).click();
  await details.getByRole("button", { name: "Cancelar suscripción" }).click();
  await details.getByRole("button", { name: "Confirmar cancelación" }).click();
  await expect(
    page.getByRole("row", { name: /Profesional QA.*Cancelada/ }),
  ).toBeVisible();
  await page.reload();
  await expect(subscription).toBeVisible();
  await page
    .getByRole("combobox", { name: "Estado", exact: true })
    .selectOption("cancelled");
  await expect(subscription).toHaveCount(0);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar Excel" }).click();
  expect((await downloading).suggestedFilename()).toBe(
    "planes-y-suscripciones.xlsx",
  );

  const endpoint = (path: string) =>
    `http://127.0.0.1:5197${path}?session=${demoSession}`;
  const login = await request.post(endpoint("/api/auth/login"), {
    data: {
      application: "admin",
      email: "admin@example.test",
      password: "Servinexo2026!",
    },
  });
  const headers = { Authorization: "Bearer " + (await login.json()).token };
  const snapshot = await (
    await request.get(endpoint("/api/admin/operations"), { headers })
  ).json();
  expect(snapshot.subscriptions).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ agreedCents: 4500, discount: 25 }),
      expect.objectContaining({
        renewedFrom: expect.any(String),
        cancelledAt: expect.any(String),
      }),
    ]),
  );
  expect(snapshot.subscriptionRevenue).toEqual([]);
  const payment = await request.post(endpoint("/api/admin/operations"), {
    headers,
    data: {
      action: "payment",
      professionalId: "ruiz",
      kind: "subscription",
      cents: 4500,
      date: today,
      reference: "QA-PLAN-45",
    },
  });
  expect(payment.ok(), await payment.text()).toBeTruthy();
  await page.reload();
  const revenue = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar ingresos CSV" }).click();
  expect((await revenue).suggestedFilename()).toBe(
    "ingresos-de-suscripcion.csv",
  );
});
