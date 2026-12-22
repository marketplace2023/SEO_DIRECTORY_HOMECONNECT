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
import { categoryName } from "@/data/catalog";
import { navigate } from "@/lib/navigation";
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
  language,
}: {
  kind: VerificationBadgeKind;
  language: Language;
}) {
  const [open, setOpen] = useState(false);
  const name = verificationBadgeNames[kind][language];
  const status = { es: "Verificado", en: "Verified" };
  const label = `${name} · ${status[language]}`;
  return (
    <li data-verified="true">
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

export function ContractorBadges({ person, language }: {
  person: Professional;
  language: Language;
}) {
  const verified = person.verifiedBadgeKinds ?? verifiedBadgeKinds(person.credentials);
  const kinds = verificationBadgeKinds.filter((kind) => verified.includes(kind));
  if (!kinds.length) return null;
  return (
    <ul className="professional-card-verifications" aria-label={
      language === "es" ? "Insignias de verificación" : "Verification badges"
    }>
      <TooltipProvider delayDuration={150}>
        {kinds.map((kind) => (
          <ContractorBadge key={kind} kind={kind} language={language} />
        ))}
      </TooltipProvider>
    </ul>
  );
}

export function ContractorFavorite({ id, name, language }: { id: string; name: string; language: Language }) {
  const { user, checking } = useAuth();
  const { state, send } = useStore();
  const canSave = user?.role === "owner" || user?.role === "contractor";
  const favorite = canSave && state.favorites.includes(id);
  const label = language === "es" ? "Favorito" : "Favorite";
  return <button type="button" className="professional-card-favorite"
    aria-pressed={favorite} aria-label={`${label}: ${name}`}
    disabled={checking || (!!user && !canSave)}
    onClick={() => {
      if (!user) navigate("/login", new URLSearchParams({ next: window.location.hash.slice(1) || "/" }));
      else send({ type: "favorite", professionalId: id });
    }}>
    {favorite ? <PiHeartFill aria-hidden="true" /> : <PiHeart aria-hidden="true" />}
  </button>;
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
  reviewCount,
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
  reviewCount?: number;
}) {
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
        <ContractorFavorite id={person.id} name={person.name} language={language} />
      </div>
      <div className="professional-card-info">
        <h3>
          <button type="button" onClick={onOpen}>
            {person.name}
          </button>
        </h3>
        <div className="professional-card-summary">
          <span>
            {category}
            {!!person.secondaryCategoryIds?.length && (
              <small className="professional-card-secondary-trades">
                {person.secondaryCategoryIds.map((id) => categoryName(id, language)).join(" · ")}
              </small>
            )}
          </span>
          <span className="professional-card-rating">
            <PiStarFill aria-hidden="true" /> {person.rating.toFixed(1)}
            {reviewCount !== undefined && (
              <small>({reviewCount} {language === "es" ? (reviewCount === 1 ? "reseña" : "reseñas") : (reviewCount === 1 ? "review" : "reviews")})</small>
            )}
          </span>
        </div>
        <p className="professional-card-location">
          <PiMapPin aria-hidden="true" /> {person.city}, {person.country}
        </p>
        <div className="professional-card-summary">
          <span>
            {person.years} {experience}
          </span>
          {!actions && <button
            type="button"
            className="professional-card-detail"
            title={details}
            aria-label={`${details}: ${person.name}`}
            onClick={onOpen}
          >
            <PiArrowUpRight aria-hidden="true" />
          </button>}
        </div>
        <ContractorBadges person={person} language={language} />
        {children}
        {actions && <div className="professional-card-actions">{actions}</div>}
      </div>
    </article>
  );
}
