"use client";

import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/Button";

/** Unerwarteter Fehler in einer Seite: neutrale Meldung, nie technische Einzelheiten. */
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("error");
  return (
    <main className="flex min-h-svh items-center justify-center px-4 py-16">
      <div className="site-card w-full max-w-[460px] px-6 py-8 sm:px-10 sm:py-10">
        <h1 className="text-[clamp(1.875rem,1.6rem+1.2vw,2.375rem)] font-bold leading-[1.06] tracking-[-0.025em]">
          {t("title")}
        </h1>
        <p className="mt-3 text-site-body text-site-fg-2">{t("text")}</p>
        <button type="button" onClick={() => reset()} className={buttonClasses("primary", "lg", "mt-7 w-full")}>
          {t("retry")}
        </button>
      </div>
    </main>
  );
}
