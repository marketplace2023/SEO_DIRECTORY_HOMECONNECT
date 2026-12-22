import { EmailPage } from "@/auth/email-pages";
import { useEffect, useState } from "react";
import type { Language } from "@/domain/types";
import { AuthProvider } from "@/auth/auth-provider";
import { RequireAccount } from "@/auth/require-account";
import { StoreProvider } from "@/domain/store";
import { useRoute } from "@/lib/navigation";
import { usePortalLanguage } from "@/lib/portal-language";
import { LoadBoundary } from "@/components/load-boundary";
import { Missing } from "@/components/ecosystem/public-pages";
import { LoginPage } from "../modules/auth/login-page";
import { AdminLayout } from "../layouts/admin-layout";
export function AdminApp() {
  return (
    <AuthProvider application="admin">
      <StoreProvider initialRole="admin">
        <Application />
      </StoreProvider>
    </AuthProvider>
  );
}
function Application() {
  const route = useRoute();
  const [defaultLanguage, setDefaultLanguage] = useState<Language>("es");
  const [language, setLanguage] = usePortalLanguage(route.params, defaultLanguage);
  useEffect(() => {
    document.title = (language === "en" ? "HOME CONNECT · Administration" : "HOME CONNECT · Administración");
    document.documentElement.lang = language;
  }, [language]);
  if (
    ["/verify-email", "/forgot-password", "/reset-password"].includes(
      route.path,
    )
  )
    return (
      <EmailPage language={language} onLanguage={setLanguage}
        mode={route.path.slice(1) as "verify-email"}
        application="admin"
      />
    );
  return (
    <LoadBoundary key={route.path} language={language}>
      {route.path === "/login" || route.path === "/" ? (
        <LoginPage language={language} onLanguage={setLanguage} />
      ) : route.path === "/register" ? (
        <Missing language={language} />
      ) : (
        <RequireAccount role="admin" language={language}>
          <AdminLayout
            route={route}
            language={language}
            onLanguage={setLanguage}
            onDefaultLanguage={setDefaultLanguage}
          />
        </RequireAccount>
      )}
    </LoadBoundary>
  );
}
