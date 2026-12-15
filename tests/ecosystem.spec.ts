import { test, expect, submitEstimate } from "./fixtures";
import type { Page } from "@playwright/test";

const section = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Secciones del espacio" })
    .getByRole("button", { name, exact: true });
async function role(page: Page, value: string) {
  const prefix =
    value === "contractor"
      ? "/contractor/"
      : ["admin", "supplier", "business", "ally"].includes(value)
        ? "/admin/"
        : "/";
  await page.goto(prefix + "#/workspace/" + value);
  await expect(
    page.getByRole("navigation", { name: "Secciones del espacio" }),
  ).toBeVisible();
}
async function createRequest(page: Page) {
  await page.goto("/#/quote");
  await page
    .getByRole("textbox", { name: "Título del proyecto" })
    .fill("Renovar cocina familiar");
  await page
    .getByRole("combobox", { name: "Categoría", exact: true })
    .selectOption("remodeling");
  await page
    .getByRole("combobox", { name: "Servicio", exact: true })
    .selectOption("remodeling-1");
  await page
    .getByRole("textbox", { name: "Ciudad y país" })
    .fill("Miami, Estados Unidos");
  await page
    .getByRole("textbox", { name: "Descripción del proyecto" })
    .fill("Cambiar acabados y renovar los gabinetes de la cocina.");
  await page
    .getByRole("spinbutton", { name: /Presupuesto orientativo/ })
    .fill("1500");
  await page
    .getByRole("button", { name: "Publicar solicitud de prueba" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Renovar cocina familiar", exact: true }),
  ).toBeVisible();
  return page.url();
}
async function propose(page: Page, amount: string) {
  await section(page, "Solicitudes recibidas").click();
  await page
    .locator(".cl-row")
    .filter({ hasText: "Renovar cocina familiar" })
    .click();
  await page
    .getByRole("link", { name: "Crear cotización", exact: true })
    .click();
  await submitEstimate(page, String(Number(amount) / 2), "7", {
    fromRequest: false,
  });
}

test("el cliente crea una solicitud en un diálogo y la ve en el listado de su panel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/#/workspace/owner/overview");
  await page.getByRole("link", { name: "Solicitar nuevo servicio" }).click();
  await expect(page).toHaveURL(/#\/workspace\/owner\/requests\?new=1$/);
  const dialog = page.getByRole("dialog", { name: "Solicitar nuevo servicio" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox", { name: "Título del proyecto" }).fill("Pintar el pasillo desde el panel");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/workspace\/owner\/requests$/);
  await page.locator("#owner-new-request").click();
  await expect(dialog.getByRole("textbox", { name: "Título del proyecto" })).toHaveValue("Pintar el pasillo desde el panel");
  await dialog.getByRole("combobox", { name: "Categoría", exact: true }).selectOption("painting");
  await dialog.getByRole("combobox", { name: "Servicio", exact: true }).selectOption("painting-1");
  await dialog.getByRole("textbox", { name: "Ciudad y país" }).fill("Lilburn, Estados Unidos");
  await dialog.getByRole("textbox", { name: "Descripción del proyecto" }).fill("Preparar las paredes y pintar el pasillo.");
  await dialog.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/workspace\/owner\/requests$/);
  await expect(page.locator('.owner-sections button[aria-label="Solicitudes"]')).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("status").filter({ hasText: "Solicitud enviada" })).toBeVisible();
  const request = page.locator(".eco-records").getByRole("button", { name: /Pintar el pasillo desde el panel/ });
  await expect(request).toHaveCount(1);
  await expect(request).toBeVisible();
  await page.reload();
  await expect(request).toBeVisible();
  await request.click();
  await expect(page.getByRole("heading", { name: "Pintar el pasillo desde el panel", exact: true })).toBeVisible();
});

test("catálogo normalizado, servicio y enlace compartible con filtros", async ({
  page,
}) => {
  await page.goto("/#/catalog");
  await expect(page.locator("[data-catalog-category-tile]")).toHaveCount(49);
  await page
    .locator("[data-catalog-category-tile]")
    .filter({ hasText: "Pintura" })
    .click();
  await expect(page).toHaveURL(/category=painting/);
  await expect(page.locator("[data-catalog-areas] .category-tile")).toHaveCount(5);
  await page.getByRole("link", { name: /Pintura de interiores/ }).click();
  await expect(page).toHaveURL(/services\/painting-1/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Pintura de interiores",
  );
  await page.goto("/#/professionals?category=remodeling&city=Doral");
  await expect(page.getByRole("status")).toHaveText("2 perfiles publicados");
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Categoría", exact: true }),
  ).toHaveValue("remodeling");
  await expect(
    page.getByRole("combobox", { name: "¿Dónde?", exact: true }),
  ).toHaveValue("Doral");
  await expect(page.getByRole("status")).toHaveText("2 perfiles publicados");
});

