import { useEffect, type ReactNode } from "react";
import { useAuth } from "./auth-provider";
import type { AccountRole } from "./types";
import { VerificationNotice } from "./email-pages";
import type { Language } from "@/domain/types";
export function RequireAccount({
  role,
  children,
  language = "es",
}: {
  role: AccountRole;
  children: ReactNode;
  language?: Language;
}) {
  const { user, checking } = useAuth();
  const authorized =
    user?.role === role || (role === "admin" && user?.role === "seo");
  const requested = window.location.hash.slice(1) || "/";
  useEffect(() => {
    if (
      !checking &&
      !authorized &&
      !/^\/(login|register)(\?|$)/.test(requested) &&
      window.location.hash.slice(1) === requested
    ) {
      window.location.replace("#/login?next=" + encodeURIComponent(requested));
    }
  }, [checking, user, role, requested, authorized]);
  if (checking)
    return (
      <p className="account-loading" role="status">
        {language === "en" ? "Checking your session…" : "Comprobando sesión…"}
      </p>
    );
  if (!user || !authorized)
    return (
      <p className="account-loading" role="status">
        {language === "en" ? "Opening sign-in…" : "Abriendo inicio de sesión…"}
      </p>
    );
  if (!user.emailVerified && window.location.hash.startsWith("#/quote"))
    return <VerificationNotice language={language} />;
  return children;
}
