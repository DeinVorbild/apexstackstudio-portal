"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { getServerUnread, getUnread, subscribeUnread } from "./unread";

/**
 * Marke mit der Zahl der ungelesenen Nachrichten am Eintrag „Poruke“ der Navigation.
 * `side` = seitliche Navigation und Blatt (rechts in der Zeile), `tab` = untere Leiste am Handy
 * (oben rechts am Symbol). Ohne ungelesene Nachrichten erscheint nichts.
 */
export function UnreadBadge({ variant }: { variant: "side" | "tab" }) {
  const t = useTranslations("chat");
  const count = useSyncExternalStore(subscribeUnread, getUnread, getServerUnread);
  if (count <= 0) return null;
  const shown = count > 99 ? "99+" : String(count);
  const place =
    variant === "side"
      ? "ml-auto"
      : "absolute left-1/2 top-[3px] ml-[5px] shadow-[0_0_0_2px_var(--color-site-navbar-solid)]";
  return (
    <span
      data-unread-badge=""
      className={`${place} inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-site-accent px-[6px] text-[0.6875rem] font-bold leading-none tabular-nums text-site-on-accent`}
    >
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{t("unreadBadge", { count })}</span>
    </span>
  );
}