test("solicitud → comparación de propuestas → proyecto → hitos, con persistencia", async ({
  page,
}) => {
  const requestUrl = await createRequest(page);
  await role(page, "contractor");
  await propose(page, "1400");
  await page
    .getByRole("combobox", { name: "Perfil de prueba" })
    .selectOption("habita");
  await propose(page, "1250");
  await page.goto(requestUrl);
  await expect(page.locator(".proposal-card")).toHaveCount(2);
  const proposal = page
    .locator(".proposal-card")
    .filter({ hasText: "Estudio Habita" });
  await proposal
    .getByRole("button", { name: "Aceptar propuesta de prueba" })
    .click();
  await expect(page).toHaveURL(/owner\/projects\//);
  const projectId = page.url().split("/").at(-1)!;
  await expect(page.getByText("0%", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Renovar cocina familiar", exact: true }),
  ).toBeVisible();
  await role(page, "contractor");
  await page
    .getByRole("combobox", { name: "Perfil de prueba" })
    .selectOption("habita");
  await section(page, "Proyectos").click();
  await page.getByRole("button", { name: /Renovar cocina familiar/ }).click();
  for (const label of [
    "Visita y planificación",
    "Ejecución del trabajo",
    "Entrega y revisión final",
  ])
    await page.getByRole("checkbox", { name: label }).check();
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
  await expect(page.getByText("Completado", { exact: true })).toBeVisible();
  await page.goto(`/#/workspace/owner/projects/${projectId}`);
  await expect(page.getByRole("checkbox").first()).toBeDisabled();
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("servinexo.ecosystem.v1")!),
  );
  expect(saved.projects).toHaveLength(3);
  expect(
    saved.proposals.filter((p: { status: string }) => p.status === "accepted"),
  ).toHaveLength(3);
  expect(
    saved.proposals.filter((p: { status: string }) => p.status === "declined"),
  ).toHaveLength(2);
  await page.screenshot({
    path: ".artifacts/ecosystem-project-desktop.png",
    fullPage: true,
  });
});

test("credenciales: devolución con observación, reenvío y aprobación", async ({
  page,
}) => {
  async function openCredential() {
    await role(page, "contractor");
    await page
      .getByRole("combobox", { name: "Perfil de prueba" })
      .selectOption("gwinnett");
    await section(page, "Licencias y seguros").click();
    return page
      .locator(".credential-editor")
      .filter({ hasText: "Identidad comercial" });
  }
  const initial = await openCredential();
  await initial.getByRole("button", { name: "Enviar a revisión" }).click();
  await expect(initial.getByText("En revisión", { exact: true })).toBeVisible();
  await page.goto("/#/workspace/ally/verifications");
  const review = page
    .locator(".review-card")
    .filter({ hasText: "Gwinnett Aqua Taller" });
  await review.getByRole("button", { name: "Solicitar cambios" }).click();
  await expect(review).toBeVisible();
  await review
    .getByRole("textbox", { name: "Observación de la revisión" })
    .fill("Completa la referencia del documento de muestra.");
  await review.getByRole("button", { name: "Solicitar cambios" }).click();
  await expect(review).toHaveCount(0);
  const credential = await openCredential();
  await expect(
    credential.getByText("Requiere cambios", { exact: true }),
  ).toBeVisible();
  await credential
    .getByRole("textbox", { name: "Referencia del documento" })
    .fill("DEMO-ID-CORREGIDO");
  await credential.getByRole("button", { name: "Enviar a revisión" }).click();
  await expect(
    credential.getByText("En revisión", { exact: true }),
  ).toBeVisible();
  await role(page, "admin");
  await section(page, "Verificaciones").click();
  await page
    .locator(".review-card")
    .filter({ hasText: "Gwinnett Aqua Taller" })
    .getByRole("button", { name: "Aprobar en demo" })
    .click();
  await page.goto("/#/professionals/gwinnett");
  await expect(
    page
      .locator(".credential-public")
      .filter({ hasText: "Identidad comercial" })
      .getByText("Verificado · demo"),
  ).toBeVisible();
});

