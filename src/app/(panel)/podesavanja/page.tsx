import type { Metadata } from "next";
import { Check, LogOut, MonitorSmartphone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { logoutAction, setLanguageAction } from "@/app/actions/auth";
import { buttonClasses } from "@/components/Button";
import { PageHeader } from "@/components/panel/write/PageHeader";
import { NotificationsToggle } from "@/components/panel/write/settings/NotificationsToggle";
import { PasswordForm } from "@/components/panel/write/settings/PasswordForm";
import { LANGS, langName } from "@/lib/langs";
import { requireSection } from "@/server/panel";
import { logoutEverywhereAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("settings") };
}

function Card({ id, title, text, children }: { id: string; title: string; text?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="site-card p-5 sm:p-7">
      <h2 id={id} className="text-site-tile text-site-fg-1">
        {title}
      </h2>
      {text ? <p className="mt-2 max-w-[60ch] text-site-body text-site-fg-2">{text}</p> : null}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/**
 * Podešavanja: Konto (nur Anzeige), Sprache, E-Mail-Mitteilungen, Passwort ändern, Abmelden.
 * Alle Formulare sind Server-Aktionen und gehen auch ohne JavaScript.
 */
export default async function SettingsPage() {
  const { user, me } = await requireSection("settings");
  const t = await getTranslations("settings");

  return (
    <div>
      <PageHeader eyebrow={user.customerName} title={t("title")} lead={t("lead")} />

      <div className="mt-8 grid max-w-[760px] grid-cols-1 gap-4 sm:gap-5">
        <Card id="nalog" title={t("account.title")}>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="site-label">{t("account.name")}</dt>
              <dd className="mt-1 break-words text-[1.0625rem] font-semibold text-site-fg-1">{user.name}</dd>
            </div>
            <div className="min-w-0">
              <dt className="site-label">{t("account.email")}</dt>
              <dd className="mt-1 break-all text-[1.0625rem] font-semibold text-site-fg-1">{user.email}</dd>
            </div>
            <div className="min-w-0 sm:col-span-2">
              <dt className="site-label">{t("account.customer")}</dt>
              <dd className="mt-1 break-words text-[1.0625rem] font-semibold text-site-fg-1">
                {user.customerName}
                <span className="font-normal text-site-fg-2"> · {user.customerNumber}</span>
              </dd>
            </div>
          </dl>
          <p className="mt-5 border-t border-site-line pt-4 text-site-small text-site-fg-2">{t("account.note")}</p>
        </Card>

        <Card id="jezik" title={t("language.title")} text={t("language.text")}>
          <form action={setLanguageAction}>
            <ul className="grid gap-2 sm:grid-cols-3">
              {LANGS.map((lang) => {
                const current = lang === user.language;
                return (
                  <li key={lang}>
                    <button
                      type="submit"
                      name="lang"
                      value={lang}
                      lang={lang === "me" ? "sr-Latn-ME" : lang}
                      aria-pressed={current}
                      data-lang={lang}
                      className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-site-input px-4 text-[1rem] font-semibold transition-colors duration-200 ${
                        current
                          ? "bg-site-fg-1 text-site-ink-0"
                          : "bg-site-ink-3 text-site-fg-1 shadow-[inset_0_0_0_1px_var(--color-site-line)] hover:bg-site-ink-1"
                      }`}
                    >
                      <span>{langName(lang)}</span>
                      {current ? (
                        <>
                          <Check aria-hidden="true" className="h-4 w-4" strokeWidth={2.5} />
                          <span className="sr-only">({t("language.selected")})</span>
                        </>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </form>
        </Card>

        <Card id="obavjestenja" title={t("notifications.title")} text={t("notifications.text")}>
          {me.ok ? (
            <NotificationsToggle initial={me.data.preferences.emailNotifications} />
          ) : (
            <p role="status" className="site-alert" data-tone="info">
              {t("notifications.unavailable")}
            </p>
          )}
        </Card>

        <Card id="lozinka" title={t("password.title")} text={t("password.text")}>
          <div className="max-w-[440px]">
            <PasswordForm email={user.email} />
          </div>
        </Card>

        <Card id="odjava" title={t("sessions.title")} text={t("sessions.text")}>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <form action={logoutAction}>
              <button type="submit" className={buttonClasses("secondary", "md", "w-full sm:w-auto")}>
                <LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                {t("sessions.logout")}
              </button>
            </form>
            <form action={logoutEverywhereAction}>
              <button type="submit" className={buttonClasses("secondary", "md", "w-full sm:w-auto")} data-logout-everywhere="">
                <MonitorSmartphone aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                {t("sessions.everywhere")}
              </button>
            </form>
          </div>
          <p className="mt-4 text-site-small text-site-fg-2">{t("sessions.everywhereHint")}</p>
        </Card>
      </div>
    </div>
  );
}
