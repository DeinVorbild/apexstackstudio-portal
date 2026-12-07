import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { setLanguageAction } from "@/app/actions/auth";
import { LANGS, langName, type Lang } from "@/lib/langs";

/**
 * Drei Knöpfe zum Wechseln der Sprache. Ein Formular, das auch ohne JavaScript geht; die Seite
 * bleibt dieselbe (Adressen sind in allen Sprachen gleich).
 */
export async function LanguageOptions({ current }: { current: Lang }) {
  const t = await getTranslations("common");
  return (
    <form action={setLanguageAction}>
      <p className="site-label px-3 pb-1 pt-2">{t("language")}</p>
      <ul>
        {LANGS.map((lang) => (
          <li key={lang}>
            <button
              type="submit"
              name="lang"
              value={lang}
              lang={lang === "me" ? "sr-Latn-ME" : lang}
              aria-current={lang === current ? "true" : undefined}
              className="site-popover__item"
            >
              <span className="flex-1">{langName(lang)}</span>
              {lang === current ? <Check aria-hidden="true" strokeWidth={2} /> : null}
            </button>
          </li>
        ))}
      </ul>
    </form>
  );
}
