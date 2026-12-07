import { EmailPage } from "@/auth/email-pages";
import { useEffect, useState } from "react";
import { AuthProvider, useAuth } from "@/auth/auth-provider";
import { RequireAccount } from "@/auth/require-account";
import { StoreProvider } from "@/domain/store";
import { navigate, useRoute } from "@/lib/navigation";
import { allows } from "@/domain/contractor-team";
import type { Language } from "@/domain/types";
import { LoadBoundary } from "@/components/load-boundary";
import { LoginPage } from "../modules/auth/login-page";
import { RegisterPage } from "../modules/auth/register-page";
import { ContractorLayout } from "../layouts/contractor-layout";
export function ContractorApp() {
  return (
    <AuthProvider application="contractor">
      <ContractorStore />
    </AuthProvider>
  );
}
function ContractorStore() {
  const { user } = useAuth();
  return <StoreProvider key={user?.id ?? ""} initialRole="contractor"><Application /></StoreProvider>;
}
function Application() {
  const { user } = useAuth();
  const route = useRoute(),
    [language, setLanguage] = useState<Language>(user?.contractorPreferences?.language ?? "es");
  const savedLanguage = user?.contractorPreferences?.language;
  const start = user?.contractorPreferences?.startPage;
  useEffect(() => {
    if (savedLanguage) setLanguage(savedLanguage);
  }, [savedLanguage]);
  useEffect(() => {
    if (route.path === "/workspace/contractor" && start && start !== "overview" && allows(user, start))
      navigate("/workspace/contractor/" + start);
  }, [route.path, start, user]);
  useEffect(() => {
    document.title = "HOME CONNECT · Contratistas";
    document.documentElement.lang = language;
  }, [language]);
  if (
    ["/verify-email", "/forgot-password", "/reset-password"].includes(
      route.path,
    )
  )
    return (
      <EmailPage
        mode={route.path.slice(1) as "verify-email"}
        application="contractor"
      />
    );
  return (
    <LoadBoundary key={route.path} language={language}>
      {route.path === "/register" ? (
        <RegisterPage />
      ) : route.path === "/login" || route.path === "/" ? (
        <LoginPage />
      ) : (
        <RequireAccount role="contractor">
          <ContractorLayout
            route={route}
            language={language}
            onLanguage={setLanguage}
          />
        </RequireAccount>
      )}
    </LoadBoundary>
  );
}
