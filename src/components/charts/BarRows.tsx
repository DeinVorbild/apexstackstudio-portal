import styles from "./charts.module.css";

export interface RowItem {
  id: string;
  label: string;
  /** fertig formatierte Zahl */
  value: string;
  /** Anteil am größten Wert der Liste, 0–1 – bestimmt die Länge des Balkens */
  ratio: number;
  /** z. B. Anteil in Prozent */
  note?: string;
}

/**
 * Zeilen mit Balken dahinter (Länge im Verhältnis zum größten Wert). Die Zahl steht als Text daneben;
 * der Balken ist Zierde. Balken als SVG-Rechteck mit Breite in Prozent – ohne Inline-Style.
 */
export function BarRows({ items }: { items: readonly RowItem[] }) {
  return (
    <ol className={styles.rows}>
      {items.map((item) => (
        <li key={item.id} className={styles.row}>
          <svg className={styles.rowBar} width="100%" height="100%" aria-hidden="true" focusable="false">
            <rect width={`${Math.round(Math.min(1, Math.max(0, item.ratio)) * 10000) / 100}%`} height="100%" rx="10" />
          </svg>
          <span className={styles.rowLabel}>{item.label}</span>
          <span className={styles.rowValue}>
            {item.value}
            {item.note ? <small>{item.note}</small> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Zwei oder mehr Anteile in einem Balken (z. B. Geräte) – Zierde, die Zahlen stehen in der Legende.
 * `parts` sind Anteile, die zusammen 1 ergeben.
 */
export function SplitBar({ parts }: { parts: readonly number[] }) {
  const total = parts.reduce((a, b) => a + Math.max(0, b), 0);
  if (total <= 0) return null;
  let offset = 0;
  return (
    <svg className={styles.split} width="100%" height="12" aria-hidden="true" focusable="false">
      {parts.map((part, i) => {
        const width = Math.max(0, part) / total;
        const x = offset;
        offset += width;
        return (
          <rect
            key={i}
            data-part={i}
            x={`${Math.round(x * 10000) / 100}%`}
            width={`${Math.round(width * 10000) / 100}%`}
            height="12"
          />
        );
      })}
    </svg>
  );
}
