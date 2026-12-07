import { accessAttempts } from "../src/domain/platform-security";
import { test, expect, origins } from "./fixtures";

test("Seguridad registra accesos, permite revisar alertas y protege la bitácora", async ({
  page,
  request,
  demoSession,
}) => {
  const endpoint = (path: string) =>
    "http://127.0.0.1:5197/api/" + path + "?session=" + demoSession;
  const login = await request.post(endpoint("auth/login"), {
    data: {
      application: "web",
      email: "carolina@example.test",
      password: "Servinexo2026!",
    },
  });
  expect(login.ok()).toBeTruthy();
  const headers = { Authorization: "Bearer " + (await login.json()).token };
  expect(
    (
      await request.get(endpoint("admin/security-overview"), { headers })
    ).status(),
  ).toBe(403);
  const body = {
    application: "admin",
    email: "alerta-seguridad@example.test",
    password: "incorrecta",
  };
  for (let i = 0; i < accessAttempts; i++) {
    expect(
      (await request.post(endpoint("auth/login"), { data: body })).status(),
    ).toBe(401);
  }
  expect(
    (await request.post(endpoint("auth/login"), { data: body })).status(),
  ).toBe(429);
  await page.goto(origins.admin + "/#/workspace/admin/activity");
  await page
    .getByRole("button", { name: "Intento bloqueado", exact: true })
    .click();
  const blocked = page.getByRole("row", {
    name: /Intento bloqueado.*Pendiente/,
  });
  await expect(blocked).toBeVisible();
  await blocked.getByRole("button", { name: /Ver Intento bloqueado/ }).click();
  await page
    .getByRole("textbox", { name: "Nota de revisión" })
    .fill("Incidencia revisada en la prueba de auditoría.");
  await page.getByRole("button", { name: "Marcar como revisada" }).click();
  await expect(page.getByRole("status")).toHaveText(
    "Revisión registrada en la bitácora.",
  );
  await expect(
    page.getByRole("row", { name: /Intento bloqueado.*Revisada/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Auditoría", exact: true }).click();
  await expect(
    page.getByRole("row", { name: /Revisión de alerta/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: /Acceso válido/ }).first(),
  ).toBeVisible();
  for (const format of ["CSV", "PDF"]) {
    const file = page.waitForEvent("download");
    await page.getByRole("button", { name: "Exportar " + format }).click();
    expect((await file).suggestedFilename()).toBe(
      "homeconnect-seguridad." + format.toLowerCase(),
    );
  }
});
