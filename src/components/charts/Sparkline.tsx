import { useId } from "react";
import { lineAndArea, type Point } from "./path";
import styles from "./charts.module.css";

/**
 * Kleine Linie ohne Achsen – reine Zierde neben einer Kennzahl (die Zahlen stehen als Text daneben,
 * deshalb für Vorleseprogramme verborgen). Die Höhe richtet sich nach dem größten Wert der Reihe.
 */
export function Sparkline({ values, className = "" }: { values: readonly number[]; className?: string }) {
  const id = useId();
  if (values.length < 2) return null;
  const top = Math.max(...values, 1);
  const points: Point[] = values.map((v, i) => ({
    x: (i / (values.length - 1)) * 100,
    // oben und unten etwas Luft, damit die Linie nicht am Rand klebt
    y: 6 + (1 - Math.max(0, v) / top) * 88,
  }));
  const shape = lineAndArea(points, true);
  return (
    <div className={`${styles.spark} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className={styles.areaTop} />
            <stop offset="1" className={styles.areaEnd} />
          </linearGradient>
        </defs>
        <path d={shape.area} fill={`url(#${id})`} />
        <path d={shape.line} className={styles.line} data-tone="accent" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
