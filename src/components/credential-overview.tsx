import { useId } from "react";
import {
  PiCheckBold,
  PiShield,
  PiShieldCheck,
  PiShieldPlus,
  PiStorefront,
} from "react-icons/pi";
import { CredentialBadgeIcon } from "@/components/credential-badge-icon";
import type { VerificationBadgeKind } from "@/domain/credentials";
import type { Language } from "@/domain/types";
import type { IconType } from "react-icons";
import "@/styles/credential-overview.css";

const credentialOverviewItems: {
  kind: VerificationBadgeKind;
  es: string;
  en: string;
  Icon: IconType;
}[] = [
  {
    kind: "business-registration",
    es: "Empresa registrada",
    en: "Registered business",
    Icon: PiStorefront,
  },
  {
    kind: "license",
    es: "Licencia verificada",
    en: "Verified license",
    Icon: PiShieldCheck,
  },
  {
    kind: "insurance",
    es: "Seguro verificado",
    en: "Verified insurance",
    Icon: PiShieldPlus,
  },
];

export function CredentialOverview({
  language,
  className = "",
  marketIcons = false,
  linkToGuide = false,
}: {
  language: Language;
  className?: string;
  marketIcons?: boolean;
  linkToGuide?: boolean;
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
        {credentialOverviewItems.map(({ kind, Icon, ...label }) => {
          const badge = marketIcons ? (
            <Icon aria-hidden="true" />
          ) : (
            <span className="credential-overview-symbol" aria-hidden="true">
              <PiShield className="credential-overview-shield" />
              <CredentialBadgeIcon kind={kind} />
              <span className="credential-overview-check">
                <PiCheckBold />
              </span>
            </span>
          );
          return (
            <li key={kind}>
              {marketIcons || linkToGuide ? (
                <a
                  className={
                    marketIcons
                      ? "credential-overview-market-link"
                      : "credential-overview-classic-link"
                  }
                  href="#/resources/credenciales"
                >
                  {badge}
                  {label[language]}
                </a>
              ) : (
                <>
                  {badge}
                  <span>{label[language]}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      <p className="credential-overview-note">
        {es
          ? "Las insignias aparecen en los perfiles de las empresas que cumplen los requisitos. Los requisitos de licencia varían según la profesión."
          : "Badges appear on business profiles that meet the verification requirements. Licensing requirements vary by trade."}
      </p>
    </section>
  );
}
