import type { Lang } from "@/lib/langs";
import de from "@/messages/de.addons.json";
import en from "@/messages/en.addons.json";
import me from "@/messages/me.addons.json";
import type { AddonCode } from "./catalog";

/**
 * Titel eines Katalog-Eintrags in einer bestimmten Sprache – für den Route-Handler: Mit der Anfrage
 * geht der Titel in der Sprache des Kunden an das Control Center, damit Leo ihn dort lesen kann.
 * Der Titel kommt aus den Texten des Panels, nie aus der Anfrage des Browsers.
 * Nur auf dem Server benutzen (lädt die Texte aller drei Sprachen).
 */
const CATALOG: Record<Lang, Record<AddonCode, { title: string }>> = {
  me: me.addons.catalog,
  en: en.addons.catalog,
  de: de.addons.catalog,
};

export function addonTitle(code: AddonCode, lang: Lang): string {
  return CATALOG[lang][code].title;
}
