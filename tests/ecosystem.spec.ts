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
  const photo = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr9sAAAAASUVORK5CYII=",
    "base64",
  );
  await dialog.getByLabel("Añade hasta dos imágenes del proyecto").setInputFiles([
    { name: "pasillo.png", mimeType: "image/png", buffer: photo },
    { name: "pared.png", mimeType: "image/png", buffer: photo },
  ]);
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
  const gallery = page.getByRole("list", { name: "Imágenes adjuntas" });
  const first = gallery.getByRole("img", { name: "pasillo.png" });
  const second = gallery.getByRole("img", { name: "pared.png" });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(first).toBeVisible();
    await expect(second).toBeVisible();
    const left = (await first.boundingBox())!;
    const right = (await second.boundingBox())!;
    expect(left.y).toBeCloseTo(right.y);
    expect(left.x + left.width).toBeLessThan(right.x);
    expect(right.x + right.width).toBeLessThanOrEqual(width);
    expect(left.height).toBeLessThanOrEqual(80);
  }
  const download = page.waitForEvent("download");
  await gallery.getByRole("button", { name: "Descargar archivo pasillo.png" }).click();
  expect((await download).suggestedFilename()).toBe("pasillo.png");
});

test("una solicitud rechazada desaparece del listado y el reintento evita duplicados si se pierde la respuesta", async ({ page }) => {
  await page.goto("/#/workspace/owner/requests?new=1");
  const dialog = page.getByRole("dialog", { name: "Solicitar nuevo servicio" });
  const title = "Prueba de guardado y reintento de solicitud";
  const row = page.locator(".eco-records").getByRole("button", { name: new RegExp(title) });
  const commands: string[] = [];
  await page.route("**/api/demo/commands?*", async (route) => {
    const command = route.request().postDataJSON();
    if (command.type !== "request") return route.continue();
    commands.push(command.id);
    if (commands.length === 1) {
      await route.fulfill({ status: 409, json: { error: "Servicio fuera de cobertura." } });
    } else if (commands.length === 2) {
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.abort();
    } else {
      await route.continue();
    }
  });
  await dialog.getByLabel("Título del proyecto").fill(title);
  await dialog.getByLabel("Ciudad y país").fill("Lilburn, Estados Unidos");
  await dialog.getByLabel("Descripción del proyecto").fill("Revisar el espacio y preparar una propuesta.");
  const submit = dialog.getByRole("button", { name: "Enviar solicitud" });
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("Servicio fuera de cobertura.");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(0);
  await page.locator("#owner-new-request").click();
  await expect(dialog.getByLabel("Título del proyecto")).toHaveValue(title);
  await submit.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(row).toHaveCount(1);
  expect(commands).toHaveLength(3);
  expect(new Set(commands).size).toBe(1);
  await page.reload();
  await expect(row).toHaveCount(1);
});

test("catálogo normalizado, servicio y enlace compartible con filtros", async ({
  page,
}) => {
  await page.goto("/#/catalog");
  await expect(page.locator("[data-catalog-category-tile]")).toHaveCount(48);
  await page
    .locator('[data-catalog-category-tile="painting"]')
    .getByRole("button", { name: "Pintura", exact: true })
    .click();
  await expect(page).toHaveURL(/category=painting/);
  await expect(page.locator("[data-catalog-areas] .category-tile")).toHaveCount(5);
  await page.getByRole("link", { name: /Pintura de interiores/ }).click();
  await expect(page).toHaveURL(/services\/painting-1/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Pintura de interiores",
  );
  await page.goto("/#/professionals?category=plumbing&city=Lawrenceville&region=Georgia");
  await expect(page.getByRole("status")).toHaveText("1 perfiles publicados");
  await page.reload();
  await expect(
    page.getByRole("combobox", { name: "Categoría", exact: true }),
  ).toHaveValue("plumbing");
  await expect(
    page.getByRole("combobox", { name: "¿Dónde?", exact: true }),
  ).toHaveValue("Lawrenceville");
  await expect(page.getByRole("status")).toHaveText("1 perfiles publicados");
});

