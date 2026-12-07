import { useEffect, useState } from "react";
import type { AdminAd, CoverageZip } from "@/domain/admin-operations";
import { apiRequest } from "./http";

export function useMarketplaceOperations(location = "", placement = "marketplace") {
  const key = new URLSearchParams({ location, placement }).toString();
  const [data, setData] = useState<{
    ads: Pick<AdminAd, "id" | "title" | "professionalId">[];
    zips: CoverageZip[];
    popularServiceIds?: string[];
    key?: string;
  }>({ ads: [], zips: [] });
  useEffect(() => {
    let active = true;
    void apiRequest<typeof data>("/api/public/marketplace?" + key)
      .then((result) => {
        if (active) setData({ ...result, key });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [key]);
  return data.key === key ? data : { ...data, ads: [] };
}
