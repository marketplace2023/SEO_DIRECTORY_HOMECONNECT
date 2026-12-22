import type { Language } from "@/domain/types";

export function Brand({
  onClick,
  full = false,
  language = "es",
}: {
  onClick: () => void;
  full?: boolean;
  language?: Language;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={language === "en" ? "HOME CONNECT — Home" : "HOME CONNECT — Inicio"}
      className="brand"
    >
      {full ? (
        <>
          <img
            src="/images/brand/home-connect.png"
            alt=""
            className="brand-full"
            width={1199}
            height={1312}
          />
          <span className="sr-only">HOME CONNECT</span>
        </>
      ) : (
        <span className="brand-horizontal" aria-hidden="true">
          <span className="brand-symbol" />
          <span className="brand-wordmark">
            <span>HOME</span> <span>CONNECT</span>
          </span>
        </span>
      )}
    </button>
  );
}
