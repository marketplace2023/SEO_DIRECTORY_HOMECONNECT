import { useEffect, useState } from "react";
import type { AdminAd, CoverageZip } from "@/domain/admin-operations";
import { apiRequest } from "./http";

export function useMarketplaceOperations(location = "", placement = "marketplace", enabled = true) {
  const key = new URLSearchParams({ location, placement }).toString();
  const [data, setData] = useState<{
    ads: Pick<AdminAd, "id" | "title" | "professionalId" | "offer">[];
    zips: CoverageZip[];
    reviewCounts?: Record<string, number>;
    popularServiceIds?: string[];
    key?: string;
  }>({ ads: [], zips: [] });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void apiRequest<typeof data>("/api/public/marketplace?" + key)
      .then((result) => {
        if (active) setData({ ...result, key });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [key, enabled]);
  return data.key === key ? data : { ...data, ads: [] };
}
