/** Tagesrechnung für die Beispieldaten (alles in UTC, wie Cloudflare die Besucher liefert). */

export const DAY_MS = 86_400_000;

export function dayNumber(ms: number): number {
  return Math.floor(ms / DAY_MS);
}

export function dayString(dayNo: number): string {
  return new Date(dayNo * DAY_MS).toISOString().slice(0, 10);
}

export function iso(ms: number): string {
  return new Date(ms).toISOString();
}

/** Zeitpunkt an einem Tag relativ zu heute, zu einer festen UTC-Uhrzeit. */
export function at(todayNo: number, offsetDays: number, hour: number, minute = 0): number {
  return (todayNo + offsetDays) * DAY_MS + hour * 3_600_000 + minute * 60_000;
}

/** „2026-10“ für den Monat vor dem heutigen. */
export function previousMonth(ms: number): string {
  const d = new Date(ms);
  const prev = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  return prev.toISOString().slice(0, 7);
}

/** Fester Zufall: gleiche Eingabe → gleiche Zahl zwischen 0 und 1. */
export function noise(seed: number, n: number): number {
  let t = (seed * 0x9e3779b1 + n * 0x85ebca6b) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}

/** Wochengang: werktags mehr, am Wochenende weniger (0 = Sonntag). */
const WEEKDAY = [0.62, 1.06, 1.12, 1.1, 1.08, 1.0, 0.72] as const;

/**
 * Tageswert einer Beispielreihe. Hängt nur vom Tag ab – derselbe Tag liefert immer dieselbe
 * Zahl, egal wann gefragt wird. Der laufende Tag zählt anteilig.
 */
export function dailyValue(seed: number, dayNo: number, base: number, nowMs: number): number {
  const weekday = new Date(dayNo * DAY_MS).getUTCDay();
  const full = Math.round(base * (WEEKDAY[weekday] ?? 1) * (0.82 + 0.36 * noise(seed, dayNo)));
  const todayNo = dayNumber(nowMs);
  if (dayNo > todayNo) return 0;
  if (dayNo === todayNo) {
    const part = (nowMs - todayNo * DAY_MS) / DAY_MS;
    return Math.floor(full * part);
  }
  return full;
}

/** Summe verteilt auf feste Gewichte; der Rest geht an den ersten Eintrag, damit die Summe stimmt. */
export function split(total: number, weights: ReadonlyArray<readonly [string, number]>): Array<{ name: string; count: number }> {
  const sum = weights.reduce((a, [, w]) => a + w, 0);
  const parts = weights.map(([name, w]) => ({ name, count: Math.floor((total * w) / sum) }));
  const rest = total - parts.reduce((a, p) => a + p.count, 0);
  const first = parts[0];
  if (first) first.count += rest;
  return parts.filter((p) => p.count > 0).sort((a, b) => b.count - a.count);
}
