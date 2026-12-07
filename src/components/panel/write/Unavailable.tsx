import { CloudOff } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { StateCard } from "@/components/panel/StateCard";

/** Ein Bereich lässt sich gerade nicht laden (Störung, Grenze erreicht): neutrale Meldung, erneut versuchen. */
export async function Unavailable({ href }: { href: string }) {
  const t = await getTranslations("writeCommon.unavailable");
  return (
    <div className="max-w-[720px]">
      <StateCard icon={CloudOff} title={t("title")} text={t("text")}>
        <a href={href} className={buttonClasses("secondary", "md")}>
          {t("retry")}
        </a>
      </StateCard>
    </div>
  );
}
