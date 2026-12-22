import { useState, type ComponentProps } from "react";
import { useAuth } from "@/auth/auth-provider";
import { authErrorMessage } from "@/auth/auth-error-message";
import type { Language } from "@/domain/types";
import { portalHref } from "@/lib/portals";

export function SessionPortalLink({
  target,
  route,
  language,
  onClick,
  children,
  ...props
}: Omit<ComponentProps<"a">, "href"> & {
  target: "web" | "contractor";
  route: string;
  language: Language;
}) {
  const { application, user, openPortal } = useAuth();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <a
        {...props}
        href={portalHref(target, route)}
        aria-busy={pending}
        onClick={(event) => {
          onClick?.(event);
          if (
            event.defaultPrevented ||
            user?.role !== "contractor" ||
            target === application
          )
            return;
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
            return;
          event.preventDefault();
          if (pending) return;
          setPending(true);
          setError("");
          void openPortal(target, route)
            .catch((failure) => setError(authErrorMessage(failure, language)))
            .finally(() => setPending(false));
        }}
      >
        {children}
      </a>
      {error && (
        <span className="portal-transfer-error" role="alert">
          {error}
        </span>
      )}
    </>
  );
}
