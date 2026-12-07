import { useId } from "react";
import styles from "./charts.module.css";

const STAR =
  "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z";
const STAR_W = 24;
const GAP = 3;
const WIDTH = 5 * STAR_W + 4 * GAP;

/**
 * Fünf Sterne, gefüllt bis zum Wert (auch Bruchteile): Die orange Reihe liegt beschnitten über der
 * grauen. Beschnitten wird im SVG (clipPath mit Breite als Attribut) – ohne Inline-Style.
 */
export function Stars({ value, label }: { value: number; label: string }) {
  const id = useId();
  const share = Math.min(1, Math.max(0, value / 5));
  const row = [0, 1, 2, 3, 4].map((i) => <path key={i} d={STAR} transform={`translate(${i * (STAR_W + GAP)} 0)`} />);
  return (
    <svg className={styles.stars} viewBox={`0 0 ${WIDTH} ${STAR_W}`} role="img" aria-label={label} focusable="false">
      <defs>
        <clipPath id={id}>
          <rect x="0" y="0" width={Math.round(share * WIDTH * 100) / 100} height={STAR_W} />
        </clipPath>
      </defs>
      <g className={styles.starsBase}>{row}</g>
      <g className={styles.starsFill} clipPath={`url(#${id})`}>
        {row}
      </g>
    </svg>
  );
}

/**
 * Ring für eine Note von 0 bis 100 (PageSpeed). Der Bogen ist ein Kreis mit `pathLength="100"`,
 * dessen sichtbarer Teil als Attribut gesetzt wird – ohne Inline-Style. Die Zahl steht als Text in der
 * Mitte; der Ring ist Zierde.
 */
export function ScoreRing({ score, tone, children }: { score: number; tone: "ok" | "warn" | "bad" | "none"; children: React.ReactNode }) {
  const value = Math.min(100, Math.max(0, score));
  return (
    <span className={styles.ring} data-tone={tone}>
      <svg viewBox="0 0 44 44" aria-hidden="true" focusable="false">
        <circle className={styles.ringBase} cx="22" cy="22" r="18" />
        <circle
          className={styles.ringFill}
          cx="22"
          cy="22"
          r="18"
          pathLength="100"
          strokeDasharray={`${value} 100`}
          transform="rotate(-90 22 22)"
        />
      </svg>
      <span className={styles.ringValue}>{children}</span>
    </span>
  );
}
