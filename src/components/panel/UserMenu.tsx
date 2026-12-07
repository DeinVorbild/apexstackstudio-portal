import { ChevronDown, LogOut } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { logoutAction } from "@/app/actions/auth";
import { LanguageOptions } from "@/components/LanguageOptions";
import { Popover } from "@/components/Popover";
import type { SessionUser } from "@/server/session";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "•";
}

/** Benutzer-Menü in der Kopfzeile: wer angemeldet ist, Sprache, Abmelden. */
export async function UserMenu({ user }: { user: SessionUser }) {
  const t = await getTranslations("user");
  return (
    <Popover
      label={`${t("menu")}: ${user.name}`}
      buttonClassName="min-h-11 gap-2 rounded-full py-1 pl-1 pr-2 transition-colors duration-200 hover:bg-site-ink-1 sm:pr-3"
      button={
        <>
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-site-fg-1 text-[0.8125rem] font-semibold text-site-ink-0"
          >
            {initials(user.name)}
          </span>
          <span aria-hidden="true" className="hidden max-w-[180px] truncate text-site-small font-medium text-site-fg-1 sm:block">
            {user.name}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 text-site-fg-2 transition-transform duration-200 group-open/pop:rotate-180"
            strokeWidth={1.75}
          />
        </>
      }
    >
      <div className="px-3 pb-2 pt-2">
        <p className="site-label">{t("account")}</p>
        <p className="mt-1 break-words text-[0.9375rem] font-semibold leading-snug">{user.name}</p>
        <p className="break-all text-site-small text-site-fg-2">{user.email}</p>
        <p className="mt-1 break-words text-site-small text-site-fg-2">{user.customerName}</p>
      </div>
      <div className="mx-3 my-1 h-px bg-site-line" role="presentation" />
      <LanguageOptions current={user.language} />
      <div className="mx-3 my-1 h-px bg-site-line" role="presentation" />
      <form action={logoutAction}>
        <button type="submit" className="site-popover__item">
          <LogOut aria-hidden="true" strokeWidth={1.75} />
          <span>{t("logout")}</span>
        </button>
      </form>
    </Popover>
  );
}