test("solicitud → comparación de propuestas → proyecto → avances, con persistencia", async ({
  page,
  request,
  demoSession,
}) => {
  const session = "?session=" + demoSession;
  const login = await request.post("http://127.0.0.1:5197/api/auth/login" + session, {
    data: { application: "admin", email: "admin@example.test", password: "Servinexo2026!" },
  });
  await expect(login).toBeOK();
  const settings = await request.post("http://127.0.0.1:5197/api/admin/operations" + session, {
    headers: { Authorization: "Bearer " + (await login.json()).token },
    data: { action: "platform-settings", vipMinutes: 0 },
  });
  await expect(settings).toBeOK();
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
  await page.getByRole("link", { name: /Renovar cocina familiar/ }).click();
  await page.getByRole("button", { name: "Avances", exact: true }).click();
  await page.getByLabel("Avance acumulado (%)").fill("100");
  await page.getByLabel("Costo del período (USD)").fill("0");
  await page.getByLabel("Descripción del avance").fill("Obra completada.");
  await page.getByRole("button", { name: "Registrar avance" }).click();
  await expect(page.getByText("Cambios guardados.")).toBeVisible();
  await expect(page.locator(".cp-gauge")).toContainText("100%");
  await page.goto(`/#/workspace/owner/projects/${projectId}`);
  await expect(page.getByText("100%", { exact: true })).toBeVisible();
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
  await section(page, "Verificación documental").click();
  await page
    .getByRole("row")
    .filter({ hasText: "DEMO-ID-CORREGIDO" })
    .getByRole("button", { name: "Ver detalle de Identidad comercial" })
    .click();
  await page.getByRole("button", { name: "Aprobar en demo", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Documento aprobado." })).toBeVisible();
  const approved = await openCredential();
  await expect(approved.getByText("Verificado · demo", { exact: true })).toBeVisible();
  await page.goto("/#/professionals/gwinnett");
  await expect(page.getByText("Aún no hay credenciales verificadas para mostrar.", { exact: true })).toBeVisible();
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
    page.getByRole("columnheader", { name: /Retirar de favoritos: Construcciones Ruiz/ }),
  ).toBeVisible();
  await page.goto("/#/workspace/owner/messages?professional=ruiz");
  await page
    .getByRole("textbox", { name: "Mensaje", exact: true })
    .fill("¿Incluye visita previa?");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  const history = page.getByRole("log", { name: "Historial de mensajes" });
  await expect(history.getByText("¿Incluye visita previa?", { exact: true })).toBeVisible();
  await role(page, "contractor");
  await section(page, "Mensajes").click();
  await page.getByRole("complementary", { name: "Contactos" })
    .getByRole("button", { name: /^Carolina Mendoza/ }).click();
  await expect(
    history.getByText("¿Incluye visita previa?", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Mensaje", exact: true })
    .fill("Sí, coordinamos una visita antes de empezar.");
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(history.getByText("Sí, coordinamos una visita antes de empezar.", { exact: true })).toBeVisible();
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
    history.getByText("Sí, coordinamos una visita antes de empezar.", {
      exact: true,
    }),
  ).toBeVisible();
  await role(page, "admin");
  await section(page, "Contratistas").click();
  await page
    .getByRole("row")
    .filter({ hasText: "Construcciones Ruiz" })
    .getByRole("button", { name: "Ver detalle de Construcciones Ruiz", exact: true })
    .click();
  await page.getByRole("button", { name: "Retirar publicación", exact: true }).click();
  await expect(page.getByRole("button", { name: "Publicar ficha", exact: true })).toBeVisible();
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
  await page.goto("/#/workspace/admin/seed");
  await page.getByRole("button", { name: "Restablecer demostración" }).click();
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await role(page, "business");
  await section(page, "Equipo").click();
  await expect(page.getByRole("heading", { name: "Marta Demo" })).toBeVisible();
  await page.goto("/#/workspace/admin/seed");
  await page.getByRole("button", { name: "Restablecer demostración" }).click();
  await page
    .getByRole("button", { name: "Confirmar restablecimiento" })
    .click();
  await expect(page.getByRole("status")).toHaveText(
    "Demostración restablecida.",
  );
  await role(page, "business");
  await section(page, "Equipo").click();
  await expect(page.getByRole("heading", { name: "Marta Demo" })).toHaveCount(0);
  await page.goto("/#/workspace/supplier/inventory");
  await expect(page.getByRole("row").filter({ hasText: "Sellador de demostración" })).toHaveCount(0);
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
  await expect(page.getByRole("status")).toHaveText("10 perfiles publicados");
  expect(errors).toEqual([]);
});
