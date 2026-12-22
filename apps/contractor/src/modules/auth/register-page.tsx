import type { AccountLanguageProps } from "@/auth/account-language";
import { AuthForm } from "@/auth/auth-form";
export function RegisterPage(props: AccountLanguageProps) {
  return (
    <AuthForm
      {...props}
      application="contractor"
      mode="register"
      title={{
        es: "Dale un lugar a tu experiencia.",
        en: "Put your experience to work.",
      }}
      description={{
        es: "Crea tu cuenta profesional y prepara tu ficha. Empezará como borrador hasta que administración la publique.",
        en: "Create a professional account and set up your profile. It stays in draft until an administrator publishes it.",
      }}
      benefits={[
        {
          es: "Registro con tu especialidad y ciudad",
          en: "Register your specialty and city",
        },
        {
          es: "Un perfil propio vinculado a tu cuenta",
          en: "A profile linked to your account",
        },
        {
          es: "Acceso a oportunidades y propuestas",
          en: "Access to opportunities and proposals",
        },
      ]}
    />
  );
}
