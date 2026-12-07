import type { Lang } from "@/lib/langs";

/**
 * Datum und Uhrzeit für die lesenden Bereiche – mit festen Wörtern je Sprache statt Intl.
 *
 * Warum eigene Listen: Für „sr-Latn-ME“ liefert Intl gemischte Formen (kurz „sre“, „pre 5 minuta“ –
 * ekavisch; lang „srijeda“ – ijekavisch), und Server und Browser können sich je nach ICU-Stand
 * unterscheiden. Hier steht fest, was erscheint: me ijekavisch in Latinica, en britisch, de deutsch.
 *
 *   me: 4. nov · 4. nov 2026. · sri, 4. nov · 4. nov 2026. u 14:32
 *   en: 4 Nov · 4 Nov 2026 · Wed, 4 Nov · 4 Nov 2026, 14:32
 *   de: 4. Nov. · 4. Nov. 2026 · Mi., 4. Nov. · 4. Nov. 2026, 14:32
 *
 * Tage (`JJJJ-MM-TT`) werden nie in eine Zeitzone umgerechnet. Zeitpunkte erscheinen in der Zeit
 * von Montenegro (Europe/Podgorica).
 */

export const PANEL_TIME_ZONE = "Europe/Podgorica";
const DAY_MS = 86_400_000;

