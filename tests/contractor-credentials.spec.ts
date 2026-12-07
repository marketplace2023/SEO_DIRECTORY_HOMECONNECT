import { PDFDocument } from "pdf-lib";
import { credentialDate } from "../src/domain/credentials";
import { expect, origins, test } from "./fixtures";

const api = "http://127.0.0.1:5197";
const base = "/#/workspace/contractor";
const title = "Seguro de obra de prueba";

test("Licencias y seguros registra un documento privado, revisa su versión, alerta y renueva", async ({
  page,
  request,
  demoSession,
}) => {
  const onDay = (offset: number) => {
    const current = new Date(credentialDate() + "T12:00:00Z");
    current.setUTCDate(current.getUTCDate() + offset);
    return current.toISOString().slice(0, 10);
  };
  const pdf = await PDFDocument.create();
  const sheet = pdf.addPage();
  sheet.drawText("Documento de prueba");
  const buffer = Buffer.from(await pdf.save());
  const endpoint = (path: string) => api + path + "?session=" + demoSession;

  await page.goto(origins.contractor + base + "/credentials");
  await page.getByRole("button", { name: "Registrar documento" }).click();
  const form = page.locator(".lc-editor");
  await form.getByLabel("Nombre del documento").fill(title);
  await form.getByLabel("Tipo").selectOption("insurance");
  await form.getByLabel("Número o folio").fill("POL-PRIVADA-001");
  await form.getByLabel("Entidad emisora").fill("Aseguradora de prueba");
  await form.getByLabel("Fecha de emisión").fill(onDay(-60));
  await form.getByLabel("Fecha de vencimiento").fill(onDay(5));
  await form.getByLabel("Archivo del documento").setInputFiles({
    name: "poliza-original.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  const saved = page.waitForResponse((response) =>
    response.url().includes("/api/files/credentials"),
  );
  await form
    .getByRole("button", { name: "Guardar y enviar a revisión" })
    .click();
  const savedResponse = await saved;
  expect(savedResponse.ok(), await savedResponse.text()).toBeTruthy();
  const { credential, file } = await savedResponse.json();
  await expect(
    page.getByText("Documento guardado y enviado a revisión."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(
    page.locator(".lc-detail + dl").getByText("En revisión", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Por vencer", { exact: true }).first(),
  ).toBeVisible();
  expect((await request.get(endpoint("/media/" + file.id))).status()).toBe(404);
  const ownerToken = await page.context().newPage();
  await ownerToken.goto(origins.web);
  const bearer = await ownerToken.evaluate(() =>
    localStorage.getItem(
      "servinexo.auth." + localStorage.getItem("servinexo.demo-session"),
    ),
  );
  expect(
    (
      await request.get(endpoint("/media/" + file.id), {
        headers: { Authorization: "Bearer " + bearer },
      })
    ).status(),
  ).toBe(404);

  await page.getByRole("button", { name: "Ver archivo", exact: true }).click();
  const canvas = page.getByRole("img", { name: "Vista previa del PDF" });
  await expect
    .poll(() => canvas.evaluate((node) => (node as HTMLCanvasElement).height))
    .toBeGreaterThan(150);
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Descargar archivo", exact: true })
    .click();
  expect((await download).suggestedFilename()).toBe("poliza-original.pdf");

  const admin = await page.context().newPage();
  await admin.goto(origins.admin + "/#/workspace/admin/verifications");
  await admin.getByRole("searchbox", { name: "Buscar documento" }).fill(title);
  const submission = admin.locator(".review-card").filter({ hasText: title });
  await expect(submission.getByText(/Aseguradora de prueba/)).toBeVisible();
  const adminDownload = admin.waitForEvent("download");
  await submission.getByRole("button", { name: "Descargar archivo" }).click();
  expect((await adminDownload).suggestedFilename()).toMatch(/\.pdf$/);
  await submission
    .getByRole("textbox", { name: "Observación de la revisión" })
    .fill("Actualiza el folio de la póliza.");
  await submission.getByRole("button", { name: "Solicitar cambios" }).click();
  await expect(
    page.getByText("Actualiza el folio de la póliza."),
  ).toBeVisible();

  await page.goto(origins.contractor + base + "/overview");
  await page.getByRole("link", { name: "Revisar vigencias" }).click();
  await expect(page).toHaveURL(/credentials\?document=/);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await page.getByRole("button", { name: "Actualizar documento" }).click();
  await form.getByLabel("Número o folio").fill("POL-RENOVADA-002");
  await form.getByLabel("Fecha de vencimiento").fill(onDay(90));
  await form.getByLabel("Reemplazar archivo").setInputFiles({
    name: "poliza-renovada.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  await form
    .getByRole("button", { name: "Guardar y enviar a revisión" })
    .click();
  await expect(
    page.getByText("poliza-renovada.pdf", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("No hay documentos vencidos o por vencer", { exact: false }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      async (url) => {
        const token = localStorage.getItem(
          "servinexo.auth." + localStorage.getItem("servinexo.demo-session"),
        );
        return (
          await fetch(url, { headers: { Authorization: "Bearer " + token } })
        ).status;
      },
      endpoint("/media/" + credential.details.fileId),
    ),
  ).toBe(404);
  await submission.getByRole("button", { name: "Aprobar en demo" }).click();
  await expect(
    page.locator(".lc-detail + dl").getByText("Verificado · demo"),
  ).toBeVisible();
  await ownerToken.goto(origins.web + "/#/professionals/ruiz");
  await expect(
    ownerToken.getByText(title, { exact: true }),
  ).toBeVisible();
  await expect(ownerToken.getByText("POL-RENOVADA-002")).toHaveCount(0);

  await page.getByRole("button", { name: "Filtros", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Vigencia", exact: true })
    .selectOption("expiring");
  await expect(
    page.getByText("No hay documentos para esta selección."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await page
    .getByRole("textbox", { name: "Buscar documento" })
    .fill("renovada-002");
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(2);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await page
    .getByRole("button", { name: "Eliminar documento", exact: true })
    .click();
  await expect(
    page.getByText("Documento eliminado.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: title })).toHaveCount(0);
  await ownerToken.reload();
  await expect(
    ownerToken.getByText(title, { exact: true }),
  ).toHaveCount(0);
});
