import { useCallback, useEffect, useState } from "react";
import type { Language } from "@/domain/types";

const key = "homeconnect.marketplace.language";

export function supportedLanguage(
  value: string | null | undefined,
): Language | undefined {
  return value === "en" || value === "es" ? value : undefined;
}

export function storedLanguage(): Language | undefined {
  try {
    return supportedLanguage(sessionStorage.getItem(key));
  } catch {
    return undefined;
  }
}

function rememberLanguage(language: Language) {
  try {
    sessionStorage.setItem(key, language);
  } catch {
    // The current screen still uses the selected language.
  }
}

export function usePortalLanguage(
  params: URLSearchParams,
  fallback: Language = "es",
) {
  const linkedLanguage = supportedLanguage(params.get("lang"));
  const [selected, setSelected] = useState(
    () => linkedLanguage ?? storedLanguage(),
  );
  useEffect(() => {
    if (linkedLanguage) {
      setSelected(linkedLanguage);
      rememberLanguage(linkedLanguage);
    }
  }, [linkedLanguage]);

  const setLanguage = useCallback((language: Language) => {
    setSelected(language);
    rememberLanguage(language);
    const [path, query] = window.location.hash.slice(1).split("?");
    const current = new URLSearchParams(query);
    if (current.has("lang")) {
      current.set("lang", language);
      window.history.replaceState(
        window.history.state,
        "",
        "#" + path + "?" + current,
      );
    }
  }, []);
  return [selected ?? fallback, setLanguage] as const;
}
