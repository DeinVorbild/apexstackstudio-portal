"use client";

import { useEffect, useRef } from "react";
import { Link } from "@/components/Link";
import { usePathname } from "next/navigation";
import { Ellipsis, X } from "lucide-react";
import { NavIcon } from "./NavIcon";
import { UnreadBadge } from "./write/UnreadBadge";
import { isActive, tabbarSplit, type NavId } from "@/lib/nav";

export interface NavEntry {
  id: NavId;
  href: string;
  label: string;
  /** kurzer Name für die untere Leiste am Handy */
  shortLabel: string;
}

/** Seitliche Navigation am Bildschirm (ab 1024 px). */
export function SideNav({ items, label }: { items: NavEntry[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label}>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              aria-current={isActive(item.href, pathname) ? "page" : undefined}
              className="panel-nav__link"
            >
              <NavIcon id={item.id} />
              <span>{item.label}</span>
              {item.id === "messages" ? <UnreadBadge variant="side" /> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Untere Leiste am Handy. Bis zu fünf Bereiche stehen direkt da; sind es mehr, zeigt die Leiste
 * vier und „Više“ öffnet ein Blatt mit allen Bereichen (natives <dialog>: Fokus bleibt im Blatt,
 * Escape schließt).
 */
export function TabBar({
  items,
  label,
  moreLabel,
  moreTitle,
  closeLabel,
}: {
  items: NavEntry[];
  label: string;
  moreLabel: string;
  moreTitle: string;
  closeLabel: string;
}) {
  const pathname = usePathname();
  const sheet = useRef<HTMLDialogElement>(null);
  const sheetTitle = useRef<HTMLHeadingElement>(null);

  const openSheet = () => {
    sheet.current?.showModal();
    // Fokus auf die Überschrift statt auf den ersten Knopf: kein Fokusring nach dem Antippen,
    // und Vorleseprogramme beginnen beim Titel. Tab führt von dort durch das Blatt.
    sheetTitle.current?.focus();
  };
  const { main, more } = tabbarSplit(items);
  const moreActive = more.some((item) => isActive(item.href, pathname));

  // Nach dem Wechsel der Seite ist das Blatt zu.
  useEffect(() => {
    if (sheet.current?.open) sheet.current.close();
  }, [pathname]);

  return (
    <>
      <nav aria-label={label} className="panel-tabbar lg:hidden">
        <ul className="mx-auto flex max-w-[560px] items-stretch gap-1">
          {main.map((item) => (
            <li key={item.id} className="flex min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={isActive(item.href, pathname) ? "page" : undefined}
                className="panel-tabbar__item relative"
              >
                <NavIcon id={item.id} />
                <span>{item.shortLabel}</span>
                {item.id === "messages" ? <UnreadBadge variant="tab" /> : null}
              </Link>
            </li>
          ))}
          {more.length > 0 ? (
            <li className="flex min-w-0 flex-1">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-current={moreActive ? "page" : undefined}
                onClick={openSheet}
                className="panel-tabbar__item"
              >
                <Ellipsis aria-hidden="true" strokeWidth={1.75} />
                <span>{moreLabel}</span>
              </button>
            </li>
          ) : null}
        </ul>
      </nav>

      {more.length > 0 ? (
        <dialog
          ref={sheet}
          aria-label={moreTitle}
          className="panel-sheet lg:hidden"
          onClick={(event) => {
            // Klick auf die abgedunkelte Fläche (das <dialog> selbst) schließt
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          <div className="flex items-center justify-between gap-3 px-2 pb-2 pt-1">
            <h2 ref={sheetTitle} tabIndex={-1} className="text-[1.125rem] font-bold tracking-[-0.02em]">
              {moreTitle}
            </h2>
            <button
              type="button"
              onClick={() => sheet.current?.close()}
              aria-label={closeLabel}
              className="flex h-11 w-11 items-center justify-center rounded-full text-site-fg-2 hover:text-site-fg-1"
            >
              <X aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
            </button>
          </div>
          <ul className="space-y-1">
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  aria-current={isActive(item.href, pathname) ? "page" : undefined}
                  onClick={() => sheet.current?.close()}
                  className="panel-nav__link"
                >
                  <NavIcon id={item.id} />
                  <span>{item.label}</span>
                  {item.id === "messages" ? <UnreadBadge variant="side" /> : null}
                </Link>
              </li>
            ))}
          </ul>
        </dialog>
      ) : null}
    </>
  );
}
