import { Link } from "@/components/Link";
import { ArrowLeft, SearchX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { StateCard } from "@/components/panel/StateCard";

/**
 * „Gibt es nicht“ innerhalb des Panels – im Rahmen mit Navigation. Erscheint auch für Bereiche,
 * die ein Kunde nicht hat, und für fremde Kennungen (z. B. das Projekt eines anderen Kunden).
 */
export default async function PanelNotFound() {
  const t = await getTranslations("notFound");
  return (
    <div className="max-w-[720px]">
      <StateCard icon={SearchX} headingLevel={1} title={t("title")} text={t("text")}>
        <Link href="/" className={buttonClasses("secondary", "md")}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
          {t("back")}
        </Link>
      </StateCard>
    </div>
  );
}
