export type MarketingPoint = {
  date: string;
  views: number | null;
  calls: number | null;
  requests: number;
  website: number | null;
  contacts?: number;
};
export type MarketingPeriod = {
  days: number;
  start: string;
  end: string;
  points: MarketingPoint[];
  previous: MarketingPoint[];
};
export type GooglePerformance = Omit<MarketingPeriod, "points" | "previous"> & {
  points: MarketingPoint[];
  previous: MarketingPoint[];
  search: {
    month: string;
    terms: { keyword: string; impressions: number; threshold: boolean }[];
    partial: boolean;
  } | null;
};
export type GoogleProfileStatus = {
  configured: boolean;
  connected: boolean;
  selected: string;
  issue: "authorization" | "location" | "maps" | null;
  syncedAt: string | null;
  locations: {
    name: string;
    title: string;
    regularHours?: { periods?: unknown[] };
    serviceArea?: unknown;
    openInfo?: { status?: string };
    latlng?: { latitude: number; longitude: number };
    metadata?: {
      mapsUri?: string;
      newReviewUri?: string;
      hasVoiceOfMerchant?: boolean;
      hasPendingEdits?: boolean;
    };
  }[];
};
export const marketingRanges = [30, 90, 180, 365] as const;
export function utcDay(offset = 0, now = new Date()) {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + offset,
    ),
  )
    .toISOString()
    .slice(0, 10);
}

export function marketingPeriod(
  days: number,
  endOffset: number,
  now = new Date(),
) {
  const dates = Array.from({ length: days * 2 }, (_, index) =>
    utcDay(endOffset - (days * 2 - index - 1), now),
  );
  return { days, start: dates[days], end: dates.at(-1)!, dates };
}

export function metricTotal(
  points: MarketingPoint[],
  key: "views" | "calls" | "requests" | "website",
) {
  const values = points.flatMap((point) =>
    point[key] === null ? [] : [point[key]],
  );
  return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
}
