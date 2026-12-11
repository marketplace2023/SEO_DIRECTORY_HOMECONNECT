import { useId } from "react";
import { PiCheckBold, PiShield } from "react-icons/pi";
import { CredentialBadgeIcon } from "@/components/credential-badge-icon";
import type { VerificationBadgeKind } from "@/domain/credentials";
import type { Language } from "@/domain/types";
import "@/styles/credential-overview.css";

const credentials: { kind: VerificationBadgeKind; es: string; en: string }[] = [
  {
    kind: "business-registration",
    es: "Empresa registrada",
    en: "Registered business",
  },
  { kind: "license", es: "Licencia verificada", en: "Verified license" },
  { kind: "insurance", es: "Seguro verificado", en: "Verified insurance" },
];

export function CredentialOverview({
  language,
  className = "",
}: {
  language: Language;
  className?: string;
}) {
  const titleId = useId();
  const es = language === "es";

  return (
    <section
      className={`credential-overview ${className}`.trim()}
      aria-labelledby={titleId}
    >
      <h2 id={titleId}>
        {es
          ? "Encuentra contratistas locales con confianza"
          : "Find local contractors with confidence"}
      </h2>
      <p>
        {es
          ? "Consulta las credenciales de la empresa antes de elegir a tu próximo contratista."
          : "Review each company’s credentials before choosing your next contractor."}
      </p>
      <ul>
        {credentials.map(({ kind, ...label }) => (
          <li key={kind}>
            <span className="credential-overview-symbol" aria-hidden="true">
              <PiShield className="credential-overview-shield" />
              <CredentialBadgeIcon kind={kind} />
              <span className="credential-overview-check">
                <PiCheckBold />
              </span>
            </span>
            <span>{label[language]}</span>
          </li>
        ))}
      </ul>
      <p className="credential-overview-note">
        {es
          ? "Las insignias aparecen en los perfiles de las empresas que cumplen los requisitos. Los requisitos de licencia varían según la profesión."
          : "Badges appear on business profiles that meet the verification requirements. Licensing requirements vary by trade."}
      </p>
    </section>
  );
}
