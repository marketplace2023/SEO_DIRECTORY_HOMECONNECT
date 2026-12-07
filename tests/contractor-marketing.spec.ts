import { randomUUID } from "node:crypto";
import { googlePerformance } from "../server/google/performance";
import { marketingPeriod } from "../src/domain/marketing";
import { test, expect, origins } from "./fixtures";

test("Marketing muestra actividad de Home Connect, cambia el período y conserva el acceso al Centro SEO", async ({
  page,
  request,
  demoSession,
}) => {
  const base = "http://127.0.0.1:5197";
  const event = await request.post(
    base + "/api/local-seo/event?session=" + demoSession,
    {
      data: { id: randomUUID(), professionalId: "ruiz", kind: "profile_view" },
    },
  );
  expect(event.ok(), await event.text()).toBeTruthy();
  const login = await request.post(
    base + "/api/auth/login?session=" + demoSession,
    {
      data: {
        application: "contractor",
        email: "ruiz@example.test",
        password: "Servinexo2026!",
      },
    },
  );
  const { token } = await login.json();
  const other = await request.get(
    base +
      "/api/local-seo/analytics?" +
      new URLSearchParams({
        session: demoSession,
        professional: "habita",
        days: "30",
      }),
    { headers: { Authorization: "Bearer " + token } },
  );
  expect(other.status()).toBe(403);
  await page.goto(origins.contractor + "/#/workspace/contractor/local-seo");
  await expect(
    page.getByRole("heading", { name: "Marketing / SEO local", exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".mk-metrics > div").first().locator("strong"),
  ).toHaveText("1");
  await expect(
    page.getByRole("slider", { name: "Explorar días" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "3 meses", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "3 meses", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("slider", { name: "Explorar intervalos" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Google", exact: true }).click();
  await expect(
    page.getByText(
      "Vincula una ficha autorizada para ver el rendimiento en Google.",
    ),
  ).toBeVisible();
  await expect(
    page.getByText("Configuración pendiente", { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Centro SEO", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Mi SEO local" }),
  ).toBeVisible();
});

test("El adaptador de Google conserva días sin datos y los umbrales de búsqueda", async () => {
  const { end } = marketingPeriod(365, -3);
  const [year, month, day] = end.split("-").map(Number);
  const responses: URL[] = [];
  const result = await googlePerformance(
    "locations/123",
    365,
    {},
    async (value) => {
      const url = new URL(value);
      responses.push(url);
      if (url.pathname.includes("searchkeywords"))
        return {
          searchKeywordsCounts: [
            { searchKeyword: "remodelación", insightsValue: { value: "30" } },
            { searchKeyword: "pisos", insightsValue: { threshold: "15" } },
          ],
        };
      return {
        multiDailyMetricTimeSeries: [
          {
            dailyMetricTimeSeries: [
              {
                dailyMetric: "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
                timeSeries: {
                  datedValues: [{ date: { year, month, day }, value: "23" }],
                },
              },
              {
                dailyMetric: "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
                timeSeries: {
                  datedValues: [{ date: { year, month, day }, value: "10" }],
                },
              },
              {
                dailyMetric: "CALL_CLICKS",
                timeSeries: { datedValues: [{ date: { year, month, day } }] },
              },
            ],
          },
        ],
      };
    },
  );
  expect(responses[0].searchParams.getAll("dailyMetrics")).toContain(
    "CALL_CLICKS",
  );
  expect(responses[0].searchParams.get("dailyRange.end_date.year")).toBe(
    String(year),
  );
  expect(result.points).toHaveLength(365);
  expect(result.points[0]).toMatchObject({ views: null, calls: null });
  expect(result.points.at(-1)).toMatchObject({
    date: end,
    views: 33,
    calls: 0,
    website: null,
  });
  expect(result.search?.terms[1]).toEqual({
    keyword: "pisos",
    impressions: 15,
    threshold: true,
  });
});

test("Marketing presenta métricas, términos y enlace de una ficha vinculada", async ({
  page,
}) => {
  const { dates, ...period } = marketingPeriod(30, -3);
  const location = "locations/123";
  const headers = {
    "Access-Control-Allow-Origin": origins.contractor,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Credentials": "true",
  };
  await page.route("**/api/google/status?*", (route) =>
    route.fulfill({
      headers,
      json: {
        connected: true,
        configured: true,
        selected: location,
        syncedAt: new Date().toISOString(),
        issue: null,
        locations: [
          {
            name: location,
            title: "Ruiz en Google",
            openInfo: { status: "OPEN" },
            metadata: {
              mapsUri: "https://www.google.com/maps?cid=123",
              hasVoiceOfMerchant: true,
            },
          },
        ],
      },
    }),
  );
  await page.route("**/api/google/performance?*", (route) => {
    const points = dates.map((date, index) => ({
      date,
      views: index < 30 ? 2 : 4,
      calls: 1,
      website: 0,
      requests: 0,
    }));
    return route.fulfill({
      headers,
      json: {
        ...period,
        points: points.slice(30),
        previous: points.slice(0, 30),
        search: {
          month: "2026-10",
          partial: false,
          terms: [
            { keyword: "reparar cocina", impressions: 10, threshold: true },
          ],
        },
      },
    });
  });
  await page.goto(origins.contractor + "/#/workspace/contractor/local-seo");
  await expect(
    page.locator(".mk-metrics > div").first().locator("strong"),
  ).toHaveText("120");
  await expect(
    page.getByText("+100% vs. período anterior", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("row", { name: /reparar cocina.*< 10/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Ver en Google", exact: true }),
  ).toHaveAttribute("href", "https://www.google.com/maps?cid=123");
});
