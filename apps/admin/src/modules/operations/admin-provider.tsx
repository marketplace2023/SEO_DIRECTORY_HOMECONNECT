import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { apiRequest } from "@/lib/http";
import type { AdminSnapshot } from "@/domain/admin-operations";
export const operationsEndpoint = "/api/admin/operations";
function useOperations() {
  const [data, setData] = useState<AdminSnapshot>();
  const [error, setError] = useState("");
  async function refresh() {
    try {
      const snapshot = await apiRequest<AdminSnapshot>(operationsEndpoint);
      setData(snapshot);
      setError("");
    } catch (cause) {
      setError((cause as Error).message);
    }
  }
  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 45_000);
    return () => clearInterval(interval);
  }, []);
  return {
    data,
    error,
    refresh,
    async mutate(body: Record<string, unknown>) {
      const result = await apiRequest<{ delivery?: string; link?: string }>(
        operationsEndpoint,
        body,
      );
      await refresh();
      return result;
    },
    changeSecurity(security: AdminSnapshot["security"]) {
      setData((current) => current && { ...current, security });
    },
  };
}
const Context = createContext<ReturnType<typeof useOperations> | null>(null);
export function AdminOperationsProvider({ children }: { children: ReactNode }) {
  return (
    <Context.Provider value={useOperations()}>{children}</Context.Provider>
  );
}
export function useAdminOperations() {
  const context = useContext(Context);
  if (!context)
    throw Error("No se cargaron las operaciones de administración.");
  return context;
}
