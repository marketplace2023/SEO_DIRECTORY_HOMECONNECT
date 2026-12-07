import { randomUUID } from "node:crypto";
import { expect, origins, test } from "./fixtures";

test("El panel vincula una denuncia con la reseña, conserva la evidencia y permite escalar y resolver", async ({
  page,
  request,
  demoSession,
}) => {
  const endpoint = (path: string) =>
    "http://127.0.0.1:5197" +
    path +
    (path.includes("?") ? "&" : "?") +
    "session=" +
    demoSession;
  async function login(email: string, application: string) {
    const response = await request.post(endpoint("/api/auth/login"), {
      data: {
        email,
        application,
        password: "Servinexo2026!",
      },
    });
    expect(response.ok()).toBeTruthy();
    return { Authorization: "Bearer " + (await response.json()).token };
  }
  const admin = await login("admin@example.test", "admin");
  const owner = await login("carolina@example.test", "web");
  const contractor = await login("ruiz@example.test", "contractor");
  const projectId = "seed-project-kitchen";
  async function post(
    path: string,
    headers: Record<string, string>,
    data: unknown,
    status = 200,
  ) {
    const response = await request.post(endpoint(path), { headers, data });
    expect(response.status(), await response.text()).toBe(status);
  }
  for (const milestoneId of ["work", "delivery"]) {
    await post("/api/demo/commands", contractor, {
      type: "milestone",
      id: randomUUID(),
      actor: "contractor",
      actingProfessional: "ruiz",
      at: new Date().toISOString(),
      projectId,
      milestoneId,
    });
  }
  await post("/api/projects/confirm", owner, { projectId });
  const text = "El resultado fue correcto, pero incluyó un enlace promocional.";
  await post("/api/reviews", owner, { projectId, rating: 2, text }, 201);

  await page.goto(origins.admin + "/#/workspace/admin/reviews");
  await expect(
    page.getByRole("heading", { name: "Reseñas y denuncias", exact: true }),
  ).toBeVisible();
  const reviewRow = page.getByRole("row", {
    name: /2\/5.*Pendiente.*Ver reseña/,
  });
  await reviewRow.getByRole("button", { name: "Ver reseña" }).click();
  let review = page.getByRole("dialog", { name: "Detalle de la reseña" });
  await expect(review.getByText(text)).toBeVisible();
  await review
    .getByLabel("Motivo de moderación")
    .fill("Se verificó la entrega y la autoría de la reseña.");
  await review.getByRole("button", { name: "Guardar decisión" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Decisión de moderación guardada." }),
  ).toBeVisible();
  await expect(reviewRow).toContainText("Publicada");

  const reviews = await request.get(endpoint("/api/reviews?moderation=1"), {
    headers: admin,
  });
  const { id } = (await reviews.json()).reviews.find(
    (item: { text: string }) => item.text === text,
  );
  const reason = "La reseña contiene una promoción que requiere revisión.";
  const evidenceUrl = "https://evidencia.example.test/caso";
  await post(
    "/api/reviews/report",
    contractor,
    { id, reason, evidenceUrl },
    201,
  );
  await page.reload();
  const reportRow = page.getByRole("row", { name: new RegExp(reason) });
  await reportRow.getByRole("button", { name: "Ver denuncia" }).click();
  const report = page.getByRole("dialog", { name: "Detalle de la denuncia" });
  await expect(
    report.getByRole("link", { name: /Abrir evidencia/ }).first(),
  ).toHaveAttribute("href", evidenceUrl);
  await report.getByLabel("Tipo de denuncia").selectOption("spam");
  await report.getByLabel("Severidad").selectOption("high");
  await report.getByLabel("Estado de la denuncia").selectOption("escalated");
  await report
    .getByLabel("Nota de seguimiento o resolución")
    .fill("Se escala para verificar el destino del enlace.");
  await report.getByRole("button", { name: "Registrar seguimiento" }).click();
  await expect(reportRow).toContainText("Escalada");
  await expect(reportRow).toContainText("Alta");
  await post("/api/reviews/report", contractor, { id, reason }, 409);

  await reportRow.getByRole("button", { name: "Ver denuncia" }).click();
  await report.getByRole("button", { name: "Ver reseña vinculada" }).click();
  review = page.getByRole("dialog", { name: "Detalle de la reseña" });
  await review.getByLabel("Decisión").selectOption("rejected");
  await review
    .getByRole("combobox", { name: "Infracción", exact: true })
    .selectOption("spam");
  await review
    .getByLabel("Motivo de moderación")
    .fill("La evidencia confirmó la promoción no autorizada.");
  await review.getByLabel("Enlace de evidencia").fill(evidenceUrl);
  await review.getByRole("button", { name: "Guardar decisión" }).click();
  await expect(reviewRow).toContainText("Oculta");
  const hidden = await request.get(endpoint("/api/reviews?professional=ruiz"));
  expect(
    (await hidden.json()).reviews.map((item: { id: string }) => item.id),
  ).not.toContain(id);

  await reportRow.getByRole("button", { name: "Ver denuncia" }).click();
  await report.getByLabel("Estado de la denuncia").selectOption("resolved");
  await report
    .getByLabel("Nota de seguimiento o resolución")
    .fill("Se ocultó la reseña tras validar la infracción de contenido.");
  await report.getByRole("button", { name: "Registrar seguimiento" }).click();
  await expect(reportRow).toContainText("Resuelta");
  await reportRow.getByRole("button", { name: "Ver denuncia" }).click();
  await expect(
    report.getByRole("list", { name: "Historial de la denuncia" }),
  ).toContainText("Se escala para verificar");
  await report.getByRole("button", { name: "Cerrar editor" }).click();

  await page.getByLabel("Estado de la denuncia").selectOption("active");
  await expect(reportRow).toHaveCount(0);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar Excel" }).click();
  expect((await download).suggestedFilename()).toBe("resenas-y-denuncias.xlsx");

  await page.getByRole("button", { name: "Nueva denuncia" }).click();
  const newReport = page.getByRole("dialog", { name: "Nueva denuncia" });
  await newReport.getByLabel("Contratista").selectOption("ruiz");
  await newReport.getByLabel("Tipo de denuncia").selectOption("nap");
  await newReport
    .getByLabel("Motivo de la denuncia")
    .fill("La dirección del negocio difiere entre las fichas.");
  await newReport.getByRole("button", { name: "Registrar denuncia" }).click();
  await expect(
    page.getByRole("row", {
      name: /NAP inconsistente.*Administración.*Abierta/,
    }),
  ).toBeVisible();

  await post("/api/seo/content?professional=ruiz", admin, {
    type: "review",
    title: "Comentario externo documentado",
    body: "Muy buena atención en la visita técnica.",
    author: "Cliente externo",
    rating: 4,
    status: "published",
    sourceUrl: "https://www.google.com/maps/place/example",
    targetUrl: "",
    image: "",
    keywordIds: [],
    reply: "",
    evidence: "Registro con verificación manual.",
    publishedAt: "2025-10-15T10:00:00.000Z",
  });
  await page.reload();
  await page
    .getByRole("combobox", { name: "Fuente", exact: true })
    .selectOption("Google");
  const external = page.getByRole("row", {
    name: /Cliente externo.*Google.*4\/5/,
  });
  await external.getByRole("button", { name: "Ver registro SEO" }).click();
  await expect(
    page.getByRole("dialog", { name: "Reseña externa registrada" }),
  ).toContainText("Muy buena atención");
  await expect(
    page.getByRole("button", { name: "Guardar decisión" }),
  ).toHaveCount(0);
});
