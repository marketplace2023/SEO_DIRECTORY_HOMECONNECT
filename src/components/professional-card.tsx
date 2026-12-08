import {
  PiArrowUpRight,
  PiHeart,
  PiHeartFill,
  PiMapPin,
  PiStarFill,
} from "react-icons/pi";
import { useAuth } from "@/auth/auth-provider";
import { useStore } from "@/domain/store";
import { Badge } from "@/components/ui/badge";
import { CredentialBadgeIcon } from "@/components/credential-badge-icon";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Language, Professional } from "@/domain/types";
import { profilePhoto } from "@/domain/public-profile";
import {
  verificationBadgeKinds,
  verificationBadgeNames,
  verifiedBadgeKinds,
  type VerificationBadgeKind,
} from "@/domain/credentials";
import { useState, type ReactNode } from "react";
import "@/styles/professional-cards.css";

function ContractorBadge({
  kind,
  approved,
  language,
}: {
  kind: VerificationBadgeKind;
  approved: boolean;
  language: Language;
}) {
  const [open, setOpen] = useState(false);
  const name = verificationBadgeNames[kind][language];
  const status = approved
    ? { es: "Verificado", en: "Verified" }
    : { es: "Sin verificar", en: "Unverified" };
  const label = `${name} · ${status[language]}`;
  return (
    <li data-verified={approved}>
      <Tooltip open={open} onOpenChange={setOpen}>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={label}
            onClick={(event) => {
              event.preventDefault();
              setOpen(true);
            }}
          >
            <CredentialBadgeIcon kind={kind} />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={7}>
          {label}
        </TooltipContent>
      </Tooltip>
    </li>
  );
}

export function ProfessionalCard({
  person,
  category,
  experience,
  details,
  language,
  onOpen,
  horizontal = false,
  children,
  actions,
  image,
  selected,
}: {
  person: Professional;
  category: string;
  experience: string;
  details: string;
  language: Language;
  onOpen: () => void;
  horizontal?: boolean;
  children?: ReactNode;
  actions?: ReactNode;
  image?: string;
  selected?: boolean;
}) {
  const { user, checking } = useAuth();
  const { state, send } = useStore();
  const favorite =
    user?.role === "owner" && state.favorites.includes(person.id);
  const favoriteLabel = language === "es" ? "Favorito" : "Favorite";
  const verified =
    person.verifiedBadgeKinds ?? verifiedBadgeKinds(person.credentials);
  return (
    <article
      className={`professional-card${horizontal ? " professional-card-horizontal" : ""}${selected ? " selected" : ""}`}
      data-professional={horizontal ? person.id : undefined}
      aria-current={selected || undefined}
    >
      <div className="professional-card-photo">
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${details}: ${person.name}`}
        >
          <img
            src={image || profilePhoto(person)}
            alt=""
            loading="lazy"
            decoding="async"
          />
        </button>
        <Badge variant="secondary" className="professional-card-badge">
          {person.id.startsWith("pro-") ? "HOME CONNECT" : "DEMO"}
        </Badge>
        <button
          type="button"
          className="professional-card-favorite"
          aria-pressed={favorite}
          aria-label={`${favoriteLabel}: ${person.name}`}
          disabled={checking}
          onClick={() => send({ type: "favorite", professionalId: person.id })}
        >
          {favorite ? (
            <PiHeartFill aria-hidden="true" />
          ) : (
            <PiHeart aria-hidden="true" />
          )}
        </button>
      </div>
      <div className="professional-card-info">
        <h3>
          <button type="button" onClick={onOpen}>
            {person.name}
          </button>
        </h3>
        <div className="professional-card-summary">
          <span>{category}</span>
          <span className="professional-card-rating">
            <PiStarFill aria-hidden="true" /> {person.rating.toFixed(1)}
          </span>
        </div>
        <p className="professional-card-location">
          <PiMapPin aria-hidden="true" /> {person.city}, {person.country}
        </p>
        <div className="professional-card-summary">
          <span>
            {person.years} {experience}
          </span>
          <button
            type="button"
            className="professional-card-detail"
            title={details}
            aria-label={`${details}: ${person.name}`}
            onClick={onOpen}
          >
            <PiArrowUpRight aria-hidden="true" />
          </button>
        </div>
        <ul
          className="professional-card-verifications"
          aria-label={
            language === "es"
              ? "Insignias de verificación"
              : "Verification badges"
          }
        >
          <TooltipProvider delayDuration={150}>
            {verificationBadgeKinds.map((kind) => (
              <ContractorBadge
                key={kind}
                kind={kind}
                approved={verified.includes(kind)}
                language={language}
              />
            ))}
          </TooltipProvider>
        </ul>
        {children}
      </div>
      {actions && <div className="professional-card-actions">{actions}</div>}
    </article>
  );
}
