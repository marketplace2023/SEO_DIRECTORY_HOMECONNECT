import { createHmac } from "node:crypto";
import { matchingStep } from "../server/auth/totp";
import { expect, origins, test } from "./fixtures";

const api = "http://127.0.0.1:5197";
const base = origins.contractor + "/#/workspace/contractor";

test("Configuración guarda datos de empresa y preferencias, protege datos privados y cambia la vista inicial", async ({
  page,
  request,
  demoSession,
}) => {
  await page.goto(base + "/account");
  await page
    .getByLabel("Nombre comercial", { exact: true })
    .fill("Construcciones Ruiz del Norte");
  await page
    .getByLabel("Razón social privada")
    .fill("Sociedad Privada Comercial");
  await page
    .getByLabel("Dirección fiscal privada")
    .fill("Dirección confidencial de prueba");
  await page
    .getByRole("combobox", { name: "Idioma del panel" })
    .selectOption("en");
  await page
    .getByRole("combobox", { name: "Zona horaria" })
    .selectOption("America/Caracas");
  await page
    .getByRole("combobox", { name: "Vista predeterminada" })
    .selectOption("agenda");
  await page
    .getByRole("combobox", { name: "Tema del panel" })
    .selectOption("dark");
  await page
    .getByRole("button", { name: "Notificaciones", exact: true })
    .click();
  await page.getByLabel("Mostrar notificaciones en el panel").uncheck();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".portal-contractor")).toHaveAttribute(
    "data-theme",
    "dark",
  );
  await expect(page.locator(".contractor-alert-menu")).toHaveCount(0);
  const exported = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export settings" }).click();
  expect((await exported).suggestedFilename()).toBe(
    "home-connect-configuracion.json",
  );

  const publicState = await (
    await request.post(api + "/api/demo/bootstrap?session=" + demoSession, {
      data: {},
    })
  ).json();
  const professional = publicState.professionals.find(
    (item: { id: string }) => item.id === "ruiz",
  );
  expect(professional.name).toBe("Construcciones Ruiz del Norte");
  expect(professional).not.toHaveProperty("company");
  await page.goto(base);
  await expect(page).toHaveURL(/contractor\/agenda/);
  await page.goto(base + "/account");
  await expect(page.getByLabel("Private legal name")).toHaveValue(
    "Sociedad Privada Comercial",
  );
  await page
    .getByLabel("Business name", { exact: true })
    .fill("Cambio sin guardar");
  await page.getByRole("button", { name: "Reset changes" }).click();
  await expect(page.getByLabel("Business name", { exact: true })).toHaveValue(
    "Construcciones Ruiz del Norte",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
});

test("Seguridad activa MFA y rechaza el reuso de códigos de recuperación", async ({
  page,
  request,
  demoSession,
}) => {
  const password = "Servinexo2026!";
  const url = (path: string) =>
    api + "/api/auth/" + path + "?session=" + demoSession;
  const login = (code?: string) =>
    request.post(url("login"), {
      data: {
        email: "ruiz@example.test",
        password,
        code,
        application: "contractor",
      },
    });
  const secondSession = (await (await login()).json()).token;
  await page.goto(base + "/account");
  await page.getByRole("button", { name: "Seguridad", exact: true }).click();
  await page.getByRole("button", { name: "Activar MFA" }).click();
  await page.getByLabel("Contraseña actual").fill(password);
  await page.getByRole("button", { name: "Generar clave" }).click();
  const secret = await page.locator(".settings-secret").innerText();
  // The RFC's 59-second SHA-1 vector, reduced to six digits for this portal.
  expect(
    matchingStep("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", "287082", -1, 59000),
  ).toBe(1);
  const bits = Array.from(secret, (digit) =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
      .indexOf(digit)
      .toString(2)
      .padStart(5, "0"),
  ).join("");
  const key = Buffer.from(
    bits.match(/.{8}/g)!.map((value) => parseInt(value, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const code = String(
    (mac.readUInt32BE(mac[mac.length - 1] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
  await page.getByLabel("Código de seis dígitos").fill(code);
  await page.getByRole("button", { name: "Confirmar activación" }).click();
  const codes = await page.locator(".settings-recovery code").allTextContents();
  expect(codes).toHaveLength(8);
  expect(
    (
      await request.get(url("me"), {
        headers: { Authorization: "Bearer " + secondSession },
      })
    ).status(),
  ).toBe(401);
  const required = await login();
  expect(required.status()).toBe(401);
  expect((await required.json()).secondFactor).toBe(true);
  expect((await login(code)).status()).toBe(401);
  await expect(await login(codes[0])).toBeOK();
  expect((await login(codes[0])).status()).toBe(401);
  await page.getByRole("button", { name: "Cambiar contraseña" }).click();
  await page.getByLabel("Contraseña actual").fill(password);
  await page
    .getByLabel("Nueva contraseña", { exact: true })
    .fill("CambioSeguro2026!");
  await page.getByLabel("Confirmar contraseña nueva").fill("CambioSeguro2026!");
  await page
    .getByLabel("Código de autenticación o recuperación")
    .fill(codes[1]);
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
  await expect(
    page.getByText(/Contraseña actualizada y otras sesiones cerradas/),
  ).toBeVisible();
  expect((await login(codes[2])).status()).toBe(401);
});
