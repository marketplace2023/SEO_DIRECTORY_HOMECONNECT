import type { Language } from "@/domain/types";

export type AccountLanguageProps = {
  language: Language;
  onLanguage: (language: Language) => void;
};

export function AccountLanguage({
  language,
  onLanguage,
}: AccountLanguageProps) {
  return (
    <div
      className="account-language"
      role="group"
      aria-label="Idioma / Language"
    >
      <button
        type="button"
        lang="es"
        aria-pressed={language === "es"}
        onClick={() => onLanguage("es")}
      >
        Español
      </button>
      <button
        type="button"
        lang="en"
        aria-pressed={language === "en"}
        onClick={() => onLanguage("en")}
      >
        English
      </button>
    </div>
  );
}
