import { expect, origins, test } from "./fixtures";

test("Los tres paneles aplican el azul y el naranja del logotipo", async ({
  page,
}) => {
  const blue = /rgb\(38,\s*106,\s*156\)/;
  const orange = /rgb\(248,\s*112,\s*3\)/;

  await page.goto(origins.web + "/#/workspace/owner/overview");
  const ownerMenu = page.locator('.owner-menu [aria-current="page"]');
  await expect(ownerMenu).toHaveCSS("background-image", blue);
  await expect(ownerMenu).toHaveCSS("box-shadow", orange);

  await page.goto(origins.contractor + "/#/workspace/contractor/overview");
  const contractorMenu = page.locator(
    '.dashboard-sidebar [aria-current="page"]',
  );
  await expect(contractorMenu).toHaveCSS("background-image", blue);
  await expect(
    page.locator(".contractor-overview-title .eco-page-title"),
  ).toHaveCSS("background-image", blue);
  await expect(page.locator(".portal-header")).toHaveCSS("box-shadow", orange);

  await page.goto(origins.admin + "/#/workspace/admin/overview");
  const adminHeader = page.locator(".portal-header");
  const adminMenu = page.locator('.dashboard-sidebar [aria-current="page"]');
  await expect(adminHeader).toHaveCSS("background-image", blue);
  await expect(adminHeader).toHaveCSS("box-shadow", orange);
  await expect(adminMenu).toHaveCSS("background-image", blue);
  await expect(page.locator(".exec-heading")).toHaveCSS(
    "background-image",
    blue,
  );
});
