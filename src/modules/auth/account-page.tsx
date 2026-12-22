import type { AccountLanguageProps } from "@/auth/account-language";
import { AuthForm } from "@/auth/auth-form";

export function AccountPage({
  mode,
  ...props
}: { mode: "login" | "register" } & AccountLanguageProps) {
  return (
    <AuthForm
      {...props}
      application="web"
      mode={mode}
      title={{
        es: "Tu espacio en Home Connect",
        en: "Your space on Home Connect",
      }}
      description={{
        es: "Gestiona tus proyectos como cliente u ofrece tus servicios como contratista.",
        en: "Manage your projects as a customer or offer your services as a contractor.",
      }}
      benefits={[
        {
          es: "Solicitudes y cotizaciones en un solo lugar",
          en: "Requests and quotes in one place",
        },
        {
          es: "Proyectos y conversaciones a mano",
          en: "Projects and conversations at your fingertips",
        },
      ]}
    />
  );
}
