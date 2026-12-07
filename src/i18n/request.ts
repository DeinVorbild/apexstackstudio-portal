import { getRequestConfig } from "next-intl/server";
import { intlLocale } from "@/lib/langs";
import { resolveLang } from "@/server/request";

/**
 * next-intl ohne Sprache in der Adresse: Jede Seite hat in allen Sprachen dieselbe Adresse.
 * Die Sprache kommt aus dem Benutzerprofil bzw. dem Cookie (siehe resolveLang).
 */
export default getRequestConfig(async () => {
  const lang = await resolveLang();
  // Texte in fünf Dateien je Sprache: Rahmen/Anmeldung (<lang>.json), lesende Bereiche (<lang>.read.json),
  // Bereiche zum Mitmachen (<lang>.write.json), „Dodaci“ samt Katalog (<lang>.addons.json),
  // „Prijava greške“ (<lang>.issues.json), „E-pošta“ (<lang>.email.json). Oberste Schlüssel dürfen sich nicht überschneiden.
  const [base, read, write, addons, issues, email] = await Promise.all([
    import(`../messages/${lang}.json`),
    import(`../messages/${lang}.read.json`),
    import(`../messages/${lang}.write.json`),
    import(`../messages/${lang}.addons.json`),
    import(`../messages/${lang}.issues.json`),
    import(`../messages/${lang}.email.json`),
  ]);
  const messages = {
    ...base.default,
    ...read.default,
    ...write.default,
    ...addons.default,
    ...issues.default,
    ...email.default,
  };
  return {
    locale: intlLocale(lang),
    messages,
    timeZone: "Europe/Podgorica",
  };
});
