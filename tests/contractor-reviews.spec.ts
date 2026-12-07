import { randomUUID } from "node:crypto";
import { test, expect, origins } from "./fixtures";

test("Reseñas del contratista invita por chat, analiza, destaca y modifica la respuesta", async ({
  page,
  context,
  request,
  demoSession,
}) => {
  const api = (path: string) =>
    "http://127.0.0.1:5197" +
    path +
    (path.includes("?") ? "&" : "?") +
    "session=" +
    demoSession;
  async function login(email: string, application: string) {
    const response = await request.post(api("/api/auth/login"), {
      data: { email, application, password: "Servinexo2026!" },
    });
    expect(response.ok()).toBeTruthy();
    return { Authorization: "Bearer " + (await response.json()).token };
  }
  const contractor = await login("ruiz@example.test", "contractor");
  const owner = await login("carolina@example.test", "web");
  const admin = await login("admin@example.test", "admin");
  const projectId = "seed-project-kitchen";
  const command = (type: string, extra: Record<string, string> = {}) =>
    request.post(api("/api/demo/commands"), {
      headers: contractor,
      data: {
        type,
        id: randomUUID(),
        actor: "contractor",
        actingProfessional: "ruiz",
        at: new Date().toISOString(),
        projectId,
        ...extra,
      },
    });
  for (const milestoneId of ["work", "delivery"]) {
    const response = await command("milestone", { milestoneId });
    expect(response.ok()).toBeTruthy();
  }
  await page.goto(origins.contractor + "/#/workspace/contractor/reviews");
  await expect(
    page.getByRole("heading", { name: "Reseñas", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Solicitar reseña", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Proyecto finalizado" })
    .selectOption(projectId);
  await page.getByRole("button", { name: "Enviar por Mensajes" }).click();
  await expect(
    page.getByText("Invitación enviada al cliente por Mensajes."),
  ).toBeVisible();
  expect((await command("reviewInvite", { language: "es" })).status()).toBe(
    409,
  );
  const ownerPage = await context.newPage();
  await ownerPage.goto(
    origins.web + "/#/workspace/owner/messages?professional=ruiz",
  );
  const invitation = ownerPage.getByRole("link", {
    name: "Abrir proyecto y dejar reseña",
  });
  await expect(invitation).toHaveAttribute(
    "href",
    "#/workspace/owner/projects/" + projectId,
  );
  await invitation.click();
  await expect(
    ownerPage.getByRole("heading", { name: "Entrega y reseña", exact: true }),
  ).toBeVisible();

  const confirm = await request.post(api("/api/projects/confirm"), {
    headers: owner,
    data: { projectId },
  });
  expect(confirm.ok()).toBeTruthy();
  const created = await request.post(api("/api/reviews"), {
    headers: owner,
    data: {
      projectId,
      rating: 5,
      text: "Excelente ejecución y comunicación en la remodelación.",
      aspects: { quality: 5, cleanliness: 4 },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const moderation = await request.get(api("/api/reviews?moderation=1"), {
    headers: admin,
  });
  const reviewId = (await moderation.json()).reviews.find(
    (row: { projectId: string }) => row.projectId === projectId,
  ).id;
  const published = await request.post(api("/api/reviews/moderate"), {
    headers: admin,
    data: {
      id: reviewId,
      status: "published",
      note: "Verificación de prueba.",
    },
  });
  expect(published.ok()).toBeTruthy();
  expect(
    (
      await request.get(api("/api/reviews/manage"), { headers: owner })
    ).status(),
  ).toBe(403);

  await page.reload();
  await expect(
    page.getByText("Excelente ejecución y comunicación en la remodelación.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText("Limpieza", { exact: true }).locator(".."),
  ).toContainText("4/5");
  await page
    .getByRole("combobox", { name: "Calificación", exact: true })
    .selectOption("2");
  await expect(
    page.getByText("No hay reseñas para estos filtros."),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Calificación", exact: true })
    .selectOption("");
  await page.getByRole("button", { name: "Responder", exact: true }).click();
  await page
    .getByLabel("Respuesta pública")
    .fill("Gracias por compartir tu experiencia.");
  await page.getByRole("button", { name: "Guardar respuesta" }).click();
  await expect(
    page.getByText("Respuesta guardada.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Editar respuesta", exact: true })
    .click();
  await page
    .getByLabel("Respuesta pública")
    .fill("Gracias por confiar en nuestro equipo.");
  await page.getByRole("button", { name: "Guardar respuesta" }).click();
  await expect(
    page.getByText("Gracias por confiar en nuestro equipo.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Ver detalle", exact: true }).click();
  await page
    .getByRole("button", { name: "Destacar reseña", exact: true })
    .click();
  await expect(page.getByText("Destacada", { exact: true })).toBeVisible();
  const csv = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV", exact: true }).click();
  expect((await csv).suggestedFilename()).toBe("home-connect-resenas.csv");
  await page
    .getByRole("button", { name: "Eliminar respuesta", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Confirmar eliminación", exact: true })
    .click();
  await expect(
    page.getByText("Respuesta eliminada.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Historial de respuestas (3)", { exact: true }),
  ).toBeVisible();
  const publicReviews = await request.get(
    api("/api/reviews?professional=ruiz"),
  );
  expect((await publicReviews.json()).reviews[0]).toMatchObject({
    id: reviewId,
    featured: true,
  });
  const mine = await request.get(api("/api/reviews/mine"), { headers: owner });
  expect((await mine.json()).reviews[0].replyHistory).toBeUndefined();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