test("favoritos, mensajes entre roles y publicación", async ({ page }) => {
  let restoreSession!: () => void;
  const sessionReady = new Promise<void>((resolve) => {
    restoreSession = resolve;
  });
  await page.route("**/api/auth/me?**", async (route) => {
    await sessionReady;
    await route.continue();
  });
  await page.goto("/#/professionals/ruiz");
  await expect(
    page.getByRole("button", { name: "En favoritos", exact: true }),
  ).toBeDisabled();
  restoreSession();
  await page.getByRole("button", { name: "En favoritos", exact: true }).click();
  await page
    .getByRole("button", { name: "Añadir a favoritos", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "En favoritos", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.goto("/#/professionals?region=all");
  const heart = page.getByRole("button", {
    name: "Favorito: Construcciones Ruiz",
    exact: true,
  });
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await page.goto("/#/workspace/owner/favorites");
  await expect(
    page.getByRole("button", { name: "Construcciones Ruiz", exact: true }),
  ).toBeVisible();
  await page.goto("/#/workspace/owner/messages?professional=ruiz");
  await page
    .getByRole("textbox", { name: "Mensaje", exact: true })
    .fill("¿Incluye visita previa?");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await role(page, "contractor");
  await section(page, "CRM").click();
  await page.getByRole("link", { name: "Mensajes", exact: true }).click();
  await expect(
    page.getByText("¿Incluye visita previa?", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Mensaje", exact: true })
    .fill("Sí, coordinamos una visita antes de empezar.");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await page.goto("/#/");
  const bell = page.getByRole("button", { name: /^Notificaciones/ });
  await bell.click();
  await expect(page).toHaveURL(/\/#\/$/);
  const panel = page.getByRole("region", { name: "Notificaciones" });
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(bell).toBeFocused();
  await bell.click();
  await panel
    .getByRole("link", { name: /Sí, coordinamos una visita antes de empezar/ })
    .click();
  await expect(page).toHaveURL(/workspace\/owner\/messages\?professional=ruiz/);
  await expect(panel).toHaveCount(0);
  await expect(
    page.getByText("Sí, coordinamos una visita antes de empezar.", {
      exact: true,
    }),
  ).toBeVisible();
  await role(page, "admin");
  await section(page, "Perfiles").click();
  await page
    .locator(".publication-row")
    .filter({ hasText: "Construcciones Ruiz" })
    .getByRole("button", { name: "Retirar publicación" })
    .click();
  await page.goto("/#/professionals/ruiz");
  await expect(
    page.getByRole("heading", { name: "Esta página no está disponible" }),
  ).toBeVisible();
});

test("proveedor, organización y reinicio controlado de datos", async ({
  page,
}) => {
  await page.goto("/#/workspace/supplier/inventory");
  await page
    .getByRole("textbox", { name: "Nombre del material" })
    .fill("Sellador de demostración");
  await page
    .getByRole("textbox", { name: "Unidad", exact: true })
    .fill("envase");
  await page.getByRole("spinbutton", { name: "Existencias" }).fill("9");
  await page.getByRole("spinbutton", { name: "Precio · USD" }).fill("20");
  await page
    .getByRole("button", { name: "Añadir material", exact: true })
    .click();
  await expect(
    page.getByRole("row").filter({ hasText: "Sellador de demostración" }),
  ).toBeVisible();
  await role(page, "business");
  await section(page, "Equipo").click();
  await page
    .getByRole("textbox", { name: "Nombre del integrante" })
    .fill("Marta Demo");
  await page
    .getByRole("textbox", { name: "Responsabilidad" })
    .fill("Diseño de espacios");
  await page
    .getByRole("button", { name: "Añadir integrante de prueba" })
    .click();
  await expect(page.getByRole("heading", { name: "Marta Demo" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Marta Demo" })).toBeVisible();
  await role(page, "admin");
  await section(page, "Configuración").click();
  await page.getByRole("button", { name: "Restablecer demostración" }).click();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  let saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("servinexo.ecosystem.v1")!),
  );
  expect(saved.team).toHaveLength(3);
  await page.getByRole("button", { name: "Restablecer demostración" }).click();
  await page
    .getByRole("button", { name: "Confirmar restablecimiento" })
    .click();
  await expect(page.getByRole("status")).toHaveText(
    "Demostración restablecida.",
  );
  saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("servinexo.ecosystem.v1")!),
  );
  expect(saved.team).toHaveLength(2);
  expect(saved.materials).toHaveLength(3);
});

test("pantallas móviles, rutas desconocidas y recuperación de almacenamiento inválido", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const path of [
    "/catalog?category=painting",
    "/professionals/ruiz",
    "/quote",
    "/workspace/owner",
    "/workspace/supplier/inventory",
    "/workspace/ally/verifications",
    "/resources",
    "/coverage",
  ]) {
    await page.goto(`/#${path}`);
    await expect(page.locator("main h1, main h2").first()).toBeVisible();
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      offenders: [...document.querySelectorAll("main *")]
        .filter(
          (el) => el.getBoundingClientRect().right > window.innerWidth + 1,
        )
        .slice(0, 8)
        .map((el) => ({
          tag: el.tagName,
          className: el.className,
          width: el.getBoundingClientRect().width,
        })),
    }));
    expect(
      layout.width,
      `${path}: ${JSON.stringify(layout.offenders)}`,
    ).toBeLessThanOrEqual(layout.viewport);
  }
  await page.goto("/#/workspace/contractor/profile");
  await page.screenshot({
    path: ".artifacts/ecosystem-profile-mobile.png",
    fullPage: true,
  });
  await page.goto("/#/workspace/toString");
  await expect(
    page.getByRole("heading", { name: "Esta página no está disponible" }),
  ).toBeVisible();
  await page.evaluate(() =>
    localStorage.setItem("servinexo.ecosystem.v1", "{broken json"),
  );
  await page.reload();
  await page.goto("/#/professionals");
  await expect(page.getByRole("status")).toHaveText("12 perfiles publicados");
  expect(errors).toEqual([]);
});
