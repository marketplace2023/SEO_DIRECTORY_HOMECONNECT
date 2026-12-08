import { expect, origins, test } from "./fixtures";

test("El marketplace y los tres paneles aplican el azul marino y naranja del logotipo", async ({
  page,
}) => {
  const blue = /rgb\(11,\s*46,\s*91\)/;
  const orange = /rgb\(245,\s*130,\s*32\)/;

  await page.goto(origins.web + "/#/professionals");
  await expect(page.locator(".directory-search .search-submit")).toHaveCSS(
    "background-color",
    orange,
  );
  await expect(page.locator(".directory-search .search-submit")).toHaveCSS(
    "color",
    blue,
  );
  await expect(page.locator(".directory-search .search-bar")).toHaveCSS(
    "border-top-color",
    "rgb(116, 131, 152)",
  );
  await expect(page.locator(".site-header .brand-wordmark")).toHaveCSS(
    "color",
    blue,
  );
  await expect(page.locator(".site-header .brand-symbol")).toHaveCSS(
    "background-image",
    /home-connect-symbol\.png/,
  );
  await expect(page.locator("footer .brand-full")).toHaveAttribute(
    "src",
    "/images/brand/home-connect.png",
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    "content",
    "#0b2e5b",
  );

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
