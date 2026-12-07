"use client";

import { useEffect, useOptimistic, useRef, useTransition, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "./charts.module.css";

export interface SegItem {
  key: string;
  href: string;
  label: string;
  /** längerer Name für Vorleseprogramme, falls `label` abgekürzt ist */
  title?: string;
}

/**
 * Umschalter (Zeitraum, Website, Monat) aus echten Links: Jede Wahl ist eine Adresse – das geht ohne
 * JavaScript, mit der Tastatur (Tab, Enter) und lässt sich als Lesezeichen ablegen.
 *
 * Mit JavaScript wechselt der Inhalt ohne neues Laden der Seite: Der Schieber rückt sofort auf die
 * neue Wahl, der Bereich mit `data-busy-scope` darüber wird währenddessen als „lädt“ markiert
 * (`aria-busy`), und die Scroll-Position bleibt. Der Wechsel ersetzt den Eintrag im Verlauf – „Zurück“
 * führt zur vorigen Seite, nicht durch alle ausprobierten Zeiträume.
 *
 *  - variant "slider": gleich breite Segmente mit Schieber (kurze Namen, höchstens sechs)
 *  - variant "pills":  frei breite Schilder, umbrechend (Websites, Monate)
 */
export function SegLinks({
  label,
  items,
  current,
  variant = "slider",
}: {
  label: string;
  items: readonly SegItem[];
  current: string;
  variant?: "slider" | "pills";
}) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useOptimistic(current);
  const index = Math.max(
    0,
    items.findIndex((item) => item.key === selected),
  );

  useEffect(() => {
    const scope = ref.current?.closest("[data-busy-scope]");
    if (!scope) return;
    if (pending) scope.setAttribute("aria-busy", "true");
    else scope.removeAttribute("aria-busy");
    return () => scope.removeAttribute("aria-busy");
  }, [pending]);

  function onClick(event: MouseEvent<HTMLAnchorElement>, item: SegItem) {
    // neuer Tab, neues Fenster, mittlere Taste: der Browser macht das selbst
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (item.key === selected) return;
    startTransition(() => {
      setSelected(item.key);
      router.replace(item.href, { scroll: false });
    });
  }

  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className={variant === "slider" ? styles.seg : styles.pills}
      data-n={variant === "slider" ? items.length : undefined}
      data-i={variant === "slider" ? index : undefined}
    >
      {items.map((item) => (
        <a
          key={item.key}
          href={item.href}
          aria-current={item.key === selected ? "true" : undefined}
          aria-label={item.title}
          className={variant === "slider" ? styles.segItem : styles.pill}
          onClick={(event) => onClick(event, item)}
        >
          {item.label}
        </a>
      ))}
    </div>
  );
}
