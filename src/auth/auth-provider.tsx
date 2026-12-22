import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  authKey,
  authRequest,
  loadAccount,
  loginAccount,
  readToken,
  registerAccount,
  redeemContractorHandoff,
  saveToken,
} from "./auth-client";
import type { AuthResult, AuthSession, AuthUser, RegisterInput } from "./types";
import { portalHref } from "@/lib/portals";
type Auth = {
  application: "web" | "contractor" | "admin";
  user: AuthUser | null;
  checking: boolean;
  login: (email: string, password: string, code?: string, next?: string) => Promise<void>;
  register: (input: Omit<RegisterInput, "role">, role?: RegisterInput["role"], next?: string) => Promise<void>;
  completeHandoff: (handoff: string) => Promise<void>;
  openPortal: (target: "contractor" | "web", next?: string) => Promise<void>;
  logout: () => Promise<void>;
  closeAccount: (password: string, code?: string) => Promise<void>;
  refresh: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);

function transferParams(handoff: string) {
  const params = new URLSearchParams({ handoff });
  params.set("session", localStorage.getItem("servinexo.demo-session") || "default");
  return params;
}

function handoffNamespace(params: URLSearchParams) {
  const value = params.get("session");
  return value && /^[\w-]{1,80}$/.test(value) ? value : undefined;
}
export function AuthProvider({
  application,
  children,
}: {
  application: "web" | "contractor" | "admin";
  children: ReactNode;
}) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);
  const webTransfer = useRef<{ code: string; session: Promise<AuthSession> } | null>(null);
  useEffect(() => {
    let active = true;
    let retry: number | undefined;
    async function restore(background = false) {
      window.clearTimeout(retry);
      retry = undefined;
      const token = readToken();
      if (!token) {
        setUser(null);
        setChecking(false);
        return;
      }
      if (!background) setChecking(true);
      try {
        const { user } = await loadAccount();
        if (
          user.role !== (application === "web" ? "owner" : application) &&
          !(application === "web" && user.role === "contractor") &&
          !(application === "admin" && user.role === "seo")
        )
          throw Object.assign(Error("Wrong application"), { status: 403 });
        if (active && token === readToken()) setUser(user);
      } catch (error) {
        if (!active || token !== readToken()) return;
        const { status } = error as { status?: number };
        if (status === 401 || status === 403) {
          saveToken("");
          setUser(null);
        } else {
          retry = window.setTimeout(() => void restore(true), 3000);
        }
      } finally {
        if (active && (!readToken() || token === readToken())) setChecking(false);
      }
    }
    const [path, query] = window.location.hash.slice(1).split("?");
    if (application === "web" && path === "/session") {
      const params = new URLSearchParams(query);
      const code = params.get("handoff");
      const namespace = handoffNamespace(params);
      if (!code) {
        window.location.replace("#/login?transfer=failed");
        void restore();
      } else {
        if (webTransfer.current?.code !== code)
          webTransfer.current = { code, session: redeemContractorHandoff(code, "web", namespace) };
        void webTransfer.current.session
        .then((session) => {
          if (!active) return;
          if (namespace) localStorage.setItem("servinexo.demo-session", namespace);
          saveToken(session.token);
          setUser(session.user);
          window.location.replace("#/");
        })
        .catch(() => {
          if (!active) return;
          window.location.replace("#/login?transfer=failed");
          void restore();
        })
        .finally(() => { if (active) setChecking(false); });
      }
    } else if (readToken()) void restore();
    else setChecking(false);
    const onStorage = (event: StorageEvent) => {
      if (event.key === authKey()) void restore();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.clearTimeout(retry);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const accountId = user?.id;
  const refreshInterval = user?.team || user?.platformAccess ? 10000 : 30000;
  useEffect(() => {
    if (!accountId) return;
    let active = true;
    let pending = false;
    const refreshAccess = async () => {
      if (pending) return;
      pending = true;
      const token = readToken();
      try {
        const { user: current } = await loadAccount();
        if (active && token === readToken())
          setUser((previous) => previous?.id === accountId && JSON.stringify(previous) !== JSON.stringify(current) ? current : previous);
      } catch (error) {
        if (active && token === readToken() && (error as { status?: number }).status === 401) {
          saveToken("");
          setUser(null);
        }
      } finally {
        pending = false;
      }
    };
    const timer = window.setInterval(() => void refreshAccess(), refreshInterval);
    window.addEventListener("focus", refreshAccess);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refreshAccess);
    };
  }, [application, accountId, refreshInterval]);
  function accept(result: AuthResult, next = "") {
    if ("handoff" in result) {
      const params = transferParams(result.handoff);
      if (/^\/workspace\/contractor(?:[/?]|$)/.test(next)) params.set("next", next);
      window.location.replace(portalHref("contractor", "/login?" + params));
      return;
    }
    saveToken(result.token);
    setUser(result.user);
    setChecking(false);
    if (application === "web" && result.user.role === "owner" &&
      /^\/workspace\/contractor(?:[/?]|$)/.test(next))
      window.location.replace("#/workspace/owner");
  }
  return (
    <Context.Provider
      value={{
        application,
        user,
        checking,
        refresh: async () => {
          const token = readToken();
          try {
            const { user: current } = await loadAccount();
            if (token === readToken()) setUser(current);
          } catch (error) {
            if (token === readToken() && (error as { status?: number }).status === 401) {
              saveToken("");
              setUser(null);
            }
            throw error;
          }
        },
        login: async (email, password, code, next) => {
          accept(await loginAccount(email, password, application === "web" ? "public" : application, code), next);
        },
        register: async (input, role, next) => {
          if (application === "admin")
            throw Error(
              "Las cuentas administrativas requieren una invitación.",
            );
          accept(await registerAccount({
            ...input,
            role: application === "contractor" ? "contractor" : (role ?? "owner"),
          }, application === "web"), next);
        },
        completeHandoff: async (handoff) => {
          if (application !== "contractor") throw Error("El acceso corresponde al portal profesional.");
          const namespace = handoffNamespace(new URLSearchParams(window.location.hash.split("?")[1]));
          const session = await redeemContractorHandoff(handoff, "contractor", namespace);
          if (namespace) localStorage.setItem("servinexo.demo-session", namespace);
          accept(session);
        },
        openPortal: async (target, next) => {
          const { handoff } = await authRequest<{ handoff: string }>("portal-handoff", { target });
          const params = transferParams(handoff);
          if (target === "contractor" && next && /^\/workspace\/contractor(?:[/?]|$)/.test(next))
            params.set("next", next);
          window.location.assign(portalHref(target, (target === "web" ? "/session?" : "/login?") + params));
        },
        closeAccount: async (password, code) => {
          await authRequest("close", { password, code });
          saveToken("");
          setUser(null);
          window.location.replace("#/login?closed=1");
        },
        logout: async () => {
          try {
            await authRequest("logout", {});
          } catch {
            // Always close the local session if the demo service is offline.
          } finally {
            saveToken("");
            setUser(null);
          }
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useAuth() {
  const value = useContext(Context);
  if (!value) throw Error("AuthProvider is required");
  return value;
}
