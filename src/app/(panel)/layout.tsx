import { Link } from "@/components/Link";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/Logo";
import { SideNav, TabBar, type NavEntry } from "@/components/panel/PanelNav";
import { UserMenu } from "@/components/panel/UserMenu";
import { ScrollTopAfterSignIn } from "@/components/ScrollTop";
import { panelContext } from "@/server/panel";

/**
 * Rahmen des Panels: Kopfzeile (Marke, Kunde, Benutzer-Menü), seitliche Navigation am Bildschirm,
 * untere Leiste am Handy. Die Navigation richtet sich nach `features` aus /me.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { user, sections } = await panelContext();
  const t = await getTranslations();
  const items: NavEntry[] = sections.map((s) => ({
    id: s.id,
    href: s.href,
    label: t(`nav.${s.id}`),
    shortLabel: t(`navShort.${s.id}`),
  }));

  return (
    <div className="min-h-svh">
      <ScrollTopAfterSignIn />
      <a href="#sadrzaj" className="site-skip">
        {t("common.skip")}
      </a>

      <header className="panel-header">
        <div className="panel-header__glass" aria-hidden="true" />
        <div className="flex h-full items-center gap-3 px-4 lg:px-6">
          <Link href="/" className="flex min-h-11 shrink-0 items-center rounded-lg">
            <Logo />
          </Link>
          <span className="site-chip hidden md:inline-flex">{t("common.zone")}</span>
          <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="hidden min-w-0 truncate text-site-small text-site-fg-2 md:block">{user.customerName}</span>
            <UserMenu user={user} />
          </div>
        </div>
      </header>

      <div className="lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
        <aside className="sticky top-[var(--panel-header-h)] hidden h-[calc(100svh-var(--panel-header-h))] overflow-y-auto border-r border-site-line px-4 py-6 lg:block">
          <SideNav items={items} label={t("nav.label")} />
        </aside>
        <main
          id="sadrzaj"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1120px] px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:mx-0 lg:px-10 lg:pb-16 lg:pt-10"
        >
          {children}
        </main>
      </div>

      <TabBar
        items={items}
        label={t("nav.label")}
        moreLabel={t("nav.more")}
        moreTitle={t("nav.moreTitle")}
        closeLabel={t("nav.close")}
      />
    </div>
  );
}
