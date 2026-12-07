import { test, expect, origins } from "./fixtures";

test("Superadministración recibe, clasifica y resuelve el ticket con trazabilidad", async ({
  page,
  context,
  demoSession,
}) => {
  const api = (path: string) =>
    "http://127.0.0.1:5197/api" + path + "?session=" + demoSession;
  const login = await context.request.post(api("/auth/login"), {
    data: {
      application: "web",
      email: "carolina@example.test",
      password: "Servinexo2026!",
    },
  });
  expect(login.ok()).toBeTruthy();
  const headers = { Authorization: "Bearer " + (await login.json()).token };
  const subject = "Acceso a mi cuenta de prueba";
  const message =
    "Solicito asistencia con el acceso de mi cuenta de Home Connect.";
  const created = await context.request.post(api("/support"), {
    headers,
    data: { subject, message },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  for (const data of [
    { choice: "topic", topic: "account" },
    { choice: "agent" },
  ]) {
    const choice = await context.request.post(api("/support/feedback"), {
      headers,
      data: { id, ...data },
    });
    expect(choice.ok(), await choice.text()).toBeTruthy();
  }
  const restricted = await context.request.get(api("/support/admin"), {
    headers,
  });
  expect(restricted.status()).toBe(403);
  await page.goto(origins.admin + "/#/workspace/admin/support?view=waiting");
  const row = page.getByRole("row", { name: new RegExp(subject) });
  await expect(row).toContainText("Cuentas y accesos");
  await row.getByRole("button", { name: /Ver HC-/ }).click();
  await page
    .getByRole("combobox", { name: "Prioridad", exact: true })
    .last()
    .selectOption("high");
  await page
    .getByRole("combobox", { name: "Asignación", exact: true })
    .selectOption("technical");
  await page
    .getByRole("combobox", { name: "Estado", exact: true })
    .last()
    .selectOption("resolved");
  await page.getByLabel("Escalar para seguimiento").check();
  await page
    .getByLabel("Respuesta al solicitante")
    .fill("Revisamos y restablecimos el acceso de tu cuenta.");
  await page
    .getByLabel("Nota interna")
    .fill("Validar la causa con soporte técnico.");
  await page.getByRole("button", { name: "Guardar gestión" }).click();
  await expect(page.getByText("Ticket guardado.")).toBeVisible();
  await page.getByRole("button", { name: "Bitácora" }).click();
  await expect(
    page.getByRole("row", { name: /Validar la causa/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Conversación" }).click();
  await expect(page.getByText(message, { exact: true })).toBeVisible();
  const listResponse = await context.request.get(api("/support"), { headers });
  const { tickets } = await listResponse.json();
  expect(tickets[0]).toMatchObject({
    id,
    message,
    status: "resolved",
    number: expect.stringMatching(/^HC-\d+$/),
  });
  expect(tickets[0].history).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        author: "agent",
        text: "Revisamos y restablecimos el acceso de tu cuenta.",
      }),
    ]),
  );
  expect(tickets[0]).not.toHaveProperty("log");
  await page
    .getByRole("combobox", { name: "Estado", exact: true })
    .selectOption("");
  await page
    .getByRole("combobox", { name: "Seguimiento", exact: true })
    .selectOption("escalated");
  await expect(row).toContainText("SLA cumplido");
  const exported = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exportar CSV" }).click();
  expect((await exported).suggestedFilename()).toBe("homeconnect-tickets.csv");
});

test("La política personaliza la asignación para tickets nuevos", async ({
  page,
}) => {
  await page.goto(origins.admin + "/#/workspace/admin/support");
  await page.getByRole("button", { name: "Política de SLA" }).click();
  await page
    .getByLabel("Asignar tickets nuevos automáticamente según su área")
    .uncheck();
  await page
    .getByLabel("Primera respuesta (h)", { exact: true })
    .nth(1)
    .fill("1");
  await page.getByRole("button", { name: "Guardar política" }).click();
  await expect(page.getByText("Política guardada.")).toBeVisible();
  await page.getByRole("button", { name: "Nuevo ticket" }).click();
  await page.getByLabel("Solicitante").selectOption("demo-owner");
  await page
    .getByLabel("Asunto", { exact: true })
    .fill("Solicitud recibida por teléfono");
  await page
    .getByLabel("Solicitud original")
    .fill("La propietaria solicita asistencia con una cotización.");
  await page.getByRole("button", { name: "Crear ticket" }).click();
  await expect(
    page.getByRole("heading", { name: /Detalle · HC-/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Asignación", exact: true }),
  ).toHaveValue("unassigned");
  await expect(
    page.getByRole("row", { name: /Solicitud recibida por teléfono/ }),
  ).toContainText("Sin asignar");
  await page.getByRole("button", { name: "Resumen", exact: true }).click();
  await page
    .getByRole("button", { name: /Vencen en las próximas 2 h/ })
    .click();
  await expect(
    page.getByRole("row", { name: /Solicitud recibida por teléfono/ }),
  ).toBeVisible();
});
