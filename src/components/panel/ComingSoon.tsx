import { Link } from "@/components/Link";
import { ArrowLeft, Hourglass } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { StateCard } from "./StateCard";

/**
 * Platzhalter für Bereiche, die in Etappe 2 und 3 gebaut werden. Die Überschrift ist der Name
 * des Bereichs; die Seite steht schon im endgültigen Rahmen.
 */
export async function ComingSoon({ title, eyebrow }: { title: string; eyebrow?: string }) {
  const t = await getTranslations("soon");
  return (
    <div>
      {eyebrow ? <p className="text-site-small font-semibold text-site-accent-text">{eyebrow}</p> : null}
      <h1 className="mt-1 text-site-headline text-site-fg-1">{title}</h1>
      <div className="mt-6 max-w-[720px]">
        <StateCard icon={Hourglass} badge={t("badge")} title={t("title")} text={t("text")}>
          <Link href="/" className={buttonClasses("secondary", "md")}>
            <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
            {t("back")}
          </Link>
        </StateCard>
      </div>
    </div>
  );
}
