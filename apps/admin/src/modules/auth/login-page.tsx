import type { AccountLanguageProps } from "@/auth/account-language";
import { AuthForm } from "@/auth/auth-form";
export function LoginPage(props: AccountLanguageProps) {
  return (
    <AuthForm
      {...props}
      application="admin"
      mode="login"
      title={{
        es: "Todo el control, en un solo panel.",
        en: "Manage Home Connect in one place.",
      }}
      description={{
        es: "Accede a las herramientas de operación para revisar profesionales y mantener organizado el directorio.",
        en: "Review professional profiles and keep the directory organized.",
      }}
      benefits={[
        {
          es: "Revisión de fichas y credenciales",
          en: "Profile and credential review",
        },
        {
          es: "Gestión de perfiles y catálogo",
          en: "Profile and catalog management",
        },
        {
          es: "Actividad y configuración de la plataforma",
          en: "Platform activity and settings",
        },
      ]}
    />
  );
}
