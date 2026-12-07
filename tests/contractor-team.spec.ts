import { expect, origins, test } from "./fixtures";

const base = origins.contractor + "/#/workspace/contractor";
const api = "http://127.0.0.1:5197";

test("El equipo invita, limita permisos en el servidor, registra accesos y revoca sesiones", async ({
  page,
  browser,
  request,
  demoSession,
}) => {
  const email = "miembro-equipo@example.test";
  const password = "EquipoPrueba2026!";
  const endpoint = (path: string) => api + path + "?session=" + demoSession;
  await page.goto(base + "/permissions");
  await page.getByRole("button", { name: "Nuevo usuario" }).click();
  await page.getByLabel("Nombre completo").fill("Equipo QA");
  await page.getByLabel("Correo electrónico").fill(email);
  await page
    .getByRole("combobox", { name: "Rol", exact: true })
    .selectOption("viewer");
  await page.getByRole("button", { name: "Crear invitación" }).click();
  await expect(
    page.getByText("Invitación disponible como enlace de prueba."),
  ).toBeVisible();
  const member = page.getByRole("row").filter({ hasText: email });
  await expect(
    member.getByText("Invitación pendiente", { exact: true }),
  ).toBeVisible();
  await member.getByRole("button", { name: "Ver invitación local" }).click();
  const link = await page
    .getByRole("link", { name: "Abrir enlace de prueba" })
    .getAttribute("href");
  expect(link).toBeTruthy();

  const context = await browser.newContext();
  const teammate = await context.newPage();
  try {
    await teammate.goto(link!);
    await teammate.getByLabel("Nueva contraseña").fill(password);
    await teammate.getByLabel("Confirmar contraseña").fill(password);
    await teammate.getByRole("button", { name: "Continuar" }).click();
    await expect(teammate.getByText(/Contraseña actualizada/)).toBeVisible();
    await teammate.goto(origins.contractor + "/#/login");
    await teammate
      .getByLabel("Correo electrónico", { exact: true })
      .fill(email);
    await teammate.locator('input[name="password"]').fill(password);
    await teammate
      .getByRole("button", { name: "Iniciar sesión", exact: true })
      .click();
    await teammate.waitForURL(/workspace\/contractor/);
    const token = await teammate.evaluate(
      (session) => localStorage.getItem("servinexo.auth." + session),
      demoSession,
    );
    const headers = { Authorization: "Bearer " + token };
    await expect(
      await request.get(endpoint("/api/contractor/estimates"), { headers }),
    ).toBeOK();
    expect(
      (
        await request.post(endpoint("/api/contractor/estimates"), {
          headers,
          data: {
            action: "item",
            code: "BLOQ",
            description: "Modificación denegada",
            unit: "ea",
            unitPriceCents: 100,
            priceSource: "Prueba",
            active: true,
          },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.get(endpoint("/api/contractor/team"), { headers })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.get(
          endpoint("/api/contractor/leads") + "&professional=demo-cobb",
          { headers },
        )
      ).status(),
    ).toBe(403);

    await teammate.goto(base + "/billing");
    await expect(
      teammate.getByText("Acceso de solo lectura en este módulo."),
    ).toBeVisible();
    await teammate.goto(base + "/permissions");
    await expect(
      teammate.getByRole("heading", { name: "Acceso restringido" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Configurar Solo lectura" }).click();
    await page
      .getByRole("combobox", { name: "Facturación", exact: true })
      .selectOption("none");
    await page.getByRole("button", { name: "Guardar permisos" }).click();
    await expect(
      page.getByText("Permisos actualizados para el rol."),
    ).toBeVisible();
    await teammate.goto(base + "/billing");
    await expect(
      teammate.getByRole("heading", { name: "Acceso restringido" }),
    ).toBeVisible();
    const current = await request.get(endpoint("/api/auth/me"), { headers });
    expect((await current.json()).user.teamAccess.billing).toBe("none");

    await page.getByRole("button", { name: "Mis usuarios (2)" }).click();
    await member.getByRole("button", { name: "Editar", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Rol", exact: true })
      .selectOption("operator");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(member.getByText("Operativo", { exact: true })).toBeVisible();
    await member
      .getByRole("button", { name: "Desactivar", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Desactivar usuario", exact: true })
      .click();
    await expect(member.getByText("Inactivo", { exact: true })).toBeVisible();
    expect(
      (await request.get(endpoint("/api/auth/me"), { headers })).status(),
    ).toBe(401);
    expect(
      (
        await request.post(endpoint("/api/auth/login"), {
          data: { email, password, application: "contractor" },
        })
      ).status(),
    ).toBe(401);
    await member.getByRole("button", { name: "Activar", exact: true }).click();
    await expect(member.getByText("Activo", { exact: true })).toBeVisible();
    await expect(
      await request.post(endpoint("/api/auth/login"), {
        data: { email, password, application: "contractor" },
      }),
    ).toBeOK();
    await page
      .getByRole("button", { name: "Bitácora de accesos", exact: true })
      .click();
    await expect(
      page
        .getByRole("row")
        .filter({ hasText: "Equipo QA" })
        .filter({ hasText: "Inicio de sesión" })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: "Usuario desactivado" }),
    ).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: "Permisos actualizados" }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(390);
  } finally {
    await context.close();
  }
});
