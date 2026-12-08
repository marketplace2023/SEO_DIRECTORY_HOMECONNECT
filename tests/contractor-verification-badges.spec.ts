import { PDFDocument } from "pdf-lib";
import {
  credentialDate,
  verifiedBadgeKinds,
  type Credential,
  type CredentialDetails,
} from "../src/domain/credentials";
import { expect, origins, test } from "./fixtures";

test("Las insignias exigen aprobación, vigencia y un tipo de documento correspondiente", () => {
  const document = (
    kind: CredentialDetails["kind"],
    status: Credential["status"],
    expiresOn?: string,
  ): Credential => ({
    id: kind,
    name: { es: kind, en: kind },
    reference: "prueba",
    note: "",
    status,
    details: {
      kind,
      expiresOn,
      issuedOn: "2025-01-01",
      issuer: "Entidad ficticia",
      fileId: "86c5c458-edce-493d-8a2d-fe91e09c082b",
      revision: "2025-01-02T00:00:00Z",
    },
  });
  expect(
    verifiedBadgeKinds(
      [
        document("business-registration", "verified"),
        document("insurance", "verified", "2025-03-01"),
        document("license", "pending", "2027-01-01"),
        document("permit", "verified", "2027-01-01"),
      ],
      "2026-01-01",
    ),
  ).toEqual(["business-registration"]);
});

test("El contratista envía los tres documentos y el administrador aprueba cada insignia desde la campana", async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Certificado ficticio de prueba");
  const buffer = Buffer.from(await pdf.save());
  const today = credentialDate();
  const future = new Date(today + "T12:00:00Z");
  future.setUTCDate(future.getUTCDate() + 90);
  const expiresOn = future.toISOString().slice(0, 10);
  const types = [
    ["business-registration", "Registro empresarial"],
    ["insurance", "Seguro vigente"],
    ["license", "Licencia profesional"],
  ] as const;

  await page.goto(origins.contractor + "/#/workspace/contractor/credentials");
  const publicPage = await context.newPage();
  await publicPage.goto(
    origins.web +
      "/#/professionals?category=remodeling&city=Miami&region=Florida",
  );
  const contractorCard = publicPage.locator(
    '.directory-grid [data-professional="ruiz"]',
  );
  const badges = contractorCard.getByRole("list", {
    name: "Insignias de verificación",
  });
  await expect(badges.locator('[data-verified="false"]')).toHaveCount(3);
  for (const [kind] of types) {
    const icon = badges.locator(`[data-credential-kind="${kind}"]`);
    await expect(icon).toHaveCSS(
      "mask-image",
      new RegExp(`/images/credentials/${kind}\\.png`),
    );
    await expect(icon).toHaveCSS("color", "rgb(185, 28, 28)");
  }
  await expect(badges).toHaveText("");
  const badgeLabel = publicPage.locator('[data-slot="tooltip-content"]');
  const registration = badges.getByRole("button", {
    name: "Registro empresarial · Sin verificar",
  });
  await registration.hover();
  await expect(badgeLabel).toContainText("Registro empresarial · Sin verificar");
  await publicPage.keyboard.press("Escape");
  await expect(badgeLabel).toHaveCount(0);
  await badges
    .getByRole("button", { name: "Seguro vigente · Sin verificar" })
    .click();
  await expect(badgeLabel).toContainText("Seguro vigente · Sin verificar");
  await publicPage.keyboard.press("Escape");

  const admin = await context.newPage();
  await admin.goto(origins.admin + "/#/workspace/admin/overview");
  const menu = admin.locator(".adm-notice-menu");
  const notices = menu.getByRole("region", {
    name: "Insignias pendientes de verificar",
  });
  const form = page.locator(".lc-editor");

  for (const [kind, label] of types) {
    await page
      .getByRole("button", { name: "Cargar " + label, exact: true })
      .click();
    await expect(form.locator('select[name="kind"]')).toHaveValue(kind);
    await form.getByLabel("Nombre del documento").fill(label + " ficticio");
    await form.getByLabel("Número o folio").fill("PRUEBA-" + kind);
    await form.getByLabel("Entidad emisora").fill("Entidad ficticia");
    await form.getByLabel("Fecha de emisión").fill(today);
    if (kind !== "business-registration")
      await form.getByLabel("Fecha de vencimiento").fill(expiresOn);
    await form.getByLabel("Archivo del documento").setInputFiles({
      name: kind + ".pdf",
      mimeType: "application/pdf",
      buffer,
    });
    await form
      .getByRole("button", { name: "Guardar y enviar a revisión" })
      .click();
    await expect(
      page.getByText("Documento guardado y enviado a revisión.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      badges.getByRole("listitem").filter({
        has: publicPage.getByRole("button", { name: `${label} · Sin verificar` }),
      }),
    ).toHaveAttribute("data-verified", "false");

    await menu.getByLabel("Notificaciones administrativas").click();
    await notices
      .getByRole("link", { name: new RegExp(label + " · Construcciones Ruiz") })
      .filter({ hasText: label + " ficticio" })
      .click();
    await expect(admin).toHaveURL(/verifications\?professional=ruiz&document=/);
    const detail = admin.locator("#verification-detail");
    await expect(
      detail.getByText(label + " ficticio", { exact: true }),
    ).toBeVisible();
    await detail
      .getByRole("button", { name: "Aprobar en demo", exact: true })
      .click();
    await expect(
      badges.getByRole("listitem").filter({
        has: publicPage.getByRole("button", { name: `${label} · Verificado` }),
      }),
    ).toHaveAttribute("data-verified", "true");
    await expect(badges.locator(`[data-credential-kind="${kind}"]`)).toHaveCSS(
      "color",
      "rgb(33, 107, 67)",
    );
  }
  await expect(badges.locator('[data-verified="true"]')).toHaveCount(3);
  await menu.getByLabel("Notificaciones administrativas").click();
  await expect(notices).toHaveCount(0);
});
