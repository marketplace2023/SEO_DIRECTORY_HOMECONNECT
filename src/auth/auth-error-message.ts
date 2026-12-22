import type { Language } from "@/domain/types";

const errors: Record<string, string> = {
  "Correo o contraseña incorrectos.": "Incorrect email or password.",
  "Este correo ya tiene una cuenta. Inicia sesión.":
    "An account already exists for this email. Sign in.",
  "La cuenta no está activa o falta aceptar la invitación.":
    "Your account is inactive or you still need to accept the invitation.",
  "La cuenta está suspendida o falta aceptar la invitación.":
    "Your account is suspended or you still need to accept the invitation.",
  "Ingresa el código de tu aplicación o un código de recuperación.":
    "Enter a code from your authenticator app or a recovery code.",
  "El código no es válido, ya se usó o venció.":
    "The code is invalid, has already been used, or has expired.",
  "El acceso ha caducado. Inicia sesión de nuevo.":
    "Your sign-in has expired. Sign in again.",
  "El enlace no es válido, ya se utilizó o ha vencido.":
    "This link is invalid, has already been used, or has expired.",
  "Las contraseñas no coinciden.": "Passwords do not match.",
  "No se pudo enviar el correo. Inténtalo más tarde.":
    "The email could not be sent. Try again later.",
  "Inicia sesión.": "Sign in to continue.",
  "Ingresa el nombre de la cuenta.": "Enter the name for your account.",
  "Ingresa un correo electrónico válido.": "Enter a valid email address.",
  "Usa al menos 8 caracteres, una letra y un número.":
    "Use at least 8 characters, including a letter and a number.",
  "Selecciona un condado del catálogo de Georgia.":
    "Select a county from the Georgia directory.",
  "Selecciona un código ZIP válido.": "Select a valid ZIP code.",
  "Selecciona el condado de tu sede.":
    "Select the county where your business is based.",
  "Selecciona una ciudad o un ZIP del condado elegido.":
    "Select a city or ZIP code from the chosen county.",
  "Este ZIP no corresponde al condado y la ciudad seleccionados.":
    "This ZIP code does not match the selected county and city.",
  "Selecciona especialidades disponibles en este condado.":
    "Select specialties available in this county.",
  "Añade al menos una ciudad de cobertura válida.":
    "Add at least one valid service city.",
  "Revisa las profesiones y subcategorías seleccionadas.":
    "Check the selected trades and subcategories.",
  "Selecciona una sede de Georgia, Estados Unidos.":
    "Choose a business location in Georgia, United States.",
  "Revisa los datos del registro.": "Check your registration details.",
  "El registro estará disponible cuando se configure el envío de correo. Las cuentas existentes pueden iniciar sesión.":
    "Registration will be available when email delivery is configured. Existing accounts can sign in.",
};

export function authErrorMessage(error: unknown, language: Language) {
  const message = error instanceof Error ? error.message : "";
  if (language === "es") return message || "No pudimos completar el acceso.";
  if (/otro portal/i.test(message))
    return "This account belongs to a different portal.";
  return (
    errors[message] ??
    "We couldn’t complete this request. Please check your details and try again."
  );
}
