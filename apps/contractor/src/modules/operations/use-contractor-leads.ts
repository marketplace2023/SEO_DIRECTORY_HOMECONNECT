import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/http";
import type { ContractorLeads } from "@/domain/contractor-leads";

export function useContractorLeads(professionalId: string) {
  const endpoint =
    "/api/contractor/leads?" +
    new URLSearchParams({ professional: professionalId });
  const [data, setData] = useState<ContractorLeads>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setError("");
    apiRequest<ContractorLeads>(endpoint)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((cause: Error) => {
        if (active) setError(cause.message);
      });
    return () => {
      active = false;
    };
  }, [endpoint, retry]);
  return {
    data,
    setData,
    endpoint,
    error,
    refresh: () => setRetry((value) => value + 1),
  };
}
