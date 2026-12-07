import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";

/** Karte der Anmeldeseiten: Überzeile, Überschrift, kurzer Satz, Inhalt. */
export async function AuthCard({
  title,
  lead,
  children,
  footer,
}: {
  title: string;
  lead?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const t = await getTranslations("common");
  return (
    <div className="w-full max-w-[460px]">
      <div className="site-card px-6 py-8 sm:px-10 sm:py-10">
        <p className="text-site-small font-semibold text-site-accent-text">{t("zone")}</p>
        <h1 className="mt-2 text-[clamp(1.875rem,1.6rem+1.2vw,2.375rem)] font-bold leading-[1.06] tracking-[-0.025em] text-site-fg-1">
          {title}
        </h1>
        {lead ? <p className="mt-3 text-site-body text-site-fg-2">{lead}</p> : null}
        <div className="mt-7">{children}</div>
      </div>
      {footer ? <div className="mt-6 text-center text-site-small text-site-fg-2">{footer}</div> : null}
    </div>
  );
}
