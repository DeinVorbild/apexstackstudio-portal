/**
 * Sprachen des Panels. Die Adresse einer Seite ist in allen Sprachen gleich; die Sprache kommt
 * aus dem Benutzerprofil bzw. aus einem Cookie. „me“ = Montenegrinisch (ijekavisch, Latinica).
 */
export const LANGS = ["me", "en", "de"] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = "me";

export const LANG_COOKIE = "apex_portal_lang";

/** Gültiges Sprachkürzel für Intl und das lang-Attribut („me“ ist kein Sprachcode). */
const INTL_LOCALE: Record<Lang, string> = {
  me: "sr-Latn-ME",
  en: "en-GB",
  de: "de-DE",
};

const LANG_NAME: Record<Lang, string> = {
  me: "Crnogorski",
  en: "English",
  de: "Deutsch",
};

const LANG_SHORT: Record<Lang, string> = {
  me: "CG",
  en: "EN",
  de: "DE",
};

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANGS as readonly string[]).includes(value);
}

export function intlLocale(lang: Lang): string {
  return INTL_LOCALE[lang];
}

export function langFromLocale(locale: string): Lang {
  const hit = LANGS.find((l) => INTL_LOCALE[l] === locale);
  return hit ?? DEFAULT_LANG;
}

/** Eigenname der Sprache – bewusst nicht übersetzt. */
export function langName(lang: Lang): string {
  return LANG_NAME[lang];
}

export function langShort(lang: Lang): string {
  return LANG_SHORT[lang];
}
