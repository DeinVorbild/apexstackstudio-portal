import { Link } from "@/components/Link";
import { getTranslations } from "next-intl/server";
import { buttonClasses } from "@/components/Button";
import { Logo } from "@/components/Logo";

/** „Gibt es nicht“ – auch für Bereiche, die ein Kunde nicht hat, und für fremde Kennungen. */
export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <div className="relative isolate flex min-h-svh flex-col overflow-x-clip">
      <div className="site-glow" aria-hidden="true" />
      <header className="mx-auto flex h-14 w-full max-w-[1260px] items-center px-4 sm:px-6">
        <Link href="/" className="flex min-h-11 items-center rounded-lg">
          <Logo />
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-16 pt-6">
        <div className="site-card w-full max-w-[460px] px-6 py-8 sm:px-10 sm:py-10">
          <p className="text-site-small font-semibold text-site-accent-text">404</p>
          <h1 className="mt-2 text-[clamp(1.875rem,1.6rem+1.2vw,2.375rem)] font-bold leading-[1.06] tracking-[-0.025em]">
            {t("title")}
          </h1>
          <p className="mt-3 text-site-body text-site-fg-2">{t("text")}</p>
          <Link href="/" className={buttonClasses("primary", "lg", "mt-7 w-full")}>
            {t("back")}
          </Link>
        </div>
      </main>
    </div>
  );
}
