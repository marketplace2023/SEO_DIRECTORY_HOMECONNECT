import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { expect, origins, test } from "./fixtures";

test("Verificación documental aplica lotes por versión, comunica decisiones y guarda alertas", async ({
  page,
  request,
  demoSession,
}) => {
  const url = (path: string) =>
    "http://127.0.0.1:5197" + path + "?session=" + demoSession;
  const adminPath = "/api/admin/credentials";
  const login = async (email: string, application: string) => {
    const response = await request.post(url("/api/auth/login"), {
      data: { email, application, password: "Servinexo2026!" },
    });
    await expect(response).toBeOK();
    return { Authorization: "Bearer " + (await response.json()).token };
  };
  const admin = await login("admin@example.test", "admin");
  const contractor = await login("ruiz@example.test", "contractor");
  const day = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/New_York",
  }).format(new Date());
  const expiry = (offset: number) =>
    new Date(Date.parse(day) + offset * 86_400_000).toISOString().slice(0, 10);
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Verificacion de prueba");
  const file = {
    name: "credencial.pdf",
    data: Buffer.from(await pdf.save()).toString("base64"),
  };
  async function submit(
    title: string,
    reference: string,
    id = randomUUID(),
    revision?: string,
  ) {
    const response = await request.post(url("/api/files/credentials"), {
      headers: contractor,
      data: {
        action: "save",
        id,
        title,
        reference,
        revision,
        kind: "license",
        issuer: "Entidad documental QA",
        issuedOn: day,
        expiresOn: expiry(42),
        file,
      },
    });
    await expect(response).toBeOK();
    return (await response.json()).credential as {
      id: string;
      details: { revision: string };
    };
  }
  const first = await submit("Documento QA Alfa", "ALFA-QA");
  const second = await submit("Documento QA Beta", "BETA-QA");
  const refresh = await submit(
    "Documento QA Beta",
    "BETA-NUEVO-QA",
    second.id,
    second.details.revision,
  );
  const attempt = await request.post(url(adminPath), {
    headers: admin,
    data: {
      action: "review",
      decision: "approve",
      note: "",
      documents: [first, second].map((row) => ({
        professionalId: "ruiz",
        credentialId: row.id,
        revision: row.details.revision,
      })),
    },
  });
  expect(attempt.status()).toBe(409);
  const firstHistory = await request.get(url(adminPath), { headers: admin });
  await expect(firstHistory).toBeOK();
  expect((await firstHistory.json()).history).toEqual([]);
  expect(
    (await request.get(url(adminPath), { headers: contractor })).status(),
  ).toBe(403);

  await page.goto(
    origins.admin + "/#/workspace/admin/verifications?professional=ruiz",
  );
  await expect(
    page.getByRole("heading", { name: "Verificación documental", exact: true }),
  ).toBeVisible();
  const query = page.getByRole("searchbox", { name: "Buscar documento" });
  await query.fill("Documento QA");
  await page
    .getByRole("button", { name: "Revisión masiva", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: "Seleccionar Documento QA Alfa" })
    .check();
  await page
    .getByRole("checkbox", { name: "Seleccionar Documento QA Beta" })
    .check();
  const batch = page
    .getByRole("heading", { name: "Revisión masiva de documentos" })
    .locator("..");
  await batch.getByRole("button", { name: "Aprobar en demo" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "2 documentos" }),
  ).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: "BETA-NUEVO-QA" }),
  ).toHaveCount(0);

  await submit("Documento QA Gamma", "GAMMA-QA");
  await page
    .getByRole("button", {
      name: "Ver detalle de Documento QA Gamma",
      exact: true,
    })
    .click();
  const detail = page.locator("#verification-detail");
  await detail
    .getByRole("textbox", { name: "Observación de la revisión" })
    .fill("El emisor debe coincidir con el registro.");
  await detail.getByRole("button", { name: "Rechazar", exact: true }).click();
  await expect(
    page.getByText("Documento rechazado.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Bitácora", exact: true }).click();
  await expect(
    page.getByRole("row").filter({ hasText: /GAMMA-QA.*Documento rechazado/ }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: /BETA-NUEVO-QA.*Documento aprobado/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("row").filter({ hasText: /ALFA-QA.*Documento aprobado/ }),
  ).toBeVisible();

  const [exported] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Exportar Excel" }).click(),
  ]);
  expect(exported.suggestedFilename()).toBe(
    "home-connect-bitacora-documental.xlsx",
  );
  expect(await exported.failure()).toBeNull();
  await page.getByRole("button", { name: "Documentos", exact: true }).click();
  await page.getByRole("button", { name: "Configurar alertas" }).click();
  await page.getByLabel("Días de anticipación").fill("60");
  await page.getByRole("button", { name: "Guardar alertas" }).click();
  await expect(
    page.getByText("Plazo de alertas actualizado.", { exact: true }),
  ).toBeVisible();

  const partner = await page.context().newPage();
  await partner.goto(origins.contractor + "/#/workspace/contractor/overview");
  await expect(
    partner.getByRole("link", { name: "Revisar vigencias" }),
  ).toBeVisible();
  await partner.getByLabel("Alertas del panel").click();
  await expect(
    partner.getByRole("link", {
      name: /Documento QA Gamma.*Documento rechazado/,
    }),
  ).toBeVisible();
  const state = await request.post(url("/api/demo/bootstrap"), {
    headers: contractor,
    data: {},
  });
  expect((await state.json()).credentialAlertDays).toBe(60);
  expect(refresh.details.revision).not.toBe(second.details.revision);
  await partner.close();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
});
