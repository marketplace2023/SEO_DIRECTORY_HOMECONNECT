import { expect, origins, test } from "./fixtures";

test("El marketplace y los tres paneles aplican el azul corporativo", async ({
  page,
}) => {
  const blue = /rgb\(46,\s*83,\s*120\)/;
  const corporate = /rgb\(92,\s*140,\s*189\)/;
  const orange = /rgb\(245,\s*130,\s*32\)/;
  const actionOrange = "rgb(194, 83, 0)";
  const onOrange = "rgb(255, 255, 255)";

  await page.goto(origins.web + "/#/professionals");
  await expect(page.locator(".header-search .search-submit")).toHaveCSS(
    "background-color",
    actionOrange,
  );
  await expect(page.locator(".header-search .search-submit")).toHaveCSS(
    "color",
    onOrange,
  );
  await expect(page.locator(".directory-quote .directory-orange")).toHaveCSS("color", onOrange);
  await expect(page.locator(".header-search .search-bar")).toHaveCSS(
    "border-top-color",
    corporate,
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
    "#5c8cbd",
  );

  await page.goto(origins.web + "/#/");
  const registration = page.getByRole("link", { name: "Registra tu negocio gratis" });
  await expect(registration).toHaveCSS("background-color", actionOrange);
  await expect(registration).toHaveCSS("color", onOrange);
  await expect(registration.locator("svg").first()).toHaveCSS("color", onOrange);
  await expect(page.locator(".home-audiences a:first-child .home-audience-arrow")).toHaveCSS("color", onOrange);
  await expect(page.locator(".home-quote-action")).toHaveCSS("color", onOrange);
  await registration.hover();
  await expect(registration).toHaveCSS("background-color", "rgb(163, 63, 0)");
  await expect(registration).toHaveCSS("color", onOrange);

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
  await expect(page.locator(".portal-header")).toHaveCSS("box-shadow", corporate);

  await page.goto(origins.admin + "/#/workspace/admin/overview");
  const adminHeader = page.locator(".portal-header");
  const adminMenu = page.locator('.dashboard-sidebar [aria-current="page"]');
  await expect(adminHeader).toHaveCSS("background-image", blue);
  await expect(adminHeader).toHaveCSS("box-shadow", corporate);
  await expect(adminMenu).toHaveCSS("background-image", blue);
  await expect(page.locator(".exec-heading")).toHaveCSS(
    "background-image",
    blue,
  );
});
