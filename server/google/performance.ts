import {
  marketingPeriod,
  type GooglePerformance,
} from "../../src/domain/marketing";

const impressions = [
  "BUSINESS_IMPRESSIONS_DESKTOP_MAPS",
  "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH",
  "BUSINESS_IMPRESSIONS_MOBILE_MAPS",
  "BUSINESS_IMPRESSIONS_MOBILE_SEARCH",
];
const metrics = [...impressions, "CALL_CLICKS", "WEBSITE_CLICKS"];
type DateValue = {
  date?: { year: number; month: number; day: number };
  value?: string;
};
type DailyReport = {
  multiDailyMetricTimeSeries?: {
    dailyMetricTimeSeries?: {
      dailyMetric: string;
      timeSeries?: { datedValues?: DateValue[] };
    }[];
  }[];
};
type TermsReport = {
  searchKeywordsCounts?: {
    searchKeyword: string;
    insightsValue?: { value?: string; threshold?: string };
  }[];
  nextPageToken?: string;
};
const valueOf = (value: unknown) =>
  typeof value === "string" &&
  /^\d+$/.test(value) &&
  Number.isSafeInteger(Number(value))
    ? Number(value)
    : null;

export async function googlePerformance(
  location: string,
  days: number,
  headers: HeadersInit,
  fetchGoogle: (url: string, init?: RequestInit) => Promise<any>,
): Promise<GooglePerformance> {
  const now = new Date();
  const { dates, ...period } = marketingPeriod(days, -3, now);
  const base =
    "https://businessprofileperformance.googleapis.com/v1/" + location;
  const query = new URLSearchParams(
    metrics.map((metric) => ["dailyMetrics", metric]),
  );
  for (const [key, date] of [
    ["start_date", dates[Math.max(0, dates.length - 180)]],
    ["end_date", period.end],
  ]) {
    const [year, month, day] = date.split("-").map(Number);
    for (const [part, value] of Object.entries({ year, month, day }))
      query.set(`dailyRange.${key}.${part}`, String(value));
  }
  const lastMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1),
  );
  const monthQuery = new URLSearchParams({ pageSize: "100" });
  for (const key of ["start_month", "end_month"]) {
    monthQuery.set(
      `monthlyRange.${key}.year`,
      String(lastMonth.getUTCFullYear()),
    );
    monthQuery.set(
      `monthlyRange.${key}.month`,
      String(lastMonth.getUTCMonth() + 1),
    );
  }
  const [daily, terms]: [DailyReport, TermsReport | null] = await Promise.all([
    fetchGoogle(base + ":fetchMultiDailyMetricsTimeSeries?" + query, {
      headers,
    }),
    fetchGoogle(base + "/searchkeywords/impressions/monthly?" + monthQuery, {
      headers,
    }).catch(() => null),
  ]);
  const byMetric = new Map<string, Map<string, number>>();
  for (const group of daily.multiDailyMetricTimeSeries ?? []) {
    for (const series of group.dailyMetricTimeSeries ?? []) {
      if (!metrics.includes(series.dailyMetric)) continue;
      const map = byMetric.get(series.dailyMetric) ?? new Map<string, number>();
      for (const entry of series.timeSeries?.datedValues ?? []) {
        if (!entry.date) continue;
        const { year, month, day } = entry.date;
        const key = [
          year,
          String(month).padStart(2, "0"),
          String(day).padStart(2, "0"),
        ].join("-");
        const value = entry.value === undefined ? 0 : valueOf(entry.value);
        if (value !== null) map.set(key, (map.get(key) ?? 0) + value);
      }
      byMetric.set(series.dailyMetric, map);
    }
  }
  const points = dates.map((date) => {
    const values = impressions.flatMap((metric) => {
      const value = byMetric.get(metric)?.get(date);
      return value === undefined ? [] : [value];
    });
    return {
      date,
      views: values.length
        ? values.reduce((sum, count) => sum + count, 0)
        : null,
      calls: byMetric.get("CALL_CLICKS")?.get(date) ?? null,
      requests: 0,
      website: byMetric.get("WEBSITE_CLICKS")?.get(date) ?? null,
    };
  });
  return {
    ...period,
    points: points.slice(days),
    previous: points.slice(0, days),
    search: terms && {
      month: lastMonth.toISOString().slice(0, 7),
      partial: Boolean(terms.nextPageToken),
      terms: (terms.searchKeywordsCounts ?? []).flatMap((item) => {
        const value = valueOf(item.insightsValue?.value);
        const threshold = valueOf(item.insightsValue?.threshold);
        const keyword = item.searchKeyword;
        return typeof keyword === "string" &&
          keyword.trim() &&
          (value !== null || threshold !== null)
          ? [
              {
                keyword,
                impressions: value ?? threshold!,
                threshold: value === null,
              },
            ]
          : [];
      }),
    },
  };
}
