import { EmailPage } from "@/auth/email-pages";
import { useEffect } from "react";
import { AuthProvider, useAuth } from "@/auth/auth-provider";
import { RequireAccount } from "@/auth/require-account";
import { StoreProvider } from "@/domain/store";
import { navigate, useRoute } from "@/lib/navigation";
import { allows } from "@/domain/contractor-team";
import { usePortalLanguage } from "@/lib/portal-language";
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
  const route = useRoute();
  const [language, setLanguage] = usePortalLanguage(route.params, user?.contractorPreferences?.language);
  const start = user?.contractorPreferences?.startPage;
  useEffect(() => {
    if (route.path === "/workspace/contractor" && start && start !== "overview" && allows(user, start))
      navigate("/workspace/contractor/" + start);
  }, [route.path, start, user]);
  useEffect(() => {
    document.title = (language === "en" ? "HOME CONNECT · Contractors" : "HOME CONNECT · Contratistas");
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
        application="contractor"
      />
    );
  return (
    <LoadBoundary key={route.path} language={language}>
      {route.path === "/register" ? (
        <RegisterPage language={language} onLanguage={setLanguage} />
      ) : route.path === "/login" || route.path === "/" ? (
        <LoginPage language={language} onLanguage={setLanguage} />
      ) : (
        <RequireAccount role="contractor" language={language}>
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
