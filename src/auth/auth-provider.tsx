import {
  createContext,
  useContext,
  useEffect,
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
  saveToken,
} from "./auth-client";
import type { AuthUser, RegisterInput } from "./types";
type Auth = {
  user: AuthUser | null;
  checking: boolean;
  login: (email: string, password: string, code?: string) => Promise<void>;
  register: (input: Omit<RegisterInput, "role">) => Promise<void>;
  logout: () => Promise<void>;
  closeAccount: (password: string, code?: string) => Promise<void>;
  refresh: () => Promise<void>;
};
const Context = createContext<Auth | null>(null);
export function AuthProvider({
  application,
  children,
}: {
  application: "web" | "contractor" | "admin";
  children: ReactNode;
}) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let active = true;
    async function restore() {
      setChecking(true);
      try {
        const { user } = await loadAccount();
        if (
          user.role !== (application === "web" ? "owner" : application) &&
          !(application === "admin" && user.role === "seo")
        )
          throw Error("Wrong application");
        if (active) setUser(user);
      } catch {
        if (active) {
          saveToken("");
          setUser(null);
        }
      } finally {
        if (active) setChecking(false);
      }
    }
    if (readToken()) void restore();
    else setChecking(false);
    const onStorage = (event: StorageEvent) => {
      if (event.key === authKey()) void restore();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const memberId = user?.team || user?.platformAccess ? user.id : undefined;
  useEffect(() => {
    if (!memberId) return;
    let active = true;
    let pending = false;
    const refreshAccess = async () => {
      if (pending) return;
      pending = true;
      try {
        const { user: current } = await loadAccount();
        if (active) setUser((previous) => previous?.id === memberId && JSON.stringify(previous) !== JSON.stringify(current) ? current : previous);
      } catch (error) {
        if (active && (error as { status?: number }).status === 401) {
          saveToken("");
          setUser(null);
        }
      } finally {
        pending = false;
      }
    };
    const timer = window.setInterval(() => void refreshAccess(), 10000);
    window.addEventListener("focus", refreshAccess);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", refreshAccess);
    };
  }, [application, memberId]);
  return (
    <Context.Provider
      value={{
        user,
        checking,
        refresh: async () => {
          const token = readToken();
          try {
            const { user: current } = await loadAccount();
            if (token === readToken()) setUser(current);
          } catch (error) {
            if ((user?.team || user?.platformAccess) && token === readToken() && (error as { status?: number }).status === 401) {
              saveToken("");
              setUser(null);
            }
            throw error;
          }
        },
        login: async (email, password, code) => {
          const session = await loginAccount(email, password, application, code);
          saveToken(session.token);
          setUser(session.user);
        },
        register: async (input) => {
          if (application === "admin")
            throw Error(
              "Las cuentas administrativas requieren una invitación.",
            );
          const session = await registerAccount({
            ...input,
            role: application === "contractor" ? "contractor" : "owner",
          });
          saveToken(session.token);
          setUser(session.user);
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
