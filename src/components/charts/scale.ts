/**
 * Achsen aus den Daten: Obergrenze und Teilstriche in „runden“ Schritten (1, 2, 5, 10, 20, 25, 50 …).
 * Die Teilstriche liegen gleichmäßig zwischen 0 und der Obergrenze – so lassen sie sich im Diagramm
 * ohne Messen verteilen.
 */
export interface Axis {
  /** Obergrenze (≥ größter Wert, ≥ 1) */
  max: number;
  /** von 0 bis max, gleichmäßig */
  ticks: number[];
}

const STEPS = [1, 2, 2.5, 5, 10] as const;

function niceStep(raw: number): number {
  if (!(raw > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  for (const factor of STEPS) {
    const step = factor * power;
    // nur ganze Schritte: gezählt werden Besuche, Bestellungen, Geräte
    if (step >= raw - 1e-9 && Number.isInteger(step)) return step;
  }
  return 10 * power;
}

/**
 * @param maxValue größter Wert der Reihe(n)
 * @param intervals gewünschte Zahl der Abschnitte (das Ergebnis hat 2 bis intervals + 1)
 */
export function niceAxis(maxValue: number, intervals = 3): Axis {
  const top = Number.isFinite(maxValue) && maxValue > 0 ? maxValue : 0;
  if (top === 0) return { max: intervals, ticks: Array.from({ length: intervals + 1 }, (_, i) => i) };
  const step = niceStep(top / intervals);
  const count = Math.max(1, Math.ceil(top / step - 1e-9));
  const ticks = Array.from({ length: count + 1 }, (_, i) => Number((i * step).toFixed(6)));
  return { max: ticks[ticks.length - 1] ?? step, ticks };
}

export interface TickPick {
  index: number;
  /** nur auf breiten Flächen zeigen */
  minor: boolean;
}

/**
 * Welche Punkte einer Tagesreihe eine Beschriftung bekommen. Gezählt wird vom letzten Tag (heute)
 * rückwärts, damit „heute“ immer beschriftet ist: bis 7 Punkte jeder, bis 14 jeder zweite, bis 45
 * jede Woche, bis 100 alle zwei Wochen, darüber alle 30 Tage. Sind es mehr als fünf, gilt jede zweite
 * Beschriftung als „minor“ und entfällt auf schmalen Flächen.
 */
export function pickTicks(count: number): TickPick[] {
  if (count <= 0) return [];
  const step = count <= 7 ? 1 : count <= 14 ? 2 : count <= 45 ? 7 : count <= 100 ? 14 : 30;
  const indexes: number[] = [];
  for (let i = count - 1; i >= 0; i -= step) indexes.push(i);
  const many = indexes.length > 5 && count > 7;
  return indexes
    .map((index, k) => ({ index, minor: many && k % 2 === 1 }))
    .reverse();
}
