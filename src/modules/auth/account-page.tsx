import { AuthForm } from "@/auth/auth-form";

export function AccountPage({ mode }: { mode: "login" | "register" }) {
  return (
    <AuthForm
      application="web"
      mode={mode}
      title="Tu espacio en Home Connect"
      description="Gestiona tus proyectos como cliente u ofrece tus servicios como contratista."
      benefits={[
        "Solicitudes y cotizaciones en un solo lugar",
        "Proyectos y conversaciones a mano",
      ]}
    />
  );
}
