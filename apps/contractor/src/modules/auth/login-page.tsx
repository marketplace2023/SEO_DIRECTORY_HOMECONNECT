import type { AccountLanguageProps } from "@/auth/account-language";
import { AuthForm } from "@/auth/auth-form";
export function LoginPage(props: AccountLanguageProps) {
  return (
    <AuthForm
      {...props}
      application="contractor"
      mode="login"
      title={{
        es: "Tu oficio merece más oportunidades.",
        en: "Find more work in your trade.",
      }}
      description={{
        es: "Un espacio de trabajo para encontrar clientes, presentar propuestas y acompañar cada proyecto.",
        en: "Find customers, submit proposals, and manage each project in one workspace.",
      }}
      benefits={[
        {
          es: "Solicitudes según tu especialidad",
          en: "Requests that match your trade",
        },
        {
          es: "Propuestas y proyectos organizados",
          en: "Organized proposals and projects",
        },
        {
          es: "Tu ficha profesional y tus credenciales",
          en: "Your professional profile and credentials",
        },
      ]}
    />
  );
}
