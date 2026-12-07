import { expect, origins, test } from "./fixtures";
import type { PlatformRoleWorkspace } from "../src/domain/platform-roles";
import type { AdminSnapshot } from "../src/domain/admin-operations";

const password = "Servinexo2026!";
const staffPassword = "AccesoQA2026!";
const base = origins.admin + "/#/workspace/admin/";

test("Roles y permisos controla el acceso delegado en la interfaz y en el servidor", async ({
  page,
  request,
  browser,
  demoSession,
}) => {
  const api = (path: string) =>
    "http://127.0.0.1:5197" + path + "?session=" + demoSession;
  const operation = "/api/admin/operations";
  const rolePath = "/api/admin/roles";
  const signIn = async (email: string, password: string) => {
    const response = await request.post(api("/api/auth/login"), {
      data: { email, password, application: "admin" },
    });
    await expect(response).toBeOK();
    return (await response.json()).token as string;
  };
  const root = {
    Authorization: "Bearer " + (await signIn("admin@example.test", password)),
  };
  await page.goto(base + "roles");
  await expect(
    page.getByRole("heading", { name: "Roles y permisos", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Matriz de permisos por rol" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nuevo rol", exact: true }).click();
  await page.getByLabel("Nombre del rol").fill("Mesa de cuentas QA");
  await page
    .getByLabel("Descripción")
    .fill("Consulta inicial del directorio de usuarios");
  await page
    .getByRole("combobox", { name: "Usuarios finales", exact: true })
    .selectOption("read");
  await page.getByRole("combobox", { name: "CRM", exact: true }).selectOption("read");
  await page.getByRole("button", { name: "Crear rol", exact: true }).click();
  await page
    .getByRole("button", { name: "Mesa de cuentas QA", exact: true })
    .click();
  await page.getByRole("button", { name: "Activar rol", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Desactivar rol", exact: true }),
  ).toBeVisible();
  const saved = await request.get(api(rolePath), { headers: root });
  const first = ((await saved.json()) as PlatformRoleWorkspace).roles.find(
    (row) => row.name === "Mesa de cuentas QA",
  )!;
  expect(first.active).toBe(true);
  await page.getByLabel("Nombre del miembro").fill("Personal QA");
  await page.getByLabel("Correo del miembro").fill("personal.qa@example.test");
  await page.getByRole("button", { name: "Invitar miembro" }).click();
  await expect(
    page.getByText("Invitación guardada en el buzón local."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ver enlace local" }).click();
  const href = await page
    .getByRole("link", { name: "Abrir invitación local" })
    .getAttribute("href");
  const token = new URLSearchParams(href!.split("?")[1]).get("token");
  await expect(
    await request.post(api("/api/auth/reset-password"), {
      data: { token, password: staffPassword },
    }),
  ).toBeOK();
  const staffToken = await signIn("personal.qa@example.test", staffPassword);
  const staff = { Authorization: "Bearer " + staffToken };
  const snapshot = await request.get(api(operation), { headers: staff });
  const data = (await snapshot.json()) as AdminSnapshot;
  expect(data.accounts.length).toBeGreaterThan(0);
  expect(data.accounts.every((row) => row.role === "owner")).toBe(true);
  expect(data.payments).toEqual([]);
  expect(data.tickets).toEqual([]);
  const consumer = data.accounts[0].id;
  const update = (headers: typeof staff) =>
    request.post(api(operation), {
      headers,
      data: {
        action: "edit-account",
        id: consumer,
        name: "Cliente ajustado QA",
      },
    });
  expect((await update(staff)).status()).toBe(403);
  expect((await request.get(api(rolePath), { headers: staff })).status()).toBe(
    403,
  );
  expect(
    (await request.get(api("/api/support"), { headers: staff })).status(),
  ).toBe(403);
  await expect(await request.get(api("/api/admin/crm"), { headers: staff })).toBeOK();
  expect((await request.post(api("/api/admin/crm"), { headers: staff, data: {} })).status()).toBe(403);
  expect(
    (
      await request.post(api("/api/demo/commands"), {
        headers: staff,
        data: { type: "reset", actor: "admin" },
      })
    ).status(),
  ).toBe(403);
  const bootstrap = await request.post(api("/api/demo/bootstrap"), {
    headers: staff,
    data: {},
  });
  const scoped = await bootstrap.json();
  expect(scoped.requests).toEqual([]);
  expect(scoped.messages).toEqual([]);
  expect(scoped.audit).toEqual([]);

  const delegated = await browser.newContext();
  try {
    await delegated.addInitScript(
      ({ session, token }) => {
        localStorage.setItem("servinexo.demo-session", session);
        localStorage.setItem("servinexo.auth." + session, token);
      },
      { session: demoSession, token: staffToken },
    );
    const staffPage = await delegated.newPage();
    await staffPage.goto(base + "users");
    await expect(
      staffPage.getByRole("heading", { name: "Usuarios finales", exact: true }),
    ).toBeVisible();
    await expect(
      staffPage.getByText("Acceso de consulta para este módulo."),
    ).toBeVisible();
    await staffPage.goto(base + "crm");
    await expect(staffPage.getByRole("heading", { name: "CRM", exact: true })).toBeVisible();
    await expect(staffPage.getByRole("button", { name: "Nueva cuenta", exact: true })).toHaveCount(0);
    await staffPage.goto(base + "roles");
    await expect(
      staffPage
        .getByRole("alert")
        .filter({ hasText: "Tu rol no tiene acceso" }),
    ).toBeVisible();
    await expect(
      staffPage.getByText("No hay conexión con el servicio local de datos."),
    ).toHaveCount(0);

    const role = page
      .getByRole("row")
      .filter({ hasText: "Mesa de cuentas QA" })
      .filter({
        has: page.getByRole("button", { name: "Editar", exact: true }),
      });
    await role.getByRole("button", { name: "Editar", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Usuarios finales", exact: true })
      .selectOption("write");
    await page.getByRole("button", { name: "Guardar permisos" }).click();
    await expect(
      page.getByRole("button", { name: "Guardar permisos" }),
    ).toHaveCount(0);
    await expect(await update(staff)).toBeOK();

    await role.getByRole("button", { name: "Duplicar", exact: true }).click();
    await page
      .getByRole("button", { name: "Mesa de cuentas QA (copia)", exact: true })
      .click();
    await page.getByRole("button", { name: "Eliminar rol" }).click();
    await page.getByRole("button", { name: "Confirmar eliminación" }).click();
    await expect(
      page.getByRole("button", {
        name: "Mesa de cuentas QA (copia)",
        exact: true,
      }),
    ).toHaveCount(0);

    await page
      .getByRole("button", { name: "Mesa de cuentas QA", exact: true })
      .click();
    await page.getByRole("button", { name: "Desactivar rol" }).click();
    await expect(
      page.getByRole("button", { name: "Activar rol", exact: true }),
    ).toBeVisible();
    expect((await update(staff)).status()).toBe(403);
    const inactive = await request.get(api(operation), { headers: staff });
    expect(((await inactive.json()) as AdminSnapshot).accounts).toEqual([]);

    await page
      .getByRole("combobox", { name: "Cuenta administrativa" })
      .selectOption({ label: "Personal QA · personal.qa@example.test" });
    await page.getByRole("combobox", { name: "Rol asignado" }).selectOption("");
    await page.getByRole("button", { name: "Guardar asignación" }).click();
    await expect(
      page.getByRole("row").filter({ hasText: "personal.qa@example.test" }),
    ).toContainText("Sin rol");
    await page
      .getByRole("button", { name: "Bitácora de cambios", exact: true })
      .click();
    await expect(
      page
        .getByRole("row")
        .filter({ hasText: /Desactivación.*Mesa de cuentas QA/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: /Asignación.*Personal QA/ }),
    ).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(390);
  } finally {
    await delegated.close();
  }
});
