"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import styles from "./charts.module.css";

export interface StripDay {
  /** z. B. „sri, 4. nov“ */
  label: string;
  /** z. B. „99,51 % · 7 min“ oder „nema podataka“ */
  text: string;
  tone: "ok" | "warn" | "bad" | "none";
}

/**
 * Ein Balken je Tag (Erreichbarkeit): gleich hohe Balken, die Farbe sagt, wie der Tag war. Der Wert
 * unter dem Zeiger (Maus, Antippen, Pfeiltasten) ist eine Zugabe; alle Tage stehen zusätzlich als
 * Tabelle für Vorleseprogramme daneben.
 */
export function DayStrip({
  days,
  alt,
  caption,
  dayHeader,
  valueHeader,
  from,
  to,
}: {
  days: readonly StripDay[];
  alt: string;
  caption: string;
  dayHeader: string;
  valueHeader: string;
  /** Beschriftung links und rechts unter der Reihe (erster und letzter Tag) */
  from: string;
  to: string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const n = days.length;

  useEffect(() => {
    if (active === null) return;
    const away = (event: Event) => {
      if (strip.current && !strip.current.contains(event.target as Node)) setActive(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [active]);

  useLayoutEffect(() => {
    if (active === null || !tip.current) return;
    tip.current.style.setProperty("--x", `${(((active + 0.5) / n) * 100).toFixed(2)}%`);
  });

  const indexAt = (event: PointerEvent<HTMLDivElement>): number | null => {
    const rect = strip.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || n === 0) return null;
    return Math.min(n - 1, Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * n)));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (n === 0) return;
    let next: number | null | undefined;
    if (event.key === "ArrowRight") next = active === null ? n - 1 : Math.min(n - 1, active + 1);
    else if (event.key === "ArrowLeft") next = active === null ? n - 1 : Math.max(0, active - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = n - 1;
    else if (event.key === "Escape") next = null;
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
  };

  const shown = active === null ? null : days[active];

  return (
    <div className={styles.stripWrap}>
      <div
        ref={strip}
        className={styles.strip}
        data-density={n <= 14 ? "week" : n <= 31 ? "month" : "long"}
        role="group"
        aria-label={alt}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerMove={(event) => {
          if (event.pointerType === "mouse" || event.buttons > 0) {
            const index = indexAt(event);
            if (index !== active) setActive(index);
          }
        }}
        onPointerDown={(event) => setActive(indexAt(event))}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") setActive(null);
        }}
      >
        <div className={styles.stripDays} aria-hidden="true">
          {days.map((day, i) => (
            <span key={i} className={styles.stripDay} data-tone={day.tone} data-on={active === i ? "" : undefined} />
          ))}
        </div>
        {shown ? (
          <div ref={tip} className={`${styles.tip} ${styles.stripTip}`} aria-hidden="true">
            <b>{shown.label}</b>
            <span>{shown.text}</span>
          </div>
        ) : null}
      </div>
      <div className={styles.stripEnds} aria-hidden="true">
        <span>{from}</span>
        <span>{to}</span>
      </div>
      <p className="sr-only" aria-live="polite">
        {shown ? `${shown.label}: ${shown.text}` : ""}
      </p>
      {/* im eigenen Kasten: eine Tabelle selbst ließe sich nicht auf 1 px beschneiden und stünde seitlich über */}
      <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{dayHeader}</th>
            <th scope="col">{valueHeader}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day, i) => (
            <tr key={i}>
              <th scope="row">{day.label}</th>
              <td>{day.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}
