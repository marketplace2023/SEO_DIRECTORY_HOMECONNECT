import type { VerificationBadgeKind } from "@/domain/credentials";
import "@/styles/credential-badge-icon.css";

export function CredentialBadgeIcon({ kind }: { kind: VerificationBadgeKind }) {
  return (
    <span
      className="credential-badge-icon"
      data-credential-kind={kind}
      aria-hidden="true"
    />
  );
}
