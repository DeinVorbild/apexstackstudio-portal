"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/langs";
import { prefersReducedMotion, usePhase } from "./motion";
import { formatNumber } from "./number";
import styles from "./charts.module.css";

const DURATION_MS = 1100;
/** läuft schnell an und ruhig aus (wie die Kurve der Website) */
const ease = (t: number) => 1 - (1 - t) ** 4;

/**
 * Zahl, die hochläuft – und beim Wechsel (anderer Zeitraum, andere Website) vom alten zum neuen
 * Wert weiterläuft. Im HTML steht immer der Endwert.
 * - Vorleseprogramme bekommen stets den Endwert (sr-only); die laufende Zahl ist nur fürs Auge
 *   (aria-hidden) – so wird nie eine 0 oder ein Zwischenwert vorgelesen.
 * - React zeichnet den sichtbaren Text nur einmal, danach setzt ihn allein der Zähler.
 * - Mit „Bewegung reduzieren“ steht sofort der Endwert da.
 * - Wartet die Karte noch (sie liegt weiter unten), ist die Zahl ausgeblendet, nicht 0.
 * Feste Ziffernbreite gegen Wackeln.
 */
export function CountUp({
  value,
  lang,
  decimals = 0,
  className,
}: {
  value: number;
  lang: Lang;
  decimals?: number;
  className?: string;
}) {
  const phase = usePhase();
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const held = useRef(false);
  const [initial] = useState(() => formatNumber(value, lang, decimals));

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const write = (v: number) => {
      shown.current = v;
      el.textContent = formatNumber(v, lang, decimals);
    };
    if (phase === "hold") {
      // Solange die Karte wartet, bleibt der Endwert im Text stehen und ist nur ausgeblendet (CSS):
      // So steht nie eine falsche 0 da – auch nicht beim Drucken oder wenn das Anlaufen ausbleibt.
      held.current = true;
      return;
    }
    if (held.current) {
      held.current = false;
      shown.current = 0;
    }
    if (shown.current === value || prefersReducedMotion()) {
      write(value);
      return;
    }
    const from = shown.current;
    write(from);
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      if (t >= 1) {
        write(value);
        return;
      }
      write(from + (value - from) * ease(t));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, phase, lang, decimals]);

  return (
    <span className={className}>
      <span className="sr-only">{formatNumber(value, lang, decimals)}</span>
      <span ref={ref} aria-hidden="true" className={`tabular-nums ${styles.count}`}>
        {initial}
      </span>
    </span>
  );
}
