import { Link } from "@/components/Link";
import { Globe } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageOptions } from "@/components/LanguageOptions";
import { Logo } from "@/components/Logo";
import { Popover } from "@/components/Popover";
import { langName, langShort } from "@/lib/langs";
import { resolveLang } from "@/server/request";

/** Rahmen der Seiten vor der Anmeldung: Marke, Sprachwahl, eine Karte in der Mitte. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("common");
  const lang = await resolveLang();
  return (
    <div className="relative isolate flex min-h-svh flex-col overflow-x-clip">
      <div className="site-glow" aria-hidden="true" />
      <a href="#sadrzaj" className="site-skip">
        {t("skip")}
      </a>
      <header className="mx-auto flex h-14 w-full max-w-[1260px] items-center justify-between px-4 sm:px-6">
        <Link href="/prijava" className="flex min-h-11 items-center rounded-lg">
          <Logo />
        </Link>
        <Popover
          label={t("languageCurrent", { name: langName(lang) })}
          buttonClassName="min-h-11 gap-1.5 rounded-full px-3 text-site-small font-medium text-site-fg-2 transition-colors duration-200 hover:text-site-fg-1"
          button={
            <>
              <Globe aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={1.75} />
              <span aria-hidden="true">{langShort(lang)}</span>
            </>
          }
        >
          <LanguageOptions current={lang} />
        </Popover>
      </header>
      <main id="sadrzaj" tabIndex={-1} className="flex flex-1 items-center justify-center px-4 pb-12 pt-6 sm:pt-10">
        {children}
      </main>
      <footer className="px-4 pb-8 text-center text-site-small text-site-fg-3">
        <a href="https://apexstackstudio.com/" className="inline-flex min-h-11 items-center rounded-lg px-2 hover:text-site-fg-1">
          apexstackstudio.com
        </a>
      </footer>
    </div>
  );
}
