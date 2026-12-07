import type { Lang } from "@/lib/langs";

/**
 * Zahlen in der Schreibweise der Sprache. Bewusst ohne Intl: Server (Node) und Browser liefern so
 * garantiert dieselbe Zeichenfolge – kein Unterschied beim Hydrieren, und der Zähler (CountUp)
 * kann jede Zwischenzahl selbst setzen.
 *
 *   me, de: 1.284 · 4,8 · 99,98 %        en: 1,284 · 4.8 · 99.98%
 */
const SEPARATORS: Record<Lang, { group: string; decimal: string }> = {
  me: { group: ".", decimal: "," },
  de: { group: ".", decimal: "," },
  en: { group: ",", decimal: "." },
};

/** geschütztes Leerzeichen: Zahl und Einheit bleiben in einer Zeile */
const NBSP = " ";
const MINUS = "−";

export function formatNumber(value: number, lang: Lang, decimals = 0): string {
  if (!Number.isFinite(value)) return "–";
  const fixed = Math.abs(value).toFixed(decimals);
  const [int = "0", frac] = fixed.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, SEPARATORS[lang].group);
  const negative = value < 0 && Number(fixed) !== 0;
  return (negative ? MINUS : "") + grouped + (frac ? SEPARATORS[lang].decimal + frac : "");
}

/** „99,98 %“ (me, de) bzw. „99.98%“ (en) */
export function formatPercent(value: number, lang: Lang, decimals = 0): string {
  return formatNumber(value, lang, decimals) + (lang === "en" ? "%" : `${NBSP}%`);
}

/**
 * Erreichbarkeit: zwei Nachkommastellen, immer ABgerundet – 99,996 % wird nie zu „100 %“.
 * Genau 100 steht ohne Nachkommastellen da.
 */
export function uptimeValue(value: number): { value: number; decimals: number } {
  if (value >= 100) return { value: 100, decimals: 0 };
  return { value: Math.floor(Math.max(0, value) * 100) / 100, decimals: 2 };
}

export function formatUptime(value: number, lang: Lang): string {
  const shown = uptimeValue(value);
  return formatPercent(shown.value, lang, shown.decimals);
}

/** Geld aus ganzen Cent: „484,00 €“ (me, de) bzw. „€484.00“ (en); andere Währungen mit ihrem Kürzel. */
export function formatMoney(cents: number, currency: string, lang: Lang): string {
  const amount = formatNumber(cents / 100, lang, 2);
  const code = currency.trim().toUpperCase();
  if (code === "EUR") return lang === "en" ? `€${amount}` : `${amount}${NBSP}€`;
  return lang === "en" ? `${code}${NBSP}${amount}` : `${amount}${NBSP}${code}`;
}

/** Dauer einer Antwort oder Ladezeit: unter einer Sekunde in ms, darüber in Sekunden mit einer Stelle. */
export function formatMs(ms: number, lang: Lang): string {
  if (ms < 1000) return `${formatNumber(Math.round(ms), lang)}${NBSP}ms`;
  return `${formatNumber(ms / 1000, lang, 1)}${NBSP}s`;
}

export type Trend = "up" | "down" | "flat" | "new" | "none";

/**
 * Vergleich mit dem Zeitraum davor.
 *  - none: beides 0 – es gibt nichts zu vergleichen
 *  - new:  vorher 0, jetzt etwas – ein Prozentwert wäre unendlich und wird nicht gezeigt
 *  - flat: Änderung unter einem halben Prozent
 */
export function compare(current: number, previous: number): { trend: Trend; percent: number | null; diff: number } {
  const diff = current - previous;
  if (previous <= 0) return { trend: current > 0 ? "new" : "none", percent: null, diff };
  const percent = (diff / previous) * 100;
  if (Math.abs(percent) < 0.5) return { trend: "flat", percent: 0, diff };
  return { trend: percent > 0 ? "up" : "down", percent: Math.round(Math.abs(percent)), diff };
}

/** Vorzeichen und Betrag, z. B. „+12 %“ / „−8 %“ / „0 %“ */
export function formatChange(trend: Trend, percent: number | null, lang: Lang): string | null {
  if (percent === null) return null;
  const sign = trend === "up" ? "+" : trend === "down" ? MINUS : "";
  return sign + formatPercent(percent, lang);
}