const MONTH_SHORT: Record<Lang, readonly string[]> = {
  me: ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "avg", "sep", "okt", "nov", "dec"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  de: ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."],
};
const MONTH_LONG: Record<Lang, readonly string[]> = {
  me: ["januar", "februar", "mart", "april", "maj", "jun", "jul", "avgust", "septembar", "oktobar", "novembar", "decembar"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  de: ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
};
/** 0 = Sonntag */
const WEEKDAY_SHORT: Record<Lang, readonly string[]> = {
  me: ["ned", "pon", "uto", "sri", "čet", "pet", "sub"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  de: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"],
};
const WEEKDAY_LONG: Record<Lang, readonly string[]> = {
  me: ["nedjelja", "ponedjeljak", "utorak", "srijeda", "četvrtak", "petak", "subota"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  de: ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"],
};

export interface DayParts {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
  /** 0 = Sonntag */
  weekday: number;
}

const DAY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Zerlegt `JJJJ-MM-TT`; null bei allem anderen (auch 31. Februar). */
export function parseDay(day: string): DayParts | null {
  const m = DAY_PATTERN.exec(day);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(Date.UTC(year, month - 1, d));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== d) return null;
  return { year, month, day: d, weekday: date.getUTCDay() };
}

/** Tage seit 1970 – zum Rechnen mit Tagen ohne Zeitzonen */
export function dayNumber(day: string): number | null {
  const p = parseDay(day);
  return p ? Math.round(Date.UTC(p.year, p.month - 1, p.day) / DAY_MS) : null;
}

/** Abstand in Tagen von `from` nach `to` (positiv = `to` liegt später); null bei ungültigem Tag. */
export function daysBetween(from: string, to: string): number | null {
  const a = dayNumber(from);
  const b = dayNumber(to);
  return a === null || b === null ? null : b - a;
}

function month(lang: Lang, index: number, long = false): string {
  return (long ? MONTH_LONG : MONTH_SHORT)[lang][index - 1] ?? "";
}

/** „4. nov“ · „4 Nov“ · „4. Nov.“ */
export function dayShort(day: string, lang: Lang): string {
  const p = parseDay(day);
  if (!p) return day;
  return lang === "en" ? `${p.day} ${month(lang, p.month)}` : `${p.day}. ${month(lang, p.month)}`;
}

/** „4. nov 2026.“ · „4 Nov 2026“ · „4. Nov. 2026“ */
export function dayFull(day: string, lang: Lang): string {
  const p = parseDay(day);
  if (!p) return day;
  return `${dayShort(day, lang)} ${p.year}${lang === "me" ? "." : ""}`;
}

export function weekdayShort(day: string, lang: Lang): string {
  const p = parseDay(day);
  return p ? (WEEKDAY_SHORT[lang][p.weekday] ?? "") : "";
}

export function weekdayLong(day: string, lang: Lang): string {
  const p = parseDay(day);
  return p ? (WEEKDAY_LONG[lang][p.weekday] ?? "") : "";
}

/** „sri, 4. nov“ · „Wed, 4 Nov“ · „Mi., 4. Nov.“ */
export function dayWithWeekday(day: string, lang: Lang): string {
  const p = parseDay(day);
  if (!p) return day;
  const name = WEEKDAY_SHORT[lang][p.weekday] ?? "";
  return `${name}${lang === "de" ? "." : ""}, ${dayShort(day, lang)}`;
}

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Monat `JJJJ-MM` als Überschrift: „Oktobar 2026.“ · „October 2026“ · „Oktober 2026“ */
export function monthTitle(value: string, lang: Lang): string {
  const m = MONTH_PATTERN.exec(value);
  if (!m) return value;
  const name = month(lang, Number(m[2]), true);
  const title = name.charAt(0).toUpperCase() + name.slice(1);
  return `${title} ${m[1]}${lang === "me" ? "." : ""}`;
}

/** nur der Monatsname, groß geschrieben: „Oktobar“ */
export function monthName(value: string, lang: Lang): string {
  const m = MONTH_PATTERN.exec(value);
  if (!m) return value;
  const name = month(lang, Number(m[2]), true);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export interface LocalParts extends DayParts {
  hour: number;
  minute: number;
  /** derselbe Tag als `JJJJ-MM-TT` (Zeit von Montenegro) */
  iso: string;
}

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: PANEL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Zeitpunkt (ISO 8601 oder Millisekunden) in der Zeit von Montenegro; null bei ungültiger Angabe. */
export function localParts(timestamp: string | number): LocalParts | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const read: Record<string, string> = {};
  for (const part of partsFormat.formatToParts(date)) read[part.type] = part.value;
  const iso = `${read.year}-${read.month}-${read.day}`;
  const day = parseDay(iso);
  if (!day) return null;
  return { ...day, hour: Number(read.hour) % 24, minute: Number(read.minute), iso };
}

const two = (n: number) => String(n).padStart(2, "0");

/** „14:32“ */
export function timeOf(timestamp: string | number): string {
  const p = localParts(timestamp);
  return p ? `${two(p.hour)}:${two(p.minute)}` : "";
}

/** Tag eines Zeitpunkts in der Zeit von Montenegro, als `JJJJ-MM-TT` */
export function localDay(timestamp: string | number): string | null {
  return localParts(timestamp)?.iso ?? null;
}

/** „4. nov 2026. u 14:32“ · „4 Nov 2026, 14:32“ · „4. Nov. 2026, 14:32“ */
export function dateTime(timestamp: string | number, lang: Lang): string {
  const p = localParts(timestamp);
  if (!p) return "";
  return `${dayFull(p.iso, lang)}${lang === "me" ? " u " : ", "}${two(p.hour)}:${two(p.minute)}`;
}

/** ohne Jahr: „4. nov u 14:32“ · „4 Nov, 14:32“ · „4. Nov., 14:32“ */
export function dateTimeShort(timestamp: string | number, lang: Lang): string {
  const p = localParts(timestamp);
  if (!p) return "";
  return `${dayShort(p.iso, lang)}${lang === "me" ? " u " : ", "}${two(p.hour)}:${two(p.minute)}`;
}

/** Datum eines Zeitpunkts mit Jahr: „4. nov 2026.“ */
export function dateOf(timestamp: string | number, lang: Lang): string {
  const p = localParts(timestamp);
  return p ? dayFull(p.iso, lang) : "";
}

/** Heute in Montenegro als `JJJJ-MM-TT` */
export function today(now: number = Date.now()): string {
  return localDay(now) ?? new Date(now).toISOString().slice(0, 10);
}

/** Ganze Minuten zwischen zwei Zeitpunkten (nie negativ); null bei ungültiger Angabe. */
export function minutesBetween(from: string | number, to: string | number): number | null {
  const a = new Date(from).getTime();
  const b = new Date(to).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 60_000));
}

/** Dauer in Teilen – die Wörter dazu stehen in den Texten (readCommon.duration.*). */
export function durationParts(minutes: number): { days: number; hours: number; minutes: number } {
  const total = Math.max(0, Math.round(minutes));
  return { days: Math.floor(total / 1440), hours: Math.floor((total % 1440) / 60), minutes: total % 60 };
}
