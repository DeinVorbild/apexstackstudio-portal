import { niceAxis, pickTicks, type Axis } from "@/components/charts/scale";
import type { ChartTick } from "@/components/charts/TimeChart";
import type { Lang } from "@/lib/langs";
import { dayShort, dayWithWeekday, localDay, weekdayShort } from "./dates";

/**
 * Bereitet eine Tagesreihe für das Diagramm vor – auf dem Server, damit der Browser nur fertige
 * Texte bekommt: lange Beschriftung je Tag (Zeiger, Tabelle), Beschriftungen der Zeitachse
 * (Wochentage bei bis zu 7 Tagen, sonst Datum) und die Stelle des laufenden Tages.
 */
export interface DayAxis {
  labels: string[];
  ticks: ChartTick[];
  /** Stelle des laufenden Tages (letzter Eintrag, wenn er heute ist), sonst null */
  todayIndex: number | null;
}

export function dayAxis(days: readonly string[], lang: Lang, now: number, todayLabel: string): DayAxis {
  const n = days.length;
  const last = days[n - 1];
  // Besucher-Tage sind UTC-Tage, alle anderen Tage die von Montenegro – „heute“ ist, was zu einem von beiden passt.
  const utcToday = new Date(now).toISOString().slice(0, 10);
  const todayIndex = last !== undefined && (last === utcToday || last === localDay(now)) ? n - 1 : null;
  const labels = days.map((day, i) => (i === todayIndex ? `${todayLabel}, ${dayShort(day, lang)}` : dayWithWeekday(day, lang)));
  const ticks = pickTicks(n).map((tick) => {
    const day = days[tick.index] ?? "";
    return { index: tick.index, minor: tick.minor, text: n <= 7 ? weekdayShort(day, lang) : dayShort(day, lang) };
  });
  return { labels, ticks, todayIndex };
}

/** Säulen bis 45 Punkte, darüber Fläche – dichter gepackte Säulen wären nur noch Striche. */
export function chartKind(points: number): "bars" | "area" {
  return points <= 45 ? "bars" : "area";
}

/** Achse für eine oder mehrere Reihen (null zählt nicht mit). */
export function axisFor(...series: ReadonlyArray<ReadonlyArray<number | null>>): Axis {
  let max = 0;
  for (const values of series) for (const v of values) if (typeof v === "number" && v > max) max = v;
  return niceAxis(max);
}
